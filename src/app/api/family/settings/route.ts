import { NextResponse } from 'next/server';
import { getAdminDb, verifyRequestUser } from '@/lib/firebase-admin';

export async function PATCH(request: Request) {
  const user = await verifyRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const memberSnap = await db.collection('familyMembers').doc(user.uid).get();
    if (!memberSnap.exists) {
      return NextResponse.json({ error: 'Family membership required.' }, { status: 403 });
    }

    const body = (await request.json()) as {
      cookbookName?: string;
      joinCode?: string;
    };

    const updates: Record<string, string> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.cookbookName === 'string') {
      const name = body.cookbookName.trim();
      if (name.length < 1 || name.length > 80) {
        return NextResponse.json(
          { error: 'Cookbook name must be between 1 and 80 characters.' },
          { status: 400 }
        );
      }
      updates.cookbookName = name;
    }

    if (typeof body.joinCode === 'string') {
      const code = body.joinCode.trim();
      if (code.length < 4 || code.length > 40) {
        return NextResponse.json(
          { error: 'Join code must be between 4 and 40 characters.' },
          { status: 400 }
        );
      }
      updates.joinCode = code;
    }

    const configRef = db.collection('familyConfig').doc('main');
    await configRef.update(updates);
    const updatedSnap = await configRef.get();
    const data = updatedSnap.data() as { cookbookName: string; joinCode: string };

    return NextResponse.json({
      cookbookName: data.cookbookName,
      joinCode: data.joinCode,
    });
  } catch (err) {
    console.error('PATCH /api/family/settings error:', err);
    return NextResponse.json(
      { error: 'Could not update family settings.' },
      { status: 500 }
    );
  }
}
