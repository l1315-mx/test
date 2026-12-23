import type { CookNote, Recipe } from './types';

export interface RecipeCookSummary {
  totalCooks: number;
  ratedCount: number;
  averageRating: number | null;
  /** Counts for [5★, 4★, 3★, 2★, 1★] */
  ratingDistribution: [number, number, number, number, number];
  wouldMakeAgainYes: number;
  wouldMakeAgainTotal: number;
  wouldMakeAgainPct: number | null;
  lastCookedAt: string | null;
  cooksByMember: Array<{ authorName: string; count: number }>;
}

export interface FamilyCookSummary {
  totalCooks: number;
  recipesCookedCount: number;
  totalRecipesCount: number;
  ratedCount: number;
  averageRating: number | null;
  wouldMakeAgainPct: number | null;
  mostCookedRecipes: Array<{
    recipe: Recipe;
    cookCount: number;
    averageRating: number | null;
  }>;
  topRatedRecipes: Array<{
    recipe: Recipe;
    averageRating: number;
    ratedCount: number;
    cookCount: number;
  }>;
  cookLeaderboard: Array<{
    authorId: string;
    authorName: string;
    cookCount: number;
    averageRating: number | null;
  }>;
  recentReviews: Array<{
    note: CookNote;
    recipe: Recipe;
  }>;
}

