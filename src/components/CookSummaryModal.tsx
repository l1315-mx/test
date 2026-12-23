'use client';

import { useMemo, useRef } from 'react';
import {
  Award,
  BarChart3,
  ChefHat,
  ChevronRight,
  Flame,
  Star,
  ThumbsUp,
  Utensils,
  X,
} from 'lucide-react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { formatCookDate, getFamilyCookSummary } from '@/lib/cook-stats';
import type { CookNote, Recipe } from '@/lib/types';

interface CookSummaryModalProps {
  cookbookName: string;
  recipes: Recipe[];
  cookNotes: CookNote[];
  onSelectRecipe: (recipeId: string) => void;
  onClose: () => void;
}

export function CookSummaryModal({
  cookbookName,
  recipes,
  cookNotes,
  onSelectRecipe,
  onClose,
}: CookSummaryModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalBehavior(dialogRef, onClose);

  const summary = useMemo(
    () => getFamilyCookSummary(recipes, cookNotes),
    [recipes, cookNotes]
  );

  const maxMemberCooks = summary.cookLeaderboard[0]?.cookCount || 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Family cook totals and summaries"
      className="no-print animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 sm:backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        className="index-card animate-modal-enter flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden !rounded-[32px] shadow-2xl"
      >
        {/* Material 3 Expressive Dialog Header */}
        <header className="index-card-header flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3.5">
            <span className="m3-shape-scallop flex h-12 w-12 shrink-0 items-center justify-center bg-m3-tertiary-container text-m3-tertiary">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-xs font-bold text-m3-tertiary">
                {cookbookName} · Kitchen log
              </span>
              <h2 className="m3-display text-xl text-ink sm:text-2xl">
                Cook Totals &amp; Summaries
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cook summary"
            className="m3-btn rounded-full p-2 text-ink-muted hover:bg-m3-surface-container-high hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
          {/* Top Family KPI Tiles (M3 Expressive Tonal Containers) */}
          <section aria-label="Overall family cook totals" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[24px] bg-m3-primary-container/75 p-4">
              <span className="flex items-center gap-1.5 text-xs font-bold text-m3-on-primary-container/80">
                <Flame className="h-3.5 w-3.5 text-m3-primary" />
                Total Cooks
              </span>
              <p className="mt-1 font-mono text-3xl font-bold text-m3-on-primary-container">
                {summary.totalCooks}
              </p>
            </div>

            <div className="rounded-[24px] bg-m3-secondary-container/70 p-4">
              <span className="flex items-center gap-1.5 text-xs font-bold text-m3-on-secondary-container/80">
                <Utensils className="h-3.5 w-3.5 text-m3-secondary" />
                Recipes Cooked
              </span>
              <p className="mt-1 font-mono text-3xl font-bold text-m3-on-secondary-container">
                {summary.recipesCookedCount}
                <span className="text-sm font-medium opacity-70">
                  /{summary.totalRecipesCount}
                </span>
              </p>
            </div>

            <div className="rounded-[24px] bg-m3-tertiary-container/80 p-4">
              <span className="flex items-center gap-1.5 text-xs font-bold text-m3-on-tertiary-container/80">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                Avg Rating
              </span>
              <p className="mt-1 font-mono text-3xl font-bold text-m3-on-tertiary-container">
                {summary.averageRating !== null ? summary.averageRating.toFixed(1) : '—'}
                {summary.ratedCount > 0 && (
                  <span className="ml-1 text-xs font-medium opacity-70">
                    ({summary.ratedCount})
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-[24px] bg-herb-soft/80 p-4">
              <span className="flex items-center gap-1.5 text-xs font-bold text-herb">
                <ThumbsUp className="h-3.5 w-3.5" />
                Make Again
              </span>
              <p className="mt-1 font-mono text-3xl font-bold text-herb">
                {summary.wouldMakeAgainPct !== null ? `${summary.wouldMakeAgainPct}%` : '—'}
              </p>
            </div>
          </section>

          {summary.totalCooks === 0 ? (
            <div className="rounded-3xl border border-dashed border-m3-outline-variant bg-m3-surface-container-low px-6 py-10 text-center">
              <ChefHat className="mx-auto h-9 w-9 text-m3-primary/70" />
              <h3 className="mt-3 text-lg font-semibold text-ink">No cook reviews logged yet</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">
                Open any recipe card and log a cook review with a 1–5 star rating and notes. Your
                family cook totals, top-rated dishes, and chef stats will automatically appear here.
              </p>
            </div>
          ) : (
            <>
              {/* Most Cooked & Top Rated */}
              <div className="grid gap-5 md:grid-cols-2">
                <section className="rounded-2xl border border-paper-border bg-white p-4 shadow-card">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
                    <Flame className="h-4 w-4" />
                    Most Cooked Recipes
                  </h3>
                  <ul className="mt-3 divide-y divide-paper-border/70">
                    {summary.mostCookedRecipes.map(({ recipe, cookCount, averageRating }) => (
                      <li key={recipe.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectRecipe(recipe.id);
                          }}
                          className="group flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-m3-surface-container-low"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink group-hover:text-m3-primary">
                              {recipe.title}
                            </p>
                            <p className="text-xs text-ink-subtle">
                              {averageRating !== null ? `★ ${averageRating.toFixed(1)}` : 'Unrated'}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="rounded-full bg-m3-secondary-container px-2.5 py-0.5 font-mono text-xs font-semibold text-m3-on-secondary-container">
                              {cookCount}×
                            </span>
                            <ChevronRight className="h-4 w-4 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-m3-primary" />
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-2xl border border-paper-border bg-white p-4 shadow-card">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
                    <Award className="h-4 w-4" />
                    Highest Rated Recipes
                  </h3>
                  {summary.topRatedRecipes.length === 0 ? (
                    <p className="mt-3 text-xs text-ink-subtle">
                      Add a star rating to any cook review to rank family favorites here.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-paper-border/70">
                      {summary.topRatedRecipes.map(
                        ({ recipe, averageRating, ratedCount, cookCount }) => (
                          <li key={recipe.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectRecipe(recipe.id);
                              }}
                              className="group flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-m3-surface-container-low"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-ink group-hover:text-m3-primary">
                                  {recipe.title}
                                </p>
                                <p className="text-xs text-ink-subtle">
                                  {ratedCount} {ratedCount === 1 ? 'rating' : 'ratings'} · Cooked{' '}
                                  {cookCount}×
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-800">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                  {averageRating.toFixed(1)}
                                </span>
                                <ChevronRight className="h-4 w-4 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-m3-primary" />
                              </div>
                            </button>
                          </li>
                        )
                      )}
                    </ul>
                  )}
                </section>
              </div>

              {/* Family Chefs Totals */}
              {summary.cookLeaderboard.length > 0 && (
                <section className="rounded-2xl border border-paper-border bg-white p-4 shadow-card">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
                    <ChefHat className="h-4 w-4" />
                    Cook Totals by Family Member
                  </h3>
                  <ul className="mt-3 space-y-3">
                    {summary.cookLeaderboard.map((chef) => {
                      const pct = Math.max(8, Math.round((chef.cookCount / maxMemberCooks) * 100));
                      return (
                        <li key={chef.authorId || chef.authorName} className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-ink">{chef.authorName}</span>
                            <span className="flex items-center gap-2 font-mono text-xs text-ink-muted">
                              {chef.averageRating !== null && (
                                <span className="inline-flex items-center gap-0.5 text-amber-700">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                  {chef.averageRating.toFixed(1)} avg
                                </span>
                              )}
                              <strong className="text-ink">
                                {chef.cookCount} {chef.cookCount === 1 ? 'cook' : 'cooks'}
                              </strong>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-m3-surface-container">
                            <div
                              style={{ transform: `scaleX(${pct / 100})` }}
                              className="h-full w-full origin-left rounded-full bg-m3-primary transition-transform duration-300 ease-m3"
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {/* Recent Family Cook Reviews */}
              {summary.recentReviews.length > 0 && (
                <section>
                  <h3 className="text-sm font-semibold text-m3-primary">Recent Cook Reviews</h3>
                  <div className="mt-3 space-y-2.5">
                    {summary.recentReviews.map(({ note, recipe }) => (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectRecipe(recipe.id);
                        }}
                        className="group block w-full rounded-2xl border border-paper-border bg-white p-3.5 text-left shadow-sm transition-colors hover:border-m3-primary/40 hover:bg-m3-surface-container-low"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink group-hover:text-m3-primary">
                              {recipe.title}
                            </span>
                            <span className="text-ink-subtle">
                              by {note.authorName} · {formatCookDate(note)}
                            </span>
                          </div>
                          {note.rating && (
                            <span className="inline-flex items-center gap-0.5 text-amber-500">
                              {Array.from({ length: 5 }).map((_, i) => (
                                <Star
                                  key={i}
                                  className={`h-3.5 w-3.5 ${
                                    i < note.rating!
                                      ? 'fill-amber-400 text-amber-500'
                                      : 'text-paper-border'
                                  }`}
                                />
                              ))}
                            </span>
                          )}
                        </div>
                        {note.text && (
                          <p className="mt-1.5 line-clamp-2 text-sm text-ink-muted">{note.text}</p>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
