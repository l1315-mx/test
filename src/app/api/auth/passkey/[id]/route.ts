import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  getSessionMember,
  listMemberPasskeys,
  type StoredPasskey,
} from '@/lib/passkey-session';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const db = getAdminDb();
    const passkeyRef = db.collection('passkeys').doc(id);
    const snap = await passkeyRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Passkey not found.' }, { status: 404 });
    }

    const stored = snap.data() as StoredPasskey;
    if (stored.uid !== session.member.uid) {
      return NextResponse.json({ error: 'Not allowed to remove another member’s passkey.' }, { status: 403 });
    }

    const allMine = await listMemberPasskeys(session.member.uid);
    if (allMine.length <= 1) {
      return NextResponse.json(
        { error: 'Add another passkey before removing your last remaining passkey.' },
        { status: 400 }
      );
    }

    await passkeyRef.delete();
    const remaining = await listMemberPasskeys(session.member.uid);
    return NextResponse.json({ passkeys: remaining });
  } catch (err) {
    console.error('DELETE /api/auth/passkey/[id] error:', err);
    return NextResponse.json({ error: 'Could not remove passkey.' }, { status: 500 });
  }
}
