import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import type { AuthenticatorTransport } from '@simplewebauthn/server';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  CHALLENGE_TTL_MS,
  codesMatch,
  getSessionMember,
  getWebAuthnContext,
  type StoredPasskey,
} from '@/lib/passkey-session';

type RegisterMode = 'setup' | 'join' | 'add';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      mode?: RegisterMode;
      displayName?: string;
      cookbookName?: string;
      joinCode?: string;
      seedStarterRecipes?: boolean;
      label?: string;
    };

    const mode: RegisterMode = body.mode || 'join';
    const db = getAdminDb();
    const { rpID } = getWebAuthnContext(request);
    const configSnap = await db.collection('familyConfig').doc('main').get();

    let uid = '';
    let displayName = '';
    let cookbookName = 'Family Table';
    let joinCode = '';
    let seedStarterRecipes = true;
    const label = (body.label || 'This Device').trim().slice(0, 60) || 'This Device';
    let excludeCredentials: { id: string; transports?: AuthenticatorTransport[] }[] = [];

    if (mode === 'setup') {
      if (configSnap.exists) {
        return NextResponse.json(
          { error: 'This family recipe box is already set up. Use Sign in or Join with Family Code.' },
          { status: 409 }
        );
      }
      displayName = (body.displayName || '').trim().slice(0, 100);
      cookbookName = (body.cookbookName || 'Family Table').trim().slice(0, 80);
      joinCode = (body.joinCode || '').trim();
      seedStarterRecipes = body.seedStarterRecipes !== false;

      if (displayName.length < 1) {
        return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
      }
      if (cookbookName.length < 1) {
        return NextResponse.json({ error: 'Please enter a recipe box title.' }, { status: 400 });
      }
      if (joinCode.length < 4 || joinCode.length > 40) {
        return NextResponse.json(
          { error: 'Family join code must be between 4 and 40 characters.' },
          { status: 400 }
        );
      }
      uid = `fam_${crypto.randomBytes(12).toString('hex')}`;
    } else if (mode === 'join') {
      if (!configSnap.exists) {
        return NextResponse.json(
          { error: 'The family recipe box has not been initialized yet.' },
          { status: 404 }
        );
      }
      const configData = configSnap.data() as { cookbookName?: string; joinCode?: string };
      cookbookName = configData.cookbookName || 'Family Table';
      displayName = (body.displayName || '').trim().slice(0, 100);
      const submittedCode = (body.joinCode || '').trim();

      if (displayName.length < 1) {
        return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
      }
      if (!submittedCode || !configData.joinCode || !codesMatch(submittedCode, configData.joinCode)) {
        return NextResponse.json(
          { error: 'That family join code did not match. Ask a family member for the current code.' },
          { status: 403 }
        );
      }
      uid = `fam_${crypto.randomBytes(12).toString('hex')}`;
    } else if (mode === 'add') {
      const session = await getSessionMember(request);
      if (!session) {
        return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
      }
      const configData = configSnap.data() as { cookbookName?: string } | undefined;
      cookbookName = configData?.cookbookName || 'Family Table';
      uid = session.member.uid;
      displayName = session.member.displayName;

      const existingPasskeysSnap = await db
        .collection('passkeys')
        .where('uid', '==', uid)
        .get();
      excludeCredentials = existingPasskeysSnap.docs.map((d) => {
        const p = d.data() as StoredPasskey;
        return {
          id: p.id,
          transports: (p.transports || []) as AuthenticatorTransport[],
        };
      });
    } else {
      return NextResponse.json({ error: 'Invalid registration mode.' }, { status: 400 });
    }

    const userNameHandle = `${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'chef'}-${uid.slice(-4)}`;

    const options = await generateRegistrationOptions({
      rpName: cookbookName,
      rpID,
      userID: new Uint8Array(Buffer.from(uid, 'utf8')),
      userName: userNameHandle,
      userDisplayName: displayName,
      attestationType: 'none',
      excludeCredentials,
      authenticatorSelection: {
        residentKey: 'required',
        requireResidentKey: true,
        userVerification: 'preferred',
      },
    });

    const challengeId = crypto.randomBytes(16).toString('hex');
    await db
      .collection('webauthnChallenges')
      .doc(challengeId)
      .set({
        type: 'registration',
        mode,
        challenge: options.challenge,
        uid,
        displayName,
        cookbookName,
        joinCode,
        seedStarterRecipes,
        label,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
      });

    return NextResponse.json({ challengeId, options });
  } catch (err) {
    console.error('POST /api/auth/passkey/register/options error:', err);
    return NextResponse.json(
      { error: 'Unable to start passkey registration.' },
      { status: 500 }
    );
  }
}
