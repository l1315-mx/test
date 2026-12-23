import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';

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
    const ref = db.collection('cookNotes').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Cook note not found.' }, { status: 404 });
    }
    const data = snap.data() as { authorId?: string; photoMediaId?: string };
    if (data.authorId !== session.member.uid) {
      return NextResponse.json({ error: 'Only the note author can delete this note.' }, { status: 403 });
    }
    const batch = db.batch();
    batch.delete(ref);
    if (typeof data.photoMediaId === 'string' && data.photoMediaId.trim()) {
      batch.delete(db.collection('media').doc(data.photoMediaId.trim()));
    }
    await batch.commit();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/cook-notes/[id] error:', err);
    return NextResponse.json({ error: 'Could not delete cook note.' }, { status: 500 });
  }
}
