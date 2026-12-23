import { NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
} from '@simplewebauthn/server';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  createSessionCookie,
  getWebAuthnContext,
  listMemberPasskeys,
  type StoredPasskey,
} from '@/lib/passkey-session';
import type { FamilyMember, FamilyStatus } from '@/lib/types';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      challengeId?: string;
      response?: AuthenticationResponseJSON;
    };

    const challengeId = (body.challengeId || '').trim();
    if (!challengeId || !body.response || !body.response.id) {
      return NextResponse.json({ error: 'Missing passkey sign-in payload.' }, { status: 400 });
    }

    const db = getAdminDb();
    const challengeRef = db.collection('webauthnChallenges').doc(challengeId);
    const challengeData = await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) return null;
      tx.delete(challengeRef);
      return snap.data() as {
        type: string;
        challenge: string;
        expiresAt: string;
      };
    });

    if (!challengeData) {
      return NextResponse.json(
        { error: 'Sign-in challenge expired. Please try again.' },
        { status: 400 }
      );
    }

    if (
      challengeData.type !== 'authentication' ||
      Date.parse(challengeData.expiresAt) <= Date.now()
    ) {
      return NextResponse.json(
        { error: 'Sign-in challenge timed out. Please try again.' },
        { status: 400 }
      );
    }

    const passkeyRef = db.collection('passkeys').doc(body.response.id);
    const passkeySnap = await passkeyRef.get();
    if (!passkeySnap.exists) {
      return NextResponse.json(
        { error: 'No matching passkey was found for this family recipe box.' },
        { status: 404 }
      );
    }

    const stored = passkeySnap.data() as StoredPasskey;
    const memberSnap = await db.collection('familyMembers').doc(stored.uid).get();
    if (!memberSnap.exists) {
      return NextResponse.json(
        { error: 'Family member account no longer exists.' },
        { status: 403 }
      );
    }

    const { origin, rpID, isHttps } = getWebAuthnContext(request);
    const verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: challengeData.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
      credential: {
        id: stored.id,
        publicKey: new Uint8Array(Buffer.from(stored.publicKeyBase64, 'base64url')),
        counter: stored.counter,
        transports: (stored.transports || []) as AuthenticatorTransport[],
      },
    });

    if (!verification.verified) {
      return NextResponse.json({ error: 'Passkey verification failed.' }, { status: 401 });
    }

    const now = new Date().toISOString();
    await passkeyRef.update({
      counter: verification.authenticationInfo.newCounter,
      lastUsedAt: now,
    });

    const configSnap = await db.collection('familyConfig').doc('main').get();
    const configData = (configSnap.data() || {}) as { cookbookName?: string; joinCode?: string };
    const membersAgg = await db.collection('familyMembers').count().get();
    const member = memberSnap.data() as FamilyMember;
    const passkeys = await listMemberPasskeys(member.uid);

    const status: FamilyStatus = {
      initialized: configSnap.exists,
      isMember: true,
      cookbookName: configData.cookbookName || 'Family Table',
      joinCode: configData.joinCode || '',
      member,
      memberCount: membersAgg.data().count,
      passkeys,
    };

    const res = NextResponse.json(status);
    await createSessionCookie(res, member.uid, stored.id, isHttps);
    return res;
  } catch (err) {
    console.error('POST /api/auth/passkey/login/verify error:', err);
    return NextResponse.json(
      { error: 'Passkey sign-in could not be verified. Please try again.' },
      { status: 401 }
    );
  }
}
