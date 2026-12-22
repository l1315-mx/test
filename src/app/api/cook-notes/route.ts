import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      recipeId?: string;
      text?: string;
      photoMediaId?: string;
    };
    const recipeId = (body.recipeId || '').trim().slice(0, 128);
    const text = (body.text || '').trim().slice(0, 2000);
    if (!recipeId || !text) {
      return NextResponse.json({ error: 'Recipe ID and note text are required.' }, { status: 400 });
    }

    const db = getAdminDb();
    const recipeSnap = await db.collection('recipes').doc(recipeId).get();
    if (!recipeSnap.exists) {
      return NextResponse.json({ error: 'Recipe not found.' }, { status: 404 });
    }

    const payload = {
      recipeId,
      text,
      photoMediaId: (body.photoMediaId || '').trim().slice(0, 100),
      authorId: session.member.uid,
      authorName: session.member.displayName,
      authorPhotoURL: session.member.photoURL || '',
      createdAt: new Date().toISOString(),
    };

    const ref = await db.collection('cookNotes').add(payload);
    return NextResponse.json({ id: ref.id, ...payload }, { status: 201 });
  } catch (err) {
    console.error('POST /api/cook-notes error:', err);
    return NextResponse.json({ error: 'Could not post cook note.' }, { status: 500 });
  }
}
