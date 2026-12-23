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
    const memberPasskeysQuery = db
      .collection('passkeys')
      .where('uid', '==', session.member.uid);

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(passkeyRef);
      if (!snap.exists) return 'not_found' as const;

      const stored = snap.data() as StoredPasskey;
      if (stored.uid !== session.member.uid) return 'forbidden' as const;

      const mineSnap = await tx.get(memberPasskeysQuery);
      if (mineSnap.size <= 1) return 'last_passkey' as const;

      tx.delete(passkeyRef);
      return 'deleted' as const;
    });

    if (outcome === 'not_found') {
      return NextResponse.json({ error: 'Passkey not found.' }, { status: 404 });
    }
    if (outcome === 'forbidden') {
      return NextResponse.json(
        { error: 'Not allowed to remove another member’s passkey.' },
        { status: 403 }
      );
    }
    if (outcome === 'last_passkey') {
      return NextResponse.json(
        { error: 'Add another passkey before removing your last remaining passkey.' },
        { status: 400 }
      );
    }

    // Revoke any active sessions bound to this deleted passkey credential
    const sessionsSnap = await db
      .collection('sessions')
      .where('credentialId', '==', id)
      .get();
    if (!sessionsSnap.empty) {
      let batch = db.batch();
      let ops = 0;
      for (const sDoc of sessionsSnap.docs) {
        batch.delete(sDoc.ref);
        ops += 1;
        if (ops >= 400) {
          await batch.commit();
          batch = db.batch();
          ops = 0;
        }
      }
      if (ops > 0) {
        await batch.commit();
      }
    }

    const remaining = await listMemberPasskeys(session.member.uid);
    return NextResponse.json({ passkeys: remaining });
  } catch (err) {
    console.error('DELETE /api/auth/passkey/[id] error:', err);
    return NextResponse.json({ error: 'Could not remove passkey.' }, { status: 500 });
  }
}
