import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { CHALLENGE_TTL_MS, getWebAuthnContext } from '@/lib/passkey-session';

export async function POST(request: Request) {
  try {
    const { rpID } = getWebAuthnContext(request);
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'preferred',
    });

    const challengeId = crypto.randomBytes(16).toString('hex');
    await getAdminDb()
      .collection('webauthnChallenges')
      .doc(challengeId)
      .set({
        type: 'authentication',
        challenge: options.challenge,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
      });

    return NextResponse.json({ challengeId, options });
  } catch (err) {
    console.error('POST /api/auth/passkey/login/options error:', err);
    return NextResponse.json(
      { error: 'Unable to start passkey sign-in.' },
      { status: 500 }
    );
  }
}
