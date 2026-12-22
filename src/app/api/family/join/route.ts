import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAdminDb, verifyRequestUser } from '@/lib/firebase-admin';
import type { FamilyMember } from '@/lib/types';

function codesMatch(submitted: string, expected: string): boolean {
  const a = Buffer.from(submitted.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expected.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const user = await verifyRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { joinCode?: string };
    const submitted = (body.joinCode || '').trim();
    if (!submitted) {
      return NextResponse.json({ error: 'Please enter the family join code.' }, { status: 400 });
    }

    const db = getAdminDb();
    const configSnap = await db.collection('familyConfig').doc('main').get();
    if (!configSnap.exists) {
      return NextResponse.json(
        { error: 'This family cookbook has not been initialized yet.' },
        { status: 404 }
      );
    }

    const configData = configSnap.data() as {
      cookbookName?: string;
      joinCode?: string;
    };

    if (!configData.joinCode || !codesMatch(submitted, configData.joinCode)) {
      return NextResponse.json(
        { error: 'That join code did not match. Ask a family member for the current code.' },
        { status: 403 }
      );
    }

    const now = new Date().toISOString();
    const memberRef = db.collection('familyMembers').doc(user.uid);
    const existingMember = await memberRef.get();

    const member: FamilyMember = existingMember.exists
      ? (existingMember.data() as FamilyMember)
      : {
          uid: user.uid,
          displayName: (user.name || user.email?.split('@')[0] || 'Family Chef').slice(0, 100),
          photoURL: (user.picture || '').slice(0, 500),
          role: 'member',
          joinedAt: now,
        };

    if (!existingMember.exists) {
      await memberRef.set(member);
    }

    const membersAgg = await db.collection('familyMembers').count().get();
    return NextResponse.json({
      initialized: true,
      isMember: true,
      cookbookName: configData.cookbookName || 'Family Table',
      joinCode: configData.joinCode,
      member,
      memberCount: membersAgg.data().count,
    });
  } catch (err) {
    console.error('POST /api/family/join error:', err);
    return NextResponse.json(
      { error: 'Unable to verify join code right now.' },
      { status: 500 }
    );
  }
}
