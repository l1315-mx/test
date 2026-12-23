import { FieldValue } from 'firebase-admin/firestore';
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
    const colRef = db.collection('collections').doc(id);
    const referencingSnap = await db
      .collection('recipes')
      .where('collections', 'array-contains', id)
      .get();

    const docs = referencingSnap.docs;
    if (docs.length === 0) {
      await colRef.delete();
    } else {
      for (let i = 0; i < docs.length; i += 400) {
        const batch = db.batch();
        if (i === 0) {
          batch.delete(colRef);
        }
        for (const recipeDoc of docs.slice(i, i + 400)) {
          batch.update(recipeDoc.ref, {
            collections: FieldValue.arrayRemove(id),
          });
        }
        await batch.commit();
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/collections/[id] error:', err);
    return NextResponse.json({ error: 'Could not delete collection.' }, { status: 500 });
  }
}
