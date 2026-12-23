'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Minus,
  Plus,
  Scale,
  Star,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { formatScaledIngredient, parseIngredientsText } from '@/lib/ingredients';
import { buildStepIngredientMatcher } from '@/lib/step-ingredients';
import type { Recipe } from '@/lib/types';
import { WavyProgressBar } from './WavyProgressBar';

interface CookModeOverlayProps {
  recipe: Recipe;
  scale: number;
  checkedIngredients: Set<number>;
  checkedSteps: Set<number>;
  onToggleIngredient: (index: number) => void;
  onToggleStep: (index: number) => void;
  onStartTimer: (seconds: number, label: string, recipeTitle: string) => void;
  onRateCook?: () => void;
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
  onRateCook,
  onClose,
}: CookModeOverlayProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [showIngredients, setShowIngredients] = useState(false);
  const [showInlineAmounts, setShowInlineAmounts] = useState(true);
  const [fontScale, setFontScale] = useState<'md' | 'lg' | 'xl'>('lg');
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const goToStep = useCallback(
    (targetIdx: number) => {
      setStepIndex((prev) => {
        const clamped = Math.max(0, Math.min(recipe.steps.length - 1, targetIdx));
        if (clamped !== prev) {
          setStepDirection(clamped > prev ? 1 : -1);
        }
        return clamped;
      });
    },
    [recipe.steps.length]
  );

  const parsedIngredients = useMemo(
    () => parseIngredientsText(recipe.ingredientsText),
    [recipe.ingredientsText]
  );
  const parseStep = useMemo(
    () => buildStepIngredientMatcher(recipe.ingredientsText, scale),
    [recipe.ingredientsText, scale]
  );
  const currentStep = recipe.steps[stepIndex] || '';
  const stepSegments = useMemo(
    () => parseStep(currentStep, showInlineAmounts),
    [parseStep, currentStep, showInlineAmounts]
  );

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
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === 'ArrowRight') {
        setStepIndex((i) => {
          const next = Math.min(recipe.steps.length - 1, i + 1);
          if (next !== i) setStepDirection(1);
          return next;
        });
      }
      if (e.key === 'ArrowLeft') {
        setStepIndex((i) => {
          const next = Math.max(0, i - 1);
          if (next !== i) setStepDirection(-1);
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', handleKey);
      sentinel?.release().catch(() => {});
    };
  }, [recipe.steps.length]);

  const textSizeClass =
    fontScale === 'xl'
      ? 'text-2xl sm:text-4xl leading-[1.45]'
      : fontScale === 'lg'
        ? 'text-xl sm:text-3xl leading-[1.5]'
        : 'text-lg sm:text-2xl leading-[1.55]';

  const progressPct =
    recipe.steps.length > 0 ? Math.round(((stepIndex + 1) / recipe.steps.length) * 100) : 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cook mode for ${recipe.title}`}
      className="no-print animate-backdrop-enter fixed inset-0 z-40 flex flex-col bg-[#111318] text-[#E2E2E9]"
    >
      {/* Material 3 Dark Top App Bar */}
      <header className="flex items-center justify-between gap-3 bg-[#1D2026] px-4 py-3.5 sm:px-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[#A8C7FA]">Cook Mode</span>
            {wakeLockActive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0F5223]/70 px-2.5 py-0.5 text-[11px] font-medium text-[#C4EED0]">
                <Sun className="h-3 w-3" />
                Screen awake
              </span>
            )}
          </div>
          <h2 className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">
            {recipe.title}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center rounded-full border border-white/15 bg-white/5 p-0.5 sm:flex">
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
            <span className="px-2 text-xs font-medium text-white/75">Aa</span>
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
            onClick={() => setShowInlineAmounts((v) => !v)}
            aria-pressed={showInlineAmounts}
            title="Show scaled ingredient amounts inline with directions"
            className={`m3-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium sm:text-sm ${
              showInlineAmounts
                ? 'bg-[#004A77] text-[#C2E7FF]'
                : 'border border-white/20 bg-white/5 text-white hover:bg-white/10'
            }`}
          >
            <Scale className="h-4 w-4" />
            <span className="hidden sm:inline">Amounts</span>
          </button>

          <button
            type="button"
            onClick={() => setShowIngredients((v) => !v)}
            className={`m3-btn inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium sm:px-4 sm:text-sm ${
              showIngredients
                ? 'bg-[#004A77] text-[#C2E7FF]'
                : 'border border-white/20 bg-white/5 text-white hover:bg-white/10'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span className="hidden sm:inline">Ingredients</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Cook Mode"
            className="m3-btn rounded-full p-2.5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Pure-GPU Material 3 Expressive Wavy Progress Indicator */}
      <div className="flex h-3 w-full items-center bg-[#1D2026] px-4 sm:px-8">
        <WavyProgressBar progressPct={progressPct} variant="dark" transitionMs={420} />
      </div>

      {/* Main Step Area + Optional Ingredients Drawer */}
      <div className="relative flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10 sm:px-14">
          <div
            key={stepIndex}
            className={`${stepDirection >= 0 ? 'm3-step-next' : 'm3-step-prev'} w-full max-w-3xl`}
          >
            <div className="mb-5 flex items-center justify-between">
              <span className="inline-flex items-center rounded-[14px] bg-[#1D2433] px-4 py-1.5 text-xs font-bold tracking-wide text-[#A8C7FA]">
                Step {stepIndex + 1} of {recipe.steps.length}
              </span>
              <button
                type="button"
                onClick={() => onToggleStep(stepIndex)}
                className={`m3-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold ${
                  checkedSteps.has(stepIndex)
                    ? 'rounded-[14px] bg-[#0F5223] text-[#C4EED0]'
                    : 'rounded-full border border-white/20 text-white/90 hover:bg-white/10'
                }`}
              >
                <Check
                  className={`h-3.5 w-3.5 ${checkedSteps.has(stepIndex) ? 'animate-check-pop' : ''}`}
                />
                {checkedSteps.has(stepIndex) ? 'Completed' : 'Mark step done'}
              </button>
            </div>

            <p className={`font-sans font-normal tracking-tight text-white ${textSizeClass}`}>
              {stepSegments.map((seg, idx) => {
                if (seg.type === 'timer' && seg.seconds) {
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        onStartTimer(seg.seconds!, seg.label || seg.text, recipe.title)
                      }
                      className="m3-btn mx-1 inline-flex items-center gap-1.5 rounded-xl bg-[#004A77] px-3.5 py-0.5 align-baseline font-mono text-[0.72em] font-semibold text-[#C2E7FF] hover:bg-[#00639B]"
                    >
                      <Timer className="h-[0.9em] w-[0.9em]" />
                      {seg.text}
                    </button>
                  );
                }
                if (
                  seg.type === 'ingredient' &&
                  seg.amountLabel &&
                  seg.ingredientIndex !== undefined
                ) {
                  const isChecked = checkedIngredients.has(seg.ingredientIndex);
                  return (
                    <span key={idx} className="inline">
                      <span>{seg.text}</span>{' '}
                      <button
                        type="button"
                        onClick={() => onToggleIngredient(seg.ingredientIndex!)}
                        title={`${seg.fullIngredient} — tap to check off`}
                        className={`m3-btn mr-0.5 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 align-baseline font-mono text-[0.62em] font-semibold transition-colors ${
                          isChecked
                            ? 'bg-[#0F5223] text-[#C4EED0] line-through'
                            : 'border border-[#A8C7FA]/35 bg-[#1F3760] text-[#D3E3FD] hover:bg-[#29497E]'
                        }`}
                      >
                        {isChecked && <Check className="h-[0.95em] w-[0.95em] animate-check-pop" />}
                        {seg.amountLabel}
                      </button>
                    </span>
                  );
                }
                return <span key={idx}>{seg.text}</span>;
              })}
            </p>
          </div>
        </div>

        {/* Material 3 Dark Side Sheet: Ingredients */}
        {showIngredients && (
          <aside className="m3-sheet-right absolute inset-y-0 right-0 z-10 w-full max-w-sm overflow-y-auto border-l border-white/10 bg-[#1D2026] p-6 shadow-2xl sm:static">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-white">Ingredients</h3>
                <p className="text-xs text-[#C4C7C5]">
                  Scaled for {Math.round(recipe.servings * scale * 10) / 10}{' '}
                  {recipe.servingsLabel || 'servings'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIngredients(false)}
                className="m3-btn rounded-full p-2 text-white/70 hover:bg-white/10 sm:hidden"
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
                      className="pt-3 text-xs font-semibold uppercase tracking-wider text-[#A8C7FA]"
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
                      className={`m3-btn flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-[opacity,background-color,transform] duration-200 ease-m3 hover:bg-white/5 active:scale-[0.985] ${
                        checked ? 'line-through opacity-50' : ''
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-2 transition-colors ${
                          checked
                            ? 'animate-check-pop border-[#A8C7FA] bg-[#A8C7FA] text-[#062E6F]'
                            : 'border-white/35 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span>
                        {formatted.quantity && (
                          <strong className="mr-1.5 font-mono font-semibold text-white">
                            {formatted.quantity}
                          </strong>
                        )}
                        <span className="text-[#E2E2E9]">{formatted.rest}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      {/* Material 3 Dark Bottom Action Bar */}
      <footer
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        className="flex items-center justify-between gap-4 border-t border-white/10 bg-[#1D2026] px-4 py-4 sm:px-8"
      >
        <button
          type="button"
          onClick={() => goToStep(stepIndex - 1)}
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
              onClick={() => goToStep(idx)}
              aria-label={`Go to step ${idx + 1}`}
              className={`h-2.5 rounded-full transition-[width,background-color,transform] duration-300 ease-m3-emphasized active:scale-90 ${
                idx === stepIndex
                  ? 'w-8 bg-[#A8C7FA]'
                  : checkedSteps.has(idx)
                    ? 'w-2.5 bg-[#6DD58C]'
                    : 'w-2.5 bg-white/25 hover:bg-white/50'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          {stepIndex === recipe.steps.length - 1 && onRateCook && (
            <button
              type="button"
              onClick={onRateCook}
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-[#1F3760] px-4 py-3 text-sm font-medium text-[#D3E3FD] hover:bg-[#29497E]"
            >
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              <span className="hidden sm:inline">Rate Cook</span>
              <span className="sm:hidden">Rate</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (stepIndex < recipe.steps.length - 1) {
                goToStep(stepIndex + 1);
              } else {
                onClose();
              }
            }}
            className="m3-btn inline-flex items-center gap-2 rounded-full bg-[#A8C7FA] px-6 py-3 text-sm font-semibold text-[#062E6F] shadow-card hover:bg-[#D3E3FD]"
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
        </div>
      </footer>
    </div>
  );
}
