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
      rating?: number;
      wouldMakeAgain?: boolean;
      cookedAt?: string;
      photoMediaId?: string;
    };
    const recipeId = (body.recipeId || '').trim().slice(0, 128);
    const text = (body.text || '').trim().slice(0, 2000);

    const rawRating = body.rating;
    const rating =
      typeof rawRating === 'number' &&
      Number.isInteger(rawRating) &&
      rawRating >= 1 &&
      rawRating <= 5
        ? rawRating
        : undefined;

    const wouldMakeAgain =
      typeof body.wouldMakeAgain === 'boolean' ? body.wouldMakeAgain : undefined;

    const rawCookedAt = typeof body.cookedAt === 'string' ? body.cookedAt.trim() : '';
    const cookedAt = /^\d{4}-\d{2}-\d{2}$/.test(rawCookedAt) ? rawCookedAt : undefined;

    if (!recipeId || (!text && rating === undefined)) {
      return NextResponse.json(
        { error: 'Please select a star rating or add cook notes.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const recipeSnap = await db.collection('recipes').doc(recipeId).get();
    if (!recipeSnap.exists) {
      return NextResponse.json({ error: 'Recipe not found.' }, { status: 404 });
    }

    const payload: Record<string, unknown> = {
      recipeId,
      text,
      photoMediaId: (body.photoMediaId || '').trim().slice(0, 100),
      authorId: session.member.uid,
      authorName: session.member.displayName,
      authorPhotoURL: session.member.photoURL || '',
      createdAt: new Date().toISOString(),
    };
    if (rating !== undefined) payload.rating = rating;
    if (wouldMakeAgain !== undefined) payload.wouldMakeAgain = wouldMakeAgain;
    if (cookedAt !== undefined) payload.cookedAt = cookedAt;

    const ref = await db.collection('cookNotes').add(payload);
    return NextResponse.json({ id: ref.id, ...payload }, { status: 201 });
  } catch (err) {
    console.error('POST /api/cook-notes error:', err);
    return NextResponse.json({ error: 'Could not save cook review.' }, { status: 500 });
  }
}
