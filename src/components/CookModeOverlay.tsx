'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Minus,
  Plus,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { formatScaledIngredient, parseIngredientsText } from '@/lib/ingredients';
import { parseStepTimers } from '@/lib/timers';
import type { Recipe } from '@/lib/types';

interface CookModeOverlayProps {
  recipe: Recipe;
  scale: number;
  checkedIngredients: Set<number>;
  checkedSteps: Set<number>;
  onToggleIngredient: (index: number) => void;
  onToggleStep: (index: number) => void;
  onStartTimer: (seconds: number, label: string, recipeTitle: string) => void;
  onClose: () => void;
}

export function CookModeOverlay({
  recipe,
  scale,
  checkedIngredients,
  checkedSteps,
  onToggleIngredient,
  onToggleStep,
  onStartTimer,
  onClose,
}: CookModeOverlayProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [fontScale, setFontScale] = useState<'md' | 'lg' | 'xl'>('lg');
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const parsedIngredients = parseIngredientsText(recipe.ingredientsText);
  const currentStep = recipe.steps[stepIndex] || '';
  const stepSegments = parseStepTimers(currentStep);

  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null;
    let released = false;

    const requestWakeLock = async () => {
      if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (!released) setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          if (!released) setWakeLockActive(false);
        });
      } catch {
        setWakeLockActive(false);
      }
    };

    requestWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setStepIndex((i) => Math.min(recipe.steps.length - 1, i + 1));
      }
      if (e.key === 'ArrowLeft') {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', handleKey);
      sentinel?.release().catch(() => {});
    };
  }, [onClose, recipe.steps.length]);

  const textSizeClass =
    fontScale === 'xl'
      ? 'text-2xl sm:text-4xl leading-[1.45]'
      : fontScale === 'lg'
        ? 'text-xl sm:text-3xl leading-[1.5]'
        : 'text-lg sm:text-2xl leading-[1.55]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cook mode for ${recipe.title}`}
      className="no-print animate-backdrop-enter fixed inset-0 z-40 flex flex-col bg-[#111318] text-white"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-mono uppercase tracking-[0.14em] text-red-400">Cook Mode</span>
            {wakeLockActive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-emerald-300">
                <Sun className="h-3 w-3" />
                Screen awake
              </span>
            )}
          </div>
          <h2 className="truncate font-serif text-lg font-medium sm:text-xl">{recipe.title}</h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center rounded-full border border-white/15 p-0.5 sm:flex">
            <button
              type="button"
              onClick={() =>
                setFontScale((s) => (s === 'xl' ? 'lg' : s === 'lg' ? 'md' : 'md'))
              }
              aria-label="Decrease text size"
              className="m3-btn rounded-full px-2.5 py-1 text-xs text-white/80 hover:bg-white/10"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs text-white/70">Aa</span>
            <button
              type="button"
              onClick={() =>
                setFontScale((s) => (s === 'md' ? 'lg' : s === 'lg' ? 'xl' : 'xl'))
              }
              aria-label="Increase text size"
              className="m3-btn rounded-full px-2.5 py-1 text-xs text-white/80 hover:bg-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowIngredients((v) => !v)}
            className={`m3-btn inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${
              showIngredients
                ? 'border-red-400 bg-terracotta text-white'
                : 'border-white/20 bg-white/5 text-white hover:bg-white/10'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span>Ingredients</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Cook Mode"
            className="m3-btn rounded-full border border-white/15 p-2 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Step Area + Optional Ingredients Drawer */}
      <div className="relative flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10 sm:px-14">
          <div key={stepIndex} className="animate-view-enter w-full max-w-3xl">
            <div className="mb-5 flex items-center justify-between">
              <span className="font-mono text-sm uppercase tracking-[0.16em] text-slate-400">
                Step {stepIndex + 1} of {recipe.steps.length}
              </span>
              <button
                type="button"
                onClick={() => onToggleStep(stepIndex)}
                className={`m3-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium ${
                  checkedSteps.has(stepIndex)
                    ? 'bg-herb text-white'
                    : 'border border-white/20 text-white/80 hover:bg-white/10'
                }`}
              >
                <Check className={`h-3.5 w-3.5 ${checkedSteps.has(stepIndex) ? 'animate-check-pop' : ''}`} />
                {checkedSteps.has(stepIndex) ? 'Completed' : 'Mark step done'}
              </button>
            </div>

            <p className={`font-serif font-normal text-white ${textSizeClass}`}>
              {stepSegments.map((seg, idx) =>
                seg.type === 'timer' && seg.seconds ? (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      onStartTimer(seg.seconds!, seg.label || seg.text, recipe.title)
                    }
                    className="m3-btn mx-1 inline-flex items-center gap-1.5 rounded-full bg-terracotta px-3.5 py-0.5 align-baseline font-sans text-[0.72em] font-semibold text-white hover:bg-terracotta-hover"
                  >
                    <Timer className="h-[0.9em] w-[0.9em]" />
                    {seg.text}
                  </button>
                ) : (
                  <span key={idx}>{seg.text}</span>
                )
              )}
            </p>
          </div>
        </div>

        {/* Ingredients Side Drawer */}
        {showIngredients && (
          <aside className="animate-view-enter absolute inset-y-0 right-0 z-10 w-full max-w-sm overflow-y-auto border-l border-white/10 bg-[#181B22] p-6 shadow-2xl sm:static">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-serif text-lg font-medium text-white">Ingredients</h3>
                <p className="text-xs text-slate-400">
                  Scaled for {Math.round(recipe.servings * scale * 10) / 10}{' '}
                  {recipe.servingsLabel || 'servings'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIngredients(false)}
                className="m3-btn rounded-full p-1.5 text-white/70 hover:bg-white/10 sm:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ul className="space-y-2 text-sm">
              {parsedIngredients.map((line) => {
                if (line.isHeader) {
                  return (
                    <li
                      key={line.index}
                      className="pt-3 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-red-400"
                    >
                      {line.headerText}
                    </li>
                  );
                }
                const formatted = formatScaledIngredient(line, scale);
                const checked = checkedIngredients.has(line.index);
                return (
                  <li key={line.index}>
                    <button
                      type="button"
                      onClick={() => onToggleIngredient(line.index)}
                      className={`m3-btn flex w-full items-start gap-2.5 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/5 ${
                        checked ? 'line-through opacity-50' : ''
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'animate-check-pop border-herb bg-herb text-white'
                            : 'border-white/30 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <span>
                        {formatted.quantity && (
                          <strong className="mr-1.5 font-semibold text-white">
                            {formatted.quantity}
                          </strong>
                        )}
                        <span className="text-slate-200">{formatted.rest}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      {/* Step Navigation Footer */}
      <footer
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        className="flex items-center justify-between gap-4 border-t border-white/10 px-4 py-4 sm:px-8"
      >
        <button
          type="button"
          onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          disabled={stepIndex === 0}
          className="m3-btn inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-35"
        >
          <ChevronLeft className="h-5 w-5" />
          Previous
        </button>

        <div className="hidden items-center gap-1.5 sm:flex">
          {recipe.steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Go to step ${idx + 1}`}
              className={`h-2.5 rounded-full transition-all duration-300 ease-m3 ${
                idx === stepIndex
                  ? 'w-8 bg-terracotta'
                  : checkedSteps.has(idx)
                    ? 'w-2.5 bg-herb'
                    : 'w-2.5 bg-white/25 hover:bg-white/50'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (stepIndex < recipe.steps.length - 1) {
              setStepIndex((i) => i + 1);
            } else {
              onClose();
            }
          }}
          className="m3-btn inline-flex items-center gap-2 rounded-full bg-terracotta px-5 py-3 text-sm font-medium text-white hover:bg-terracotta-hover"
        >
          {stepIndex < recipe.steps.length - 1 ? (
            <>
              Next Step
              <ChevronRight className="h-5 w-5" />
            </>
          ) : (
            <>
              Finish Cooking
              <Check className="h-5 w-5" />
            </>
          )}
        </button>
      </footer>
    </div>
  );
}
