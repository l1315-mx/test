import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { extractIngredientKeys } from '@/lib/ingredients';
import { getSessionMember } from '@/lib/passkey-session';
import type { Recipe } from '@/lib/types';

function sanitizeOptionalUrl(raw: unknown, maxLen: number): string {
  const val = typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
  if (
    !val ||
    val.startsWith('https://') ||
    val.startsWith('http://') ||
    /^\/recipes\/[a-zA-Z0-9._-]+$/.test(val)
  ) {
    return val;
  }
  return '';
}

export async function PATCH(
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
    const ref = db.collection('recipes').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Recipe not found.' }, { status: 404 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    const ingredientsText =
      typeof body.ingredientsText === 'string' ? body.ingredientsText.trim().slice(0, 12000) : '';
    const steps = Array.isArray(body.steps)
      ? body.steps
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim().slice(0, 2000))
          .filter(Boolean)
          .slice(0, 80)
      : [];

    if (!title || !ingredientsText || steps.length === 0) {
      return NextResponse.json(
        { error: 'Title, ingredients, and at least one step are required.' },
        { status: 400 }
      );
    }

    const existing = snap.data() as Omit<Recipe, 'id'>;
    const now = new Date().toISOString();
    const updated: Omit<Recipe, 'id'> = {
      ...existing,
      title,
      summary: typeof body.summary === 'string' ? body.summary.trim().slice(0, 400) : '',
      sourceName: typeof body.sourceName === 'string' ? body.sourceName.trim().slice(0, 100) : '',
      sourceUrl: sanitizeOptionalUrl(body.sourceUrl, 500),
      prepMinutes: Math.min(1440, Math.max(0, Number(body.prepMinutes) || 0)),
      cookMinutes: Math.min(2880, Math.max(0, Number(body.cookMinutes) || 0)),
      servings: Math.min(100, Math.max(1, Number(body.servings) || 4)),
      servingsLabel:
        typeof body.servingsLabel === 'string' && body.servingsLabel.trim()
          ? body.servingsLabel.trim().slice(0, 40)
          : 'servings',
      ingredientsText,
      ingredientKeys: extractIngredientKeys(ingredientsText),
      steps,
      tags: Array.isArray(body.tags)
        ? body.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().toLowerCase().slice(0, 40))
            .filter(Boolean)
            .slice(0, 20)
        : [],
      collections: Array.isArray(body.collections)
        ? body.collections
            .filter((c): c is string => typeof c === 'string')
            .slice(0, 20)
        : [],
      heroImageUrl: sanitizeOptionalUrl(body.heroImageUrl, 1000),
      heroMediaId:
        typeof body.heroMediaId === 'string' ? body.heroMediaId.trim().slice(0, 100) : '',
      scanMediaIds: Array.isArray(body.scanMediaIds)
        ? body.scanMediaIds
            .filter((sid): sid is string => typeof sid === 'string' && sid.trim().length > 0)
            .slice(0, 10)
        : [],
      updatedBy: session.member.uid,
      updatedByName: session.member.displayName,
      updatedAt: now,
    };

    await ref.set(updated);
    return NextResponse.json({ id, ...updated });
  } catch (err) {
    console.error('PATCH /api/recipes/[id] error:', err);
    return NextResponse.json({ error: 'Could not update recipe.' }, { status: 500 });
  }
}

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
    await getAdminDb().collection('recipes').doc(id).delete();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/recipes/[id] error:', err);
    return NextResponse.json({ error: 'Could not delete recipe.' }, { status: 500 });
  }
}
