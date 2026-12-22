import { NextResponse } from 'next/server';
import { getAdminDb, verifyRequestUser } from '@/lib/firebase-admin';
import type { FamilyMember, FamilyStatus } from '@/lib/types';

export async function GET(request: Request) {
  const user = await verifyRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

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
    const memberSnap = await db.collection('familyMembers').doc(user.uid).get();

    if (!memberSnap.exists) {
      const status: FamilyStatus = {
        initialized: true,
        isMember: false,
        cookbookName: configData.cookbookName || 'Family Table',
      };
      return NextResponse.json(status);
    }

    const membersAgg = await db.collection('familyMembers').count().get();
    const status: FamilyStatus = {
      initialized: true,
      isMember: true,
      cookbookName: configData.cookbookName || 'Family Table',
      member: memberSnap.data() as FamilyMember,
      joinCode: configData.joinCode || '',
      memberCount: membersAgg.data().count,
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