export function formatCookDate(note: Pick<CookNote, 'cookedAt' | 'createdAt'>): string {
  if (note.cookedAt && /^\d{4}-\d{2}-\d{2}$/.test(note.cookedAt)) {
    const [y, m, d] = note.cookedAt.split('-').map(Number);
    const localDate = new Date(y, m - 1, d);
    return localDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return new Date(note.createdAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function noteSortTimestamp(note: CookNote): number {
  if (note.cookedAt && /^\d{4}-\d{2}-\d{2}$/.test(note.cookedAt)) {
    const [y, m, d] = note.cookedAt.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  return new Date(note.createdAt).getTime() || 0;
}

export function getRecipeCookSummary(notes: CookNote[]): RecipeCookSummary {
  const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let ratingSum = 0;
  let ratedCount = 0;
  let makeAgainYes = 0;
  let makeAgainTotal = 0;
  const memberCounts = new Map<string, number>();

  let latestNote: CookNote | null = null;
  let latestTs = -1;

  for (const n of notes) {
    if (typeof n.rating === 'number' && n.rating >= 1 && n.rating <= 5) {
      const r = Math.round(n.rating);
      ratingSum += r;
      ratedCount += 1;
      dist[5 - r] += 1;
    }
    if (typeof n.wouldMakeAgain === 'boolean') {
      makeAgainTotal += 1;
      if (n.wouldMakeAgain) makeAgainYes += 1;
    }
    const name = n.authorName || 'Family Member';
    memberCounts.set(name, (memberCounts.get(name) || 0) + 1);

    const ts = noteSortTimestamp(n);
    if (ts > latestTs) {
      latestTs = ts;
      latestNote = n;
    }
  }

  const cooksByMember = Array.from(memberCounts.entries())
    .map(([authorName, count]) => ({ authorName, count }))
    .sort((a, b) => b.count - a.count || a.authorName.localeCompare(b.authorName));

  return {
    totalCooks: notes.length,
    ratedCount,
    averageRating: ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 10) / 10 : null,
    ratingDistribution: dist,
    wouldMakeAgainYes: makeAgainYes,
    wouldMakeAgainTotal: makeAgainTotal,
    wouldMakeAgainPct:
      makeAgainTotal > 0 ? Math.round((makeAgainYes / makeAgainTotal) * 100) : null,
    lastCookedAt: latestNote ? formatCookDate(latestNote) : null,
    cooksByMember,
  };
}

export function getFamilyCookSummary(
  recipes: Recipe[],
  allNotes: CookNote[]
): FamilyCookSummary {
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));
  const notesByRecipe = new Map<string, CookNote[]>();

  let totalRatingSum = 0;
  let totalRated = 0;
  let makeAgainYes = 0;
  let makeAgainTotal = 0;

  const memberMap = new Map<
    string,
    { authorId: string; authorName: string; cookCount: number; ratingSum: number; ratedCount: number }
  >();

  for (const note of allNotes) {
    if (!recipeMap.has(note.recipeId)) continue;

    const bucket = notesByRecipe.get(note.recipeId) || [];
    bucket.push(note);
    notesByRecipe.set(note.recipeId, bucket);

    const hasRating = typeof note.rating === 'number' && note.rating >= 1 && note.rating <= 5;
    if (hasRating) {
      totalRatingSum += note.rating!;
      totalRated += 1;
    }
    if (typeof note.wouldMakeAgain === 'boolean') {
      makeAgainTotal += 1;
      if (note.wouldMakeAgain) makeAgainYes += 1;
    }

    const memberKey = note.authorId || note.authorName;
    const entry = memberMap.get(memberKey) || {
      authorId: note.authorId,
      authorName: note.authorName || 'Family Member',
      cookCount: 0,
      ratingSum: 0,
      ratedCount: 0,
    };
    entry.cookCount += 1;
    if (hasRating) {
      entry.ratingSum += note.rating!;
      entry.ratedCount += 1;
    }
    memberMap.set(memberKey, entry);
  }

  const perRecipeStats = Array.from(notesByRecipe.entries()).map(([recipeId, recipeNotes]) => {
    const recipe = recipeMap.get(recipeId)!;
    const summary = getRecipeCookSummary(recipeNotes);
    return { recipe, summary };
  });

  const mostCookedRecipes = [...perRecipeStats]
    .sort(
      (a, b) =>
        b.summary.totalCooks - a.summary.totalCooks ||
        (b.summary.averageRating ?? 0) - (a.summary.averageRating ?? 0) ||
        a.recipe.title.localeCompare(b.recipe.title)
    )
    .slice(0, 6)
    .map(({ recipe, summary }) => ({
      recipe,
      cookCount: summary.totalCooks,
      averageRating: summary.averageRating,
    }));

  const topRatedRecipes = perRecipeStats
    .filter(({ summary }) => summary.averageRating !== null)
    .sort(
      (a, b) =>
        (b.summary.averageRating ?? 0) - (a.summary.averageRating ?? 0) ||
        b.summary.ratedCount - a.summary.ratedCount ||
        b.summary.totalCooks - a.summary.totalCooks
    )
    .slice(0, 6)
    .map(({ recipe, summary }) => ({
      recipe,
      averageRating: summary.averageRating!,
      ratedCount: summary.ratedCount,
      cookCount: summary.totalCooks,
    }));

  const cookLeaderboard = Array.from(memberMap.values())
    .sort((a, b) => b.cookCount - a.cookCount || a.authorName.localeCompare(b.authorName))
    .map((m) => ({
      authorId: m.authorId,
      authorName: m.authorName,
      cookCount: m.cookCount,
      averageRating:
        m.ratedCount > 0 ? Math.round((m.ratingSum / m.ratedCount) * 10) / 10 : null,
    }));

  const validNotes = allNotes
    .filter((n) => recipeMap.has(n.recipeId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const recentReviews = validNotes.slice(0, 8).map((note) => ({
    note,
    recipe: recipeMap.get(note.recipeId)!,
  }));

  return {
    totalCooks: validNotes.length,
    recipesCookedCount: notesByRecipe.size,
    totalRecipesCount: recipes.length,
    ratedCount: totalRated,
    averageRating: totalRated > 0 ? Math.round((totalRatingSum / totalRated) * 10) / 10 : null,
    wouldMakeAgainPct:
      makeAgainTotal > 0 ? Math.round((makeAgainYes / makeAgainTotal) * 100) : null,
    mostCookedRecipes,
    topRatedRecipes,
    cookLeaderboard,
    recentReviews,
  };
}

export const RATING_LABELS: Record<number, string> = {
  1: 'Skip next time',
  2: 'Needs tweaks',
  3: 'Good',
  4: 'Really good',
  5: 'Family favorite!',
};
