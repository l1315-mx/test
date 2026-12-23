import { NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  createSessionCookie,
  getSessionMember,
  getWebAuthnContext,
  listMemberPasskeys,
} from '@/lib/passkey-session';
import { STARTER_COLLECTIONS, STARTER_RECIPES } from '@/lib/starter-recipes';
import type { FamilyMember, FamilyStatus } from '@/lib/types';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      challengeId?: string;
      response?: RegistrationResponseJSON;
    };

    const challengeId = (body.challengeId || '').trim();
    if (!challengeId || !body.response) {
      return NextResponse.json({ error: 'Missing passkey registration payload.' }, { status: 400 });
    }

    const db = getAdminDb();
    const challengeRef = db.collection('webauthnChallenges').doc(challengeId);
    const challengeData = await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) return null;
      tx.delete(challengeRef);
      return snap.data() as {
        type: string;
        mode: 'setup' | 'join' | 'add';
        challenge: string;
        uid: string;
        displayName: string;
        cookbookName: string;
        joinCode: string;
        seedStarterRecipes: boolean;
        label: string;
        expiresAt: string;
      };
    });

    if (!challengeData) {
      return NextResponse.json(
        { error: 'Passkey registration expired. Please try again.' },
        { status: 400 }
      );
    }

    if (challengeData.type !== 'registration' || Date.parse(challengeData.expiresAt) <= Date.now()) {
      return NextResponse.json(
        { error: 'Passkey registration timed out. Please try again.' },
        { status: 400 }
      );
    }

    if (challengeData.mode === 'add') {
      const session = await getSessionMember(request);
      if (!session || session.member.uid !== challengeData.uid) {
        return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
      }
    }

    const { origin, rpID, isHttps } = getWebAuthnContext(request);
    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: challengeData.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ error: 'Passkey verification failed.' }, { status: 400 });
    }

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const now = new Date().toISOString();

    const passkeyDoc = {
      id: credential.id,
      uid: challengeData.uid,
      publicKeyBase64: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: credential.transports || [],
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      label: challengeData.label || 'This Device',
      createdAt: now,
      lastUsedAt: now,
    };

    if (challengeData.mode === 'setup') {
      const configRef = db.collection('familyConfig').doc('main');
      const memberRef = db.collection('familyMembers').doc(challengeData.uid);
      const member: FamilyMember = {
        uid: challengeData.uid,
        displayName: challengeData.displayName,
        photoURL: '',
        role: 'founder',
        joinedAt: now,
      };

      let alreadyInitialized = false;
      await db.runTransaction(async (tx) => {
        const existing = await tx.get(configRef);
        if (existing.exists) {
          alreadyInitialized = true;
          return;
        }
        tx.set(configRef, {
          cookbookName: challengeData.cookbookName,
          joinCode: challengeData.joinCode,
          founderUid: challengeData.uid,
          createdAt: now,
          updatedAt: now,
        });
        tx.set(memberRef, member);
        tx.set(db.collection('passkeys').doc(credential.id), passkeyDoc);
      });

      if (alreadyInitialized) {
        return NextResponse.json(
          { error: 'This recipe box was already initialized. Please join with the family code.' },
          { status: 409 }
        );
      }

      if (challengeData.seedStarterRecipes) {
        const batch = db.batch();
        const slugToCollectionId = new Map<string, string>();
        for (const col of STARTER_COLLECTIONS) {
          const colRef = db.collection('collections').doc();
          slugToCollectionId.set(col.slug, colRef.id);
          batch.set(colRef, {
            name: col.name,
            description: col.description,
            createdBy: member.uid,
            createdByName: member.displayName,
            createdAt: now,
          });
        }
        for (const seed of STARTER_RECIPES) {
          const recipeRef = db.collection('recipes').doc();
          const collectionIds = seed.collectionSlugs
            .map((s) => slugToCollectionId.get(s))
            .filter((id): id is string => Boolean(id));
          batch.set(recipeRef, {
            ...seed.data,
            collections: collectionIds,
            createdBy: member.uid,
            createdByName: member.displayName,
            updatedBy: member.uid,
            updatedByName: member.displayName,
            createdAt: now,
            updatedAt: now,
          });
          if (seed.starterNote) {
            const noteRef = db.collection('cookNotes').doc();
            batch.set(noteRef, {
              recipeId: recipeRef.id,
              text: seed.starterNote,
              photoMediaId: '',
              authorId: member.uid,
              authorName: member.displayName,
              authorPhotoURL: '',
              createdAt: now,
            });
          }
        }
        await batch.commit();
      }

      const passkeys = await listMemberPasskeys(member.uid);
      const status: FamilyStatus = {
        initialized: true,
        isMember: true,
        cookbookName: challengeData.cookbookName,
        joinCode: challengeData.joinCode,
        member,
        memberCount: 1,
        passkeys,
      };
      const res = NextResponse.json(status);
      await createSessionCookie(res, member.uid, credential.id, isHttps);
      return res;
    }

    if (challengeData.mode === 'join') {
      const configSnap = await db.collection('familyConfig').doc('main').get();
      if (!configSnap.exists) {
        return NextResponse.json({ error: 'Recipe box is not initialized.' }, { status: 404 });
      }
      const configData = configSnap.data() as { cookbookName: string; joinCode: string };
      const member: FamilyMember = {
        uid: challengeData.uid,
        displayName: challengeData.displayName,
        photoURL: '',
        role: 'member',
        joinedAt: now,
      };

      const batch = db.batch();
      batch.set(db.collection('familyMembers').doc(member.uid), member);
      batch.set(db.collection('passkeys').doc(credential.id), passkeyDoc);
      await batch.commit();

      const membersAgg = await db.collection('familyMembers').count().get();
      const passkeys = await listMemberPasskeys(member.uid);
      const status: FamilyStatus = {
        initialized: true,
        isMember: true,
        cookbookName: configData.cookbookName || 'Family Table',
        joinCode: configData.joinCode,
        member,
        memberCount: membersAgg.data().count,
        passkeys,
      };
      const res = NextResponse.json(status);
      await createSessionCookie(res, member.uid, credential.id, isHttps);
      return res;
    }

    // mode === 'add': attach extra passkey device to existing signed-in member
    await db.collection('passkeys').doc(credential.id).set(passkeyDoc);
    const passkeys = await listMemberPasskeys(challengeData.uid);
    return NextResponse.json({ passkeys });
  } catch (err) {
    console.error('POST /api/auth/passkey/register/verify error:', err);
    return NextResponse.json(
      { error: 'Passkey registration could not be verified. Please try again.' },
      { status: 400 }
    );
  }
}
