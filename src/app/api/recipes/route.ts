import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { extractIngredientKeys } from '@/lib/ingredients';
import { getSessionMember } from '@/lib/passkey-session';
import { analyzeRecipeForTagsAndGroup } from '@/lib/smart-tagging';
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

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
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

    if (!title) {
      return NextResponse.json({ error: 'Please enter a recipe title.' }, { status: 400 });
    }
    if (!ingredientsText) {
      return NextResponse.json({ error: 'Please enter at least one ingredient.' }, { status: 400 });
    }
    if (steps.length === 0) {
      return NextResponse.json({ error: 'Please enter at least one cooking step.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 400) : '';
    const prepMinutes = Math.min(1440, Math.max(0, Number(body.prepMinutes) || 0));
    const cookMinutes = Math.min(2880, Math.max(0, Number(body.cookMinutes) || 0));
    const providedTags = Array.isArray(body.tags)
      ? body.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().toLowerCase().slice(0, 40))
          .filter(Boolean)
          .slice(0, 20)
      : [];
    const finalTags =
      providedTags.length > 0
        ? providedTags
        : analyzeRecipeForTagsAndGroup({
            title,
            summary,
            ingredientsText,
            steps,
            prepMinutes,
            cookMinutes,
          }).suggestedTags;

    const recipeData: Omit<Recipe, 'id'> = {
      title,
      summary,
      sourceName: typeof body.sourceName === 'string' ? body.sourceName.trim().slice(0, 100) : '',
      sourceUrl: sanitizeOptionalUrl(body.sourceUrl, 500),
      prepMinutes,
      cookMinutes,
      servings: Math.min(100, Math.max(1, Number(body.servings) || 4)),
      servingsLabel:
        typeof body.servingsLabel === 'string' && body.servingsLabel.trim()
          ? body.servingsLabel.trim().slice(0, 40)
          : 'servings',
      ingredientsText,
      ingredientKeys: extractIngredientKeys(ingredientsText),
      steps,
      tags: finalTags,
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
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .slice(0, 10)
        : [],
      createdBy: session.member.uid,
      createdByName: session.member.displayName,
      updatedBy: session.member.uid,
      updatedByName: session.member.displayName,
      createdAt: now,
      updatedAt: now,
    };

    const ref = await getAdminDb().collection('recipes').add(recipeData);
    return NextResponse.json({ id: ref.id, ...recipeData }, { status: 201 });
  } catch (err) {
    console.error('POST /api/recipes error:', err);
    return NextResponse.json({ error: 'Could not save recipe.' }, { status: 500 });
  }
}
