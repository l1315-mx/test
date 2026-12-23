import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember, listMemberPasskeys } from '@/lib/passkey-session';
import type { FamilyStatus } from '@/lib/types';

export async function GET(request: Request) {
  try {
    const db = getAdminDb();
    const configSnap = await db.collection('familyConfig').doc('main').get();

    if (!configSnap.exists) {
      const status: FamilyStatus = {
        initialized: false,
        isMember: false,
        cookbookName: 'Family Table',
      };
      return NextResponse.json(status);
    }

    const configData = configSnap.data() as {
      cookbookName?: string;
      joinCode?: string;
    };

    const session = await getSessionMember(request);
    if (!session) {
      const status: FamilyStatus = {
        initialized: true,
        isMember: false,
        cookbookName: configData.cookbookName || 'Family Table',
      };
      return NextResponse.json(status);
    }

    const [membersAgg, passkeys] = await Promise.all([
      db.collection('familyMembers').count().get(),
      listMemberPasskeys(session.member.uid),
    ]);

    const status: FamilyStatus = {
      initialized: true,
      isMember: true,
      cookbookName: configData.cookbookName || 'Family Table',
      member: session.member,
      joinCode: configData.joinCode || '',
      memberCount: membersAgg.data().count,
      passkeys,
    };
    return NextResponse.json(status);
  } catch (err) {
    console.error('GET /api/family/status error:', err);
    return NextResponse.json(
      { error: 'Unable to load family cookbook status.' },
      { status: 500 }
    );
  }
}
