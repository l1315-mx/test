import crypto from 'crypto';
import type { NextResponse } from 'next/server';
import { getAdminDb } from './firebase-admin';
import type { FamilyMember, PasskeyInfo } from './types';

export const SESSION_COOKIE_NAME = 'ft_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export interface StoredPasskey {
  id: string;
  uid: string;
  publicKeyBase64: string;
  counter: number;
  transports: string[];
  deviceType: string;
  backedUp: boolean;
  label: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface SessionContext {
  member: FamilyMember;
  sessionHash: string;
  credentialId: string;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function codesMatch(submitted: string, expected: string): boolean {
  const a = Buffer.from(submitted.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expected.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractHostnameFromHostHeader(host: string): string {
  const trimmed = host.trim();
  if (trimmed.startsWith('[')) {
    const endBracket = trimmed.indexOf(']');
    if (endBracket !== -1) {
      return trimmed.slice(1, endBracket);
    }
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx === -1 ? trimmed : trimmed.slice(0, colonIdx);
}

export function getWebAuthnContext(request: Request): {
  origin: string;
  rpID: string;
  isHttps: boolean;
} {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host') || 'localhost:8080';
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const rpID = extractHostnameFromHostHeader(host);
  const isLocal =
    rpID === 'localhost' || rpID === '127.0.0.1' || rpID === '::1';
  const proto =
    process.env.NODE_ENV === 'production' && !isLocal
      ? 'https'
      : forwardedProto === 'https' || forwardedProto === 'http'
        ? forwardedProto
        : isLocal
          ? 'http'
          : 'https';
  const origin = `${proto}://${host}`;
  return {
    origin,
    rpID,
    isHttps: proto === 'https' || (process.env.NODE_ENV === 'production' && !isLocal),
  };
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function createSessionCookie(
  response: NextResponse,
  uid: string,
  credentialId: string,
  isHttps: boolean
): Promise<void> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const sessionHash = hashSessionToken(rawToken);
  const now = Date.now();
  const db = getAdminDb();

  await db
    .collection('sessions')
    .doc(sessionHash)
    .set({
      uid,
      credentialId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + SESSION_TTL_SECONDS * 1000).toISOString(),
    });

  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps || process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function revokeSessionCookie(
  request: Request,
  response: NextResponse,
  isHttps: boolean
): Promise<void> {
  const rawToken = parseCookieHeader(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  if (rawToken) {
    const sessionHash = hashSessionToken(rawToken);
    try {
      await getAdminDb().collection('sessions').doc(sessionHash).delete();
    } catch {
      // Ignore already-deleted session
    }
  }
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps || process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export async function getSessionMember(request: Request): Promise<SessionContext | null> {
  try {
    const rawToken = parseCookieHeader(request.headers.get('cookie'), SESSION_COOKIE_NAME);
    if (!rawToken || rawToken.length < 20) return null;

    const sessionHash = hashSessionToken(rawToken);
    const db = getAdminDb();
    const sessionSnap = await db.collection('sessions').doc(sessionHash).get();
    if (!sessionSnap.exists) return null;

    const sessionData = sessionSnap.data() as {
      uid?: string;
      credentialId?: string;
      expiresAt?: string;
    };
    if (!sessionData.uid || !sessionData.expiresAt) return null;

    if (Date.parse(sessionData.expiresAt) <= Date.now()) {
      await db.collection('sessions').doc(sessionHash).delete().catch(() => {});
      return null;
    }

    const memberSnap = await db.collection('familyMembers').doc(sessionData.uid).get();
    if (!memberSnap.exists) return null;

    return {
      member: memberSnap.data() as FamilyMember,
      sessionHash,
      credentialId: sessionData.credentialId || '',
    };
  } catch (err) {
    console.error('getSessionMember error:', err);
    return null;
  }
}

export async function listMemberPasskeys(uid: string): Promise<PasskeyInfo[]> {
  const snap = await getAdminDb()
    .collection('passkeys')
    .where('uid', '==', uid)
    .get();
  return snap.docs
    .map((d) => {
      const p = d.data() as StoredPasskey;
      return {
        id: p.id,
        label: p.label || 'Device Passkey',
        deviceType: p.deviceType || 'multiDevice',
        backedUp: Boolean(p.backedUp),
        createdAt: p.createdAt,
        lastUsedAt: p.lastUsedAt || p.createdAt,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
