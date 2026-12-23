import { NextResponse } from 'next/server';
import { getWebAuthnContext, revokeSessionCookie } from '@/lib/passkey-session';

export async function POST(request: Request) {
  const { isHttps } = getWebAuthnContext(request);
  const res = NextResponse.json({ ok: true });
  await revokeSessionCookie(request, res, isHttps);
  return res;
}
