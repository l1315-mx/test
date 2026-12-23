'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  ChefHat,
  Clock,
  ExternalLink,
  FileImage,
  Flame,
  MessageSquarePlus,
  Minus,
  Pencil,
  PlayCircle,
  Plus,
  Printer,
  RotateCw,
  Scale,
  Star,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { formatCookDate, getRecipeCookSummary, RATING_LABELS } from '@/lib/cook-stats';
import { compressImageFile } from '@/lib/image-compress';
import { formatScaledIngredient, parseIngredientsText } from '@/lib/ingredients';
import { enqueueOfflineMutation } from '@/lib/offline-store';
import { getRecipePrimaryCategory } from '@/lib/smart-tagging';
import { detectSocialPlatform } from '@/lib/social-recipe-parser';
import { buildStepIngredientMatcher } from '@/lib/step-ingredients';
import type { CookNote, FamilyMember, Recipe, RecipeCollection } from '@/lib/types';
import { MediaImage, primeMediaCache } from './MediaImage';

const CookModeOverlay = dynamic(
  () => import('./CookModeOverlay').then((m) => m.CookModeOverlay),
  { ssr: false }
);

function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface RecipeDetailProps {
  recipe: Recipe;
  collections: RecipeCollection[];
  notes: CookNote[];
  currentMember: FamilyMember;
  isOffline?: boolean;
  onBack: () => void;
  onEdit: (recipe: Recipe) => void;
  onDelete: (recipe: Recipe) => void;
  onRefresh: () => Promise<void>;
  onOfflineNoteAdded: (note: CookNote) => void;
  onStartTimer: (seconds: number, label: string, recipeTitle: string) => void;
}

export function RecipeDetail({
  recipe,
  collections,
  notes,
  currentMember,
  isOffline = false,
  onBack,
  onEdit,
  onDelete,
  onRefresh,
  onOfflineNoteAdded,
  onStartTimer,
}: RecipeDetailProps) {
  const [targetServings, setTargetServings] = useState<number>(recipe.servings || 4);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());
  const [showInlineAmounts, setShowInlineAmounts] = useState(true);
  const [showVideoPlayer, setShowVideoPlayer] = useState(false);
  const [cookModeOpen, setCookModeOpen] = useState(false);

  const [scansModalOpen, setScansModalOpen] = useState(false);
  const [activeScanIndex, setActiveScanIndex] = useState(0);
  const [scanZoom, setScanZoom] = useState(1);
  const [scanRotation, setScanRotation] = useState(0);

  const [noteText, setNoteText] = useState('');
  const [reviewRating, setReviewRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [ratingPopSeed, setRatingPopSeed] = useState<number>(0);
  const [wouldMakeAgain, setWouldMakeAgain] = useState<boolean | null>(null);
  const [cookedAt, setCookedAt] = useState<string>(() => getTodayLocalDate());
  const [notePhotoPreview, setNotePhotoPreview] = useState<{
    dataUrl: string;
    mimeType: 'image/jpeg' | 'image/webp';
    caption: string;
  } | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');

  const scansDialogRef = useRef<HTMLDivElement | null>(null);
  const rateScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCloseScans = useCallback(() => setScansModalOpen(false), []);
  useModalBehavior(scansDialogRef, handleCloseScans, scansModalOpen);

  useEffect(() => {
    return () => {
      if (rateScrollTimerRef.current) {
        clearTimeout(rateScrollTimerRef.current);
      }
    };
  }, []);

  const handleCloseCookMode = useCallback(() => setCookModeOpen(false), []);

  const baseServings = Math.max(1, recipe.servings || 4);
  const scale = targetServings / baseServings;
  const parsedIngredients = useMemo(
    () => parseIngredientsText(recipe.ingredientsText),
    [recipe.ingredientsText]
  );
  const parseStep = useMemo(
    () => buildStepIngredientMatcher(recipe.ingredientsText, scale),
    [recipe.ingredientsText, scale]
  );
  const parsedSteps = useMemo(
    () => recipe.steps.map((step) => parseStep(step, showInlineAmounts)),
    [recipe.steps, parseStep, showInlineAmounts]
  );
  const cookSummary = useMemo(() => getRecipeCookSummary(notes), [notes]);
  const socialPlatform = useMemo(
    () => (recipe.sourceUrl ? detectSocialPlatform(recipe.sourceUrl) : null),
    [recipe.sourceUrl]
  );
  const totalMinutes = (recipe.prepMinutes || 0) + (recipe.cookMinutes || 0);
  const recipeCollections = useMemo(
    () => collections.filter((c) => recipe.collections.includes(c.id)),
    [collections, recipe.collections]
  );
  const recipeCategory = useMemo(
    () =>
      getRecipePrimaryCategory(
        recipe,
        recipeCollections.map((c) => c.name)
      ),
    [recipe, recipeCollections]
  );

  const scrollToReviews = useCallback(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById('cook-reviews')
      ?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const toggleIngredient = (idx: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleNotePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNoteError('');
    try {
      const compressed = await compressImageFile(file, 'note');
      setNotePhotoPreview(compressed);
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Could not process photo.');
    } finally {
      e.target.value = '';
    }
  };

  const resetReviewForm = () => {
    setNoteText('');
    setReviewRating(0);
    setHoverRating(0);
    setWouldMakeAgain(null);
    setCookedAt(getTodayLocalDate());
    setNotePhotoPreview(null);
  };

  const queueNoteOffline = async (trimmed: string) => {
    const now = new Date().toISOString();
    const tempNoteId = `offline-note-${Date.now()}`;
    const ratingValue = reviewRating > 0 ? reviewRating : undefined;
    const makeAgainValue = wouldMakeAgain === null ? undefined : wouldMakeAgain;
    const cookedAtValue = cookedAt || undefined;

    let tempPhotoId = '';
    if (notePhotoPreview) {
      tempPhotoId = `offline-media-${Date.now()}`;
      primeMediaCache(tempPhotoId, notePhotoPreview.dataUrl);
    }
    await enqueueOfflineMutation({
      id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'create-cook-note',
      tempNoteId,
      recipeId: recipe.id,
      text: trimmed.slice(0, 2000),
      rating: ratingValue,
      wouldMakeAgain: makeAgainValue,
      cookedAt: cookedAtValue,
      pendingPhoto: notePhotoPreview ? { kind: 'note', ...notePhotoPreview } : null,
      createdAt: now,
    });
    onOfflineNoteAdded({
      id: tempNoteId,
      recipeId: recipe.id,
      text: trimmed.slice(0, 2000),
      photoMediaId: tempPhotoId,
      rating: ratingValue,
      wouldMakeAgain: makeAgainValue,
      cookedAt: cookedAtValue,
      authorId: currentMember.uid,
      authorName: currentMember.displayName,
      authorPhotoURL: currentMember.photoURL || '',
      createdAt: now,
    });
    resetReviewForm();
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed && reviewRating === 0) return;
    setSavingNote(true);
    setNoteError('');
    try {
      if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await queueNoteOffline(trimmed);
        return;
      }

      let photoMediaId = '';
      if (notePhotoPreview) {
        const mediaRes = await fetch('/api/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'note',
            dataUrl: notePhotoPreview.dataUrl,
            mimeType: notePhotoPreview.mimeType,
            caption: notePhotoPreview.caption,
          }),
        });
        const mediaData = await mediaRes.json();
        if (!mediaRes.ok) {
          throw new Error(mediaData.error || 'Could not upload note photo.');
        }
        photoMediaId = mediaData.id;
        primeMediaCache(photoMediaId, notePhotoPreview.dataUrl);
      }

      const noteRes = await fetch('/api/cook-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipeId: recipe.id,
          text: trimmed.slice(0, 2000),
          photoMediaId,
          rating: reviewRating > 0 ? reviewRating : undefined,
          wouldMakeAgain: wouldMakeAgain === null ? undefined : wouldMakeAgain,
          cookedAt: cookedAt || undefined,
        }),
      });
      if (!noteRes.ok) {
        const errData = await noteRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Could not post cook review.');
      }

      resetReviewForm();
      await onRefresh();
    } catch (err) {
      if (err instanceof TypeError) {
        await queueNoteOffline(trimmed);
      } else {
        setNoteError(
          err instanceof Error ? err.message : 'Could not save cook review. Please try again.'
        );
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setNoteError('Deleting notes requires an internet connection.');
      return;
    }
    try {
      const res = await fetch(`/api/cook-notes/${encodeURIComponent(noteId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setNoteError('Could not delete note.');
        return;
      }
      await onRefresh();
    } catch {
      setNoteError('Could not delete note.');
    }
  };

  return (
    <>
      <article className="print-recipe-container animate-view-enter mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-6 md:pb-24 md:pt-6">
        {/* Material 3 Expressive Top Action Bar (Tablets, iPads & Laptops) */}
        <div className="no-print mb-5 hidden flex-wrap items-center justify-between gap-3 md:flex">
          <button
            type="button"
            onClick={onBack}
            className="m3-btn inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-ink shadow-card hover:bg-m3-surface-container-high"
          >
            <ArrowLeft className="h-4 w-4 text-m3-primary" />
            Back to Recipe Box
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              id="start-cook-mode-btn"
              type="button"
              onClick={() => setCookModeOpen(true)}
              className="m3-btn inline-flex items-center gap-2 rounded-full bg-m3-primary px-6 py-2.5 text-sm font-bold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-card-hover"
            >
              <ChefHat className="h-4 w-4" />
              Cook Mode
            </button>

            {/* M3 Expressive Connected Card Actions Toolbar */}
            <div className="m3-connected-group" role="group" aria-label="Recipe card actions">
              {recipe.scanMediaIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveScanIndex(0);
                    setScanZoom(1);
                    setScanRotation(0);
                    setScansModalOpen(true);
                  }}
                  className="m3-connected-btn inline-flex items-center gap-1.5 bg-m3-secondary-container/70 px-3.5 py-1.5 text-xs font-bold text-m3-on-secondary-container hover:bg-m3-secondary-container"
                >
                  <FileImage className="h-3.5 w-3.5" />
                  Scan{recipe.scanMediaIds.length > 1 ? `s (${recipe.scanMediaIds.length})` : ''}
                </button>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <Printer className="h-3.5 w-3.5 text-ink-muted" />
                <span className="hidden sm:inline">Print</span>
              </button>

              <button
                type="button"
                onClick={() => onEdit(recipe)}
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <Pencil className="h-3.5 w-3.5 text-m3-primary" />
                <span className="hidden sm:inline">Edit</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Delete "${recipe.title}" from the family recipe box?`)) {
                    onDelete(recipe);
                  }
                }}
                aria-label="Delete recipe"
                className="m3-connected-btn p-2 text-m3-error hover:bg-m3-error-container"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Unfolded Material 3 Expressive × 3x5 Index Card */}
        <div className="index-card overflow-hidden !rounded-[32px] shadow-stack">
          {/* Top Unruled Card Header above Crimson Double Rule */}
          <header className="index-card-header px-5 pb-6 pt-6 sm:px-8 sm:pt-7">
            <div className="grid items-start gap-6 md:grid-cols-12">
              <div
                className={
                  recipe.heroImageUrl || recipe.heroMediaId ? 'md:col-span-8' : 'md:col-span-12'
                }
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-m3-primary">
                  <span className="inline-flex items-center rounded-full bg-m3-primary-container px-3 py-1 font-semibold text-m3-on-primary-container">
                    Added by {recipe.createdByName || 'Our Family'}
                  </span>
                  {recipeCategory.id !== 'other' && (
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 font-semibold ${recipeCategory.badgeClass}`}
                    >
                      {recipeCategory.label}
                    </span>
                  )}
                  {cookSummary.totalCooks > 0 && (
                    <button
                      type="button"
                      onClick={scrollToReviews}
                      className="no-print m3-btn inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-900 ring-1 ring-amber-200/80 hover:bg-amber-100"
                    >
                      {cookSummary.averageRating !== null ? (
                        <>
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          <span className="font-mono font-semibold">
                            {cookSummary.averageRating.toFixed(1)}
                          </span>
                          <span className="text-amber-800/75">
                            · Cooked {cookSummary.totalCooks}×
                          </span>
                        </>
                      ) : (
                        <>
                          <Flame className="h-3.5 w-3.5 text-amber-600" />
                          <span>
                            Cooked {cookSummary.totalCooks}×
                          </span>
                        </>
                      )}
                    </button>
                  )}
                  {recipe.scanMediaIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveScanIndex(0);
                        setScanZoom(1);
                        setScanRotation(0);
                        setScansModalOpen(true);
                      }}
                      className="no-print m3-btn inline-flex items-center gap-1 rounded-full bg-herb-soft px-3 py-1 text-herb md:hidden"
                    >
                      <FileImage className="h-3.5 w-3.5" />
                      View Scan{recipe.scanMediaIds.length > 1 ? `s (${recipe.scanMediaIds.length})` : ''}
                    </button>
                  )}
                  {recipe.sourceUrl && (
                    <a
                      href={recipe.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-print m3-btn inline-flex items-center gap-1 rounded-full border border-m3-outline-variant px-3 py-1 text-ink-muted hover:text-m3-primary"
                    >
                      {socialPlatform ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-m3-primary" />
                          {socialPlatform.actionLabel}
                        </>
                      ) : (
                        <>
                          Original Source <ExternalLink className="h-3 w-3" />
                        </>
                      )}
                    </a>
                  )}
                  {socialPlatform?.embedUrl && !isOffline && (
                    <button
                      type="button"
                      onClick={() => setShowVideoPlayer((v) => !v)}
                      aria-expanded={showVideoPlayer}
                      className={`no-print m3-btn inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium ${
                        showVideoPlayer
                          ? 'bg-m3-primary text-white shadow-sm'
                          : 'bg-m3-secondary-container text-m3-on-secondary-container hover:brightness-95'
                      }`}
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      {showVideoPlayer ? 'Hide Video' : 'Watch Video'}
                    </button>
                  )}
                </div>

              <h1 className="m3-display mt-3 text-3xl text-ink sm:text-4xl">
                {recipe.title}
              </h1>

              {recipe.summary && (
                <p className="mt-2.5 text-sm leading-relaxed text-ink-muted sm:text-base">
                  {recipe.summary}
                </p>
              )}

              {/* Material 3 Expressive Tonal Stat Tiles: Prep / Cook / Total / Yield */}
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-[20px] bg-m3-surface-container px-3.5 py-3">
                  <span className="block text-[11px] font-semibold text-ink-subtle">Prep</span>
                  <span className="mt-0.5 block font-mono text-sm font-bold text-ink">
                    {recipe.prepMinutes ? `${recipe.prepMinutes} min` : '—'}
                  </span>
                </div>
                <div className="rounded-[20px] bg-m3-surface-container px-3.5 py-3">
                  <span className="block text-[11px] font-semibold text-ink-subtle">Cook</span>
                  <span className="mt-0.5 block font-mono text-sm font-bold text-ink">
                    {recipe.cookMinutes ? `${recipe.cookMinutes} min` : '—'}
                  </span>
                </div>
                <div className="rounded-[20px] bg-m3-primary-container/55 px-3.5 py-3">
                  <span className="block text-[11px] font-semibold text-m3-on-primary-container/80">Total</span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-bold text-m3-on-primary-container">
                    <Clock className="h-3.5 w-3.5 text-m3-primary" />
                    {totalMinutes ? `${totalMinutes} min` : '—'}
                  </span>
                </div>
                <div className="rounded-[20px] bg-herb-soft/65 px-3.5 py-3">
                  <span className="block text-[11px] font-semibold text-herb">Yield</span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-bold text-herb">
                    <Users className="h-3.5 w-3.5 text-herb" />
                    {Math.round(targetServings * 10) / 10} {recipe.servingsLabel || 'serv.'}
                  </span>
                </div>
              </div>

              {/* Collections & Tags (M3 Expressive Assist Chips) */}
              {(recipeCollections.length > 0 || recipe.tags.length > 0) && (
                <div className="mt-4 flex flex-wrap gap-1.5 text-xs">
                  {recipeCollections.map((col) => (
                    <span
                      key={col.id}
                      className="rounded-full bg-m3-secondary-container px-3 py-1 font-bold text-m3-on-secondary-container"
                    >
                      {col.name}
                    </span>
                  ))}
                  {recipe.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-m3-outline-variant bg-white px-3 py-1 font-medium text-ink-muted"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Subtle Origin / Source Note + Last Updated */}
              <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-subtle">
                {recipe.sourceName && (
                  <span>
                    Source note:{' '}
                    {recipe.sourceUrl ? (
                      <a
                        href={recipe.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-ink-muted underline decoration-m3-outline-variant underline-offset-2 hover:text-m3-primary"
                      >
                        {recipe.sourceName}
                      </a>
                    ) : (
                      <span className="font-medium text-ink-muted">{recipe.sourceName}</span>
                    )}
                  </span>
                )}
                <span className="no-print">
                  {recipe.sourceName ? '· ' : ''}
                  Updated by {recipe.updatedByName || recipe.createdByName} ·{' '}
                  {new Date(recipe.updatedAt).toLocaleDateString()}
                </span>
              </div>
            </div>

            {(recipe.heroImageUrl || recipe.heroMediaId) && (
              <div className="md:col-span-4">
                <div className="card-photo-frame overflow-hidden">
                  <div className="aspect-[4/3] overflow-hidden rounded-[14px] bg-paper-warm">
                    <MediaImage
                      mediaId={recipe.heroMediaId || undefined}
                      imageUrl={recipe.heroImageUrl || undefined}
                      alt={recipe.title}
                      priority
                      className="h-full w-full object-cover transition-transform duration-500 ease-m3-spatial hover:scale-[1.04]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Privacy-Enhanced Video Player for YouTube / Shorts Recipes */}
          {socialPlatform?.embedUrl && !isOffline && (
            <div className="no-print m3-accordion" data-open={showVideoPlayer ? 'true' : 'false'}>
              <div className="m3-accordion-inner">
                {showVideoPlayer && (
                  <div className="mt-5 overflow-hidden rounded-[24px] border border-paper-border bg-[#111318] shadow-card">
                    <div className="aspect-video w-full">
                      <iframe
                        src={socialPlatform.embedUrl}
                        title={`Recipe video for ${recipe.title}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="h-full w-full border-0"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Pale-Blue Ruled Two-Column Recipe Card Body */}
        <div className="index-card-ruled print-two-col grid gap-8 px-5 py-6 sm:px-8 sm:py-7 md:grid-cols-12">
          {/* Ingredients Column */}
          <section className="md:col-span-5 md:border-r md:border-card-red/25 md:pr-6 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="m3-headline text-sm text-m3-primary">
                Ingredients
              </h2>
              {checkedIngredients.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedIngredients(new Set())}
                  className="no-print m3-btn rounded-full px-2.5 py-1 text-xs font-bold text-m3-primary hover:bg-m3-primary-container/60"
                >
                  Clear checks
                </button>
              )}
            </div>

            {/* Material 3 Expressive Connected Serving Scaler */}
            <div className="no-print mt-3 rounded-[20px] bg-m3-surface-container p-2">
              <div className="flex items-center justify-between gap-2">
                <div className="m3-connected-group !p-1">
                  {[0.5, 1, 2].map((mult) => {
                    const presetServings = Math.max(0.5, Math.round(baseServings * mult * 10) / 10);
                    const active = Math.abs(scale - mult) < 0.01;
                    return (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => setTargetServings(presetServings)}
                        className={`m3-connected-btn inline-flex items-center gap-1 px-2.5 py-1 font-mono text-xs font-bold ${
                          active
                            ? 'm3-connected-btn-active'
                            : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                        }`}
                      >
                        {active && <Check className="h-3 w-3 animate-check-pop" />}
                        {mult === 0.5 ? '½×' : `${mult}×`}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setTargetServings((s) => Math.max(1, Math.round((s - 1) * 10) / 10))
                    }
                    aria-label="Decrease servings"
                    className="m3-btn flex h-7 w-7 items-center justify-center rounded-full border border-m3-outline-variant bg-white text-ink-muted hover:text-ink"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[4rem] text-center font-mono text-xs font-semibold text-ink">
                    {Math.round(targetServings * 10) / 10} {recipe.servingsLabel || 'serv.'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTargetServings((s) => Math.min(200, Math.round((s + 1) * 10) / 10))
                    }
                    aria-label="Increase servings"
                    className="m3-btn flex h-7 w-7 items-center justify-center rounded-full border border-m3-outline-variant bg-white text-ink-muted hover:text-ink"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Ruled Ingredient Lines */}
            <ul className="mt-4 space-y-1 text-[15px] leading-[32px]">
              {parsedIngredients.map((line) => {
                if (line.isHeader) {
                  return (
                    <li
                      key={line.index}
                      className="pt-2 text-xs font-semibold uppercase tracking-wider text-herb first:pt-0"
                    >
                      {line.headerText}
                    </li>
                  );
                }
                const formatted = formatScaledIngredient(line, scale);
                const checked = checkedIngredients.has(line.index);
                return (
                  <li key={line.index} className="print-avoid-break">
                    <button
                      type="button"
                      onClick={() => toggleIngredient(line.index)}
                      className={`group flex w-full items-start gap-2.5 rounded-xl px-2 py-0.5 text-left transition-[colors,transform] duration-200 hover:bg-m3-surface-container-high/70 active:scale-[0.985] ${
                        checked ? 'text-ink-subtle line-through' : 'text-ink'
                      }`}
                    >
                      <span
                        className={`no-print mt-2 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-2 transition-colors ${
                          checked
                            ? 'animate-check-pop border-m3-primary bg-m3-primary text-white'
                            : 'border-ink-subtle bg-white group-hover:border-m3-primary'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span className="leading-[30px]">
                        {formatted.quantity && (
                          <strong className="mr-1.5 font-mono text-[14px] font-semibold text-ink">
                            {formatted.quantity}
                          </strong>
                        )}
                        <span>{formatted.rest}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Preparation Steps Column */}
          <section className="md:col-span-7 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-m3-primary">
                Directions
              </h2>
              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowInlineAmounts((v) => !v)}
                  aria-pressed={showInlineAmounts}
                  title="Intelligently show scaled ingredient amounts inline with directions"
                  className={`m3-btn inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    showInlineAmounts
                      ? 'border-transparent bg-m3-primary-container text-m3-on-primary-container'
                      : 'border-m3-outline-variant bg-white text-ink-muted hover:text-ink'
                  }`}
                >
                  <Scale className="h-3.5 w-3.5" />
                  Inline amounts
                </button>
                {checkedSteps.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setCheckedSteps(new Set())}
                    className="m3-btn rounded-full px-2.5 py-1 text-xs font-medium text-m3-primary hover:bg-m3-primary-container/60"
                  >
                    Reset steps
                  </button>
                )}
              </div>
            </div>

            <ol className="mt-4 space-y-4">
              {recipe.steps.map((_, idx) => {
                const checked = checkedSteps.has(idx);
                const segments = parsedSteps[idx] || [];
                return (
                  <li
                    key={idx}
                    className={`print-avoid-break rounded-2xl border border-transparent px-3 py-2 transition-[opacity,background-color,border-color] duration-200 ease-m3 ${
                      checked
                        ? 'bg-m3-surface-container/60 opacity-60'
                        : 'hover:border-paper-border hover:bg-white/80'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleStep(idx)}
                        aria-label={`Mark step ${idx + 1} complete`}
                        className={`m3-btn mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold ${
                          checked
                            ? 'animate-check-pop bg-herb text-white shadow-sm'
                            : 'bg-m3-primary-container text-m3-on-primary-container hover:bg-m3-primary hover:text-white'
                        }`}
                      >
                        {checked ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : idx + 1}
                      </button>

                      <p className="flex-1 text-[16px] leading-[32px] text-ink">
                        {segments.map((seg, sIdx) => {
                          if (seg.type === 'timer' && seg.seconds) {
                            return (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() =>
                                  onStartTimer(seg.seconds!, seg.label || seg.text, recipe.title)
                                }
                                title={`Start ${seg.text} timer`}
                                className="m3-btn mx-0.5 inline-flex items-center gap-1 rounded-lg bg-herb-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-herb hover:bg-herb hover:text-white"
                              >
                                <Timer className="no-print h-3.5 w-3.5" />
                                {seg.text}
                              </button>
                            );
                          }
                          if (
                            seg.type === 'ingredient' &&
                            seg.amountLabel &&
                            seg.ingredientIndex !== undefined
                          ) {
                            const ingChecked = checkedIngredients.has(seg.ingredientIndex);
                            return (
                              <span key={sIdx} className="inline">
                                <span>{seg.text}</span>{' '}
                                <button
                                  type="button"
                                  onClick={() => toggleIngredient(seg.ingredientIndex!)}
                                  title={`${seg.fullIngredient} — click to check off`}
                                  className={`m3-btn mr-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 align-baseline font-mono text-[12px] font-semibold leading-none transition-colors ${
                                    ingChecked
                                      ? 'bg-herb-soft text-herb line-through'
                                      : 'bg-m3-primary-container/85 text-m3-on-primary-container hover:bg-m3-primary hover:text-white'
                                  }`}
                                >
                                  {ingChecked && (
                                    <Check className="no-print h-3 w-3 animate-check-pop" />
                                  )}
                                  {seg.amountLabel}
                                </button>
                              </span>
                            );
                          }
                          return <span key={sIdx}>{seg.text}</span>;
                        })}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>

      {/* Clipped 3x5 Family Cook Reviews & Summary Section */}
      <section id="cook-reviews" className="no-print mt-10 scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-ink">
              Cook Reviews &amp; Notes{' '}
              <span className="ml-1 inline-flex items-center rounded-full bg-m3-surface-container-high px-2.5 py-0.5 font-mono text-xs font-medium text-ink-muted">
                {cookSummary.totalCooks}
              </span>
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Rate how it turned out, track how often you&apos;ve made it, and share notes or photos.
            </p>
          </div>
        </div>

        {/* Per-Recipe Cook Totals & Rating Summary Card */}
        {cookSummary.totalCooks > 0 && (
          <div className="mb-5 rounded-[24px] border border-paper-border bg-white p-5 shadow-card">
            <div className="grid gap-5 md:grid-cols-12 md:items-center">
              {/* Left: Average Rating / Total Cooks Hero */}
              <div className="flex items-center gap-4 md:col-span-4 md:border-r md:border-paper-border md:pr-5">
                {cookSummary.averageRating !== null ? (
                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-4xl font-bold tracking-tight text-ink">
                        {cookSummary.averageRating.toFixed(1)}
                      </span>
                      <span className="text-xs font-medium text-ink-subtle">/ 5</span>
                    </div>
                    <div className="mt-1 flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-4 w-4 ${
                            i < Math.round(cookSummary.averageRating!)
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-paper-border'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      {cookSummary.ratedCount}{' '}
                      {cookSummary.ratedCount === 1 ? 'rating' : 'ratings'} ·{' '}
                      {cookSummary.totalCooks}{' '}
                      {cookSummary.totalCooks === 1 ? 'cook' : 'cooks'}
                    </p>
                  </div>
                ) : (
                  <div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-3xl font-bold text-m3-primary">
                      <Flame className="h-6 w-6" />
                      {cookSummary.totalCooks}×
                    </span>
                    <p className="mt-1 text-xs text-ink-muted">
                      Logged {cookSummary.totalCooks === 1 ? 'once' : `${cookSummary.totalCooks} times`} · Not rated yet
                    </p>
                  </div>
                )}
              </div>

              {/* Middle: 5★ to 1★ Material 3 Distribution Bars */}
              <div className="space-y-1.5 md:col-span-4">
                {[5, 4, 3, 2, 1].map((star, idx) => {
                  const count = cookSummary.ratingDistribution[idx];
                  const ratio =
                    cookSummary.ratedCount > 0 ? count / cookSummary.ratedCount : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-xs">
                      <span className="inline-flex w-8 shrink-0 items-center justify-end gap-0.5 font-mono font-medium text-ink-muted">
                        {star}
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-m3-surface-container">
                        <div
                          style={{ transform: `scaleX(${ratio})` }}
                          className="h-full w-full origin-left rounded-full bg-amber-400 transition-transform duration-300 ease-m3"
                        />
                      </div>
                      <span className="w-6 shrink-0 text-right font-mono text-[11px] text-ink-subtle">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Right: Cook Totals & Make-Again KPIs */}
              <div className="grid grid-cols-2 gap-2.5 md:col-span-4">
                <div className="rounded-2xl bg-m3-primary-container/55 px-3.5 py-2.5">
                  <span className="block text-[11px] font-medium text-m3-on-primary-container/80">
                    Times Cooked
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-base font-bold text-m3-on-primary-container">
                    <Flame className="h-4 w-4 text-m3-primary" />
                    {cookSummary.totalCooks}×
                  </span>
                </div>
                <div className="rounded-2xl bg-herb-soft/75 px-3.5 py-2.5">
                  <span className="block text-[11px] font-medium text-herb">Make Again</span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-base font-bold text-herb">
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {cookSummary.wouldMakeAgainPct !== null
                      ? `${cookSummary.wouldMakeAgainPct}%`
                      : '—'}
                  </span>
                </div>
                {cookSummary.lastCookedAt && (
                  <div className="col-span-2 rounded-2xl bg-m3-surface-container px-3.5 py-2">
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <Calendar className="h-3.5 w-3.5 text-m3-primary" />
                      Last cooked <strong className="font-medium text-ink">{cookSummary.lastCookedAt}</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {cookSummary.cooksByMember.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-paper-border pt-3 text-xs">
                <span className="font-medium text-ink-subtle">Cooked by:</span>
                {cookSummary.cooksByMember.map((member) => (
                  <span
                    key={member.authorName}
                    className="inline-flex items-center gap-1 rounded-full bg-m3-surface-container px-2.5 py-0.5 font-medium text-ink"
                  >
                    {member.authorName}
                    <span className="font-mono text-[11px] text-m3-primary">{member.count}×</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Log a Cook & Review 3x5 Card */}
        <form onSubmit={handleAddNote} className="index-card overflow-hidden">
          <div className="index-card-header flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <span className="text-xs font-semibold text-m3-primary">
              Log a cook &amp; review · {currentMember.displayName}
            </span>
            {reviewRating > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                {reviewRating}/5 · {RATING_LABELS[reviewRating]}
              </span>
            )}
          </div>
          <div className="index-card-ruled-compact px-5 py-4">
            {/* Interactive Star Rating & Cook Verdict Row */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-paper-border bg-m3-surface-container-low/80 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-ink-muted">Rate this cook:</span>
                <div
                  className="inline-flex items-center gap-0.5"
                  onMouseLeave={() => setHoverRating(0)}
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= (hoverRating || reviewRating);
                    const confirmed = star <= reviewRating;
                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => {
                          const next = star === reviewRating ? 0 : star;
                          setReviewRating(next);
                          if (next > 0) setRatingPopSeed((s) => s + 1);
                        }}
                        onMouseEnter={() => setHoverRating(star)}
                        aria-label={`Rate ${star} out of 5 stars`}
                        aria-pressed={reviewRating === star}
                        className="m3-btn rounded-full p-1 hover:bg-amber-100/70"
                      >
                        <Star
                          key={confirmed ? `${star}-${ratingPopSeed}` : star}
                          style={
                            confirmed && ratingPopSeed > 0
                              ? { animationDelay: `${(star - 1) * 35}ms` }
                              : undefined
                          }
                          className={`h-5 w-5 transition-transform duration-200 ease-m3-spring hover:scale-125 ${
                            active
                              ? `fill-amber-400 text-amber-500 ${confirmed && ratingPopSeed > 0 ? 'm3-star-pop' : ''}`
                              : 'text-m3-outline-variant hover:text-amber-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                {(hoverRating || reviewRating) > 0 && (
                  <span className="text-xs font-medium text-amber-800">
                    {RATING_LABELS[hoverRating || reviewRating]}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1">
                  <span className="mr-1 text-xs text-ink-muted">Make again?</span>
                  <button
                    type="button"
                    onClick={() => setWouldMakeAgain((v) => (v === true ? null : true))}
                    aria-pressed={wouldMakeAgain === true}
                    className={`m3-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      wouldMakeAgain === true
                        ? 'bg-herb text-white shadow-sm'
                        : 'border border-m3-outline-variant bg-white text-ink-muted hover:text-ink'
                    }`}
                  >
                    <ThumbsUp className="h-3 w-3" />
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setWouldMakeAgain((v) => (v === false ? null : false))}
                    aria-pressed={wouldMakeAgain === false}
                    className={`m3-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      wouldMakeAgain === false
                        ? 'bg-m3-error-container text-m3-on-error-container'
                        : 'border border-m3-outline-variant bg-white text-ink-muted hover:text-ink'
                    }`}
                  >
                    <ThumbsDown className="h-3 w-3" />
                    No
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 rounded-full border border-m3-outline-variant bg-white px-2.5 py-1 text-xs text-ink-muted">
                  <Calendar className="h-3.5 w-3.5 text-m3-primary" />
                  <span className="sr-only">Date cooked</span>
                  <input
                    type="date"
                    value={cookedAt}
                    onChange={(e) => setCookedAt(e.target.value)}
                    className="bg-transparent font-mono text-xs text-ink focus:outline-none"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={2}
              maxLength={2000}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="How did it turn out? Jot down tweaks, oven timing, or substitutions (optional if you leave a star rating)…"
              className="w-full resize-none bg-transparent text-sm leading-[28px] text-ink placeholder:text-ink-subtle focus:outline-none"
            />

            {notePhotoPreview && (
              <div className="animate-card-enter relative mt-2 inline-block">
                <div className="card-photo-frame">
                  <img
                    src={notePhotoPreview.dataUrl}
                    alt="Cook review preview"
                    className="h-24 w-32 rounded-[10px] object-cover"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setNotePhotoPreview(null)}
                  aria-label="Remove attached photo"
                  className="m3-btn absolute -right-2 -top-2 rounded-full bg-ink p-1.5 text-white shadow-card"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {noteError && (
              <p role="alert" className="mt-2 text-xs font-medium text-m3-error">
                {noteError}
              </p>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-paper-border pt-3">
              <label className="m3-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-ink-muted hover:bg-m3-surface-container-high hover:text-ink">
                <Camera className="h-4 w-4 text-m3-primary" />
                Attach photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleNotePhotoChange}
                  className="hidden"
                />
              </label>

              <button
                type="submit"
                disabled={savingNote || (!noteText.trim() && reviewRating === 0)}
                className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-primary px-5 py-2 text-xs font-medium text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-45"
              >
                <MessageSquarePlus className="h-4 w-4" />
                {savingNote ? 'Saving…' : 'Post Cook Review'}
              </button>
            </div>
          </div>
        </form>

        {/* Existing Pinned Cook Review Cards */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {notes.length === 0 ? (
            <p className="text-sm text-ink-subtle sm:col-span-2">
              No cooks logged yet—rate your cook or pin a tip after making this dish.
            </p>
          ) : (
            notes.map((note, idx) => (
              <div
                key={note.id}
                style={idx < 8 ? { animationDelay: `${Math.min(idx * 35, 240)}ms` } : undefined}
                className={`index-card overflow-hidden ${idx < 8 ? 'animate-card-enter' : ''}`}
              >
                <div className="index-card-header flex items-center justify-between gap-2 px-5 py-2.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-ink">{note.authorName}</span>
                    <span className="text-ink-subtle">· {formatCookDate(note)}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {typeof note.rating === 'number' && note.rating >= 1 && (
                      <span
                        aria-label={`Rated ${note.rating} out of 5 stars`}
                        className="inline-flex items-center gap-0.5"
                      >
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
                    {note.authorId === currentMember.uid && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note.id)}
                        aria-label="Delete cook review"
                        className="m3-btn rounded-full p-1.5 text-ink-subtle hover:bg-m3-error-container hover:text-m3-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="index-card-ruled-compact px-5 py-3">
                  {typeof note.wouldMakeAgain === 'boolean' && (
                    <div className="mb-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          note.wouldMakeAgain
                            ? 'bg-herb-soft text-herb'
                            : 'bg-m3-surface-container-high text-ink-muted'
                        }`}
                      >
                        {note.wouldMakeAgain ? (
                          <>
                            <ThumbsUp className="h-3 w-3" />
                            Would make again
                          </>
                        ) : (
                          <>
                            <ThumbsDown className="h-3 w-3" />
                            Needs tweaks
                          </>
                        )}
                      </span>
                    </div>
                  )}
                  {note.text ? (
                    <p className="whitespace-pre-wrap text-sm leading-[28px] text-ink">
                      {note.text}
                    </p>
                  ) : (
                    note.rating && (
                      <p className="text-sm italic leading-[28px] text-ink-muted">
                        Rated {note.rating}/5 — {RATING_LABELS[note.rating]}
                      </p>
                    )
                  )}
                  {note.photoMediaId && (
                    <div className="card-photo-frame mt-3 inline-block max-w-xs">
                      <MediaImage
                        mediaId={note.photoMediaId}
                        alt={`Made by ${note.authorName}`}
                        className="max-h-48 w-full rounded-[10px] object-cover"
                      />
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </article>

      {/* Original Recipe Card Scans Viewer Modal */}
      {scansModalOpen && recipe.scanMediaIds.length > 0 && (
        <div
          ref={scansDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Original recipe card scans"
          className="no-print animate-backdrop-enter fixed inset-0 z-50 flex flex-col bg-[#111318]/95 p-4 sm:p-6 sm:backdrop-blur-[2px]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-white">
            <div>
              <h3 className="text-lg font-semibold">Original Recipe Card Scan</h3>
              <p className="text-xs text-white/70">
                Page {activeScanIndex + 1} of {recipe.scanMediaIds.length}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScanZoom((z) => Math.max(0.5, z - 0.25))}
                aria-label="Zoom out"
                className="m3-btn rounded-full bg-white/10 p-2.5 hover:bg-white/20"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="font-mono text-xs">{Math.round(scanZoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setScanZoom((z) => Math.min(3, z + 0.25))}
                aria-label="Zoom in"
                className="m3-btn rounded-full bg-white/10 p-2.5 hover:bg-white/20"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setScanRotation((r) => (r + 90) % 360)}
                aria-label="Rotate 90 degrees"
                className="m3-btn rounded-full bg-white/10 p-2.5 hover:bg-white/20"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setScansModalOpen(false)}
                aria-label="Close scan viewer"
                className="m3-btn rounded-full bg-white/15 p-2.5 hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center overflow-auto rounded-3xl bg-black/40 p-4">
            <div
              style={{
                transform: `scale(${scanZoom}) rotate(${scanRotation}deg)`,
                transition: 'transform 220ms cubic-bezier(0.05, 0.7, 0.1, 1)',
              }}
              className="origin-center"
            >
              <MediaImage
                mediaId={recipe.scanMediaIds[activeScanIndex]}
                alt={`Original scan ${activeScanIndex + 1} for ${recipe.title}`}
                className="max-h-[75vh] max-w-full rounded-2xl shadow-2xl"
              />
            </div>
          </div>

          {recipe.scanMediaIds.length > 1 && (
            <div className="mt-3 flex justify-center gap-2">
              {recipe.scanMediaIds.map((id, idx) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveScanIndex(idx);
                    setScanZoom(1);
                    setScanRotation(0);
                  }}
                  className={`m3-btn rounded-full px-4 py-1.5 text-xs font-medium ${
                    idx === activeScanIndex
                      ? 'bg-[#A8C7FA] text-[#062E6F] shadow-sm'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                >
                  Page {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Static Material 3 Expressive Bottom Navigation Bar (Phones Only; 3 simple actions) */}
      <nav
        aria-label="Mobile recipe navigation"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-paper-border bg-white shadow-[0_-2px_10px_rgba(11,87,208,0.06)] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 items-center px-4 py-1.5">
          <button
            type="button"
            onClick={onBack}
            className="m3-btn group flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink"
          >
            <span className="flex h-8 w-16 items-center justify-center rounded-full transition-colors group-hover:bg-m3-surface-container-high">
              <ArrowLeft className="h-5 w-5" />
            </span>
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => setCookModeOpen(true)}
            className="m3-btn group flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-bold text-m3-primary"
          >
            <span className="flex h-8 w-16 items-center justify-center rounded-[14px] bg-m3-primary text-white shadow-sm">
              <ChefHat className="h-5 w-5" />
            </span>
            <span>Cook</span>
          </button>

          <button
            type="button"
            onClick={() => onEdit(recipe)}
            className="m3-btn group flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink"
          >
            <span className="flex h-8 w-16 items-center justify-center rounded-full transition-colors group-hover:bg-m3-surface-container-high">
              <Pencil className="h-5 w-5" />
            </span>
            <span>Edit</span>
          </button>
        </div>
      </nav>

      {/* Full-screen Cook Mode */}
      {cookModeOpen && (
        <CookModeOverlay
          recipe={recipe}
          scale={scale}
          checkedIngredients={checkedIngredients}
          checkedSteps={checkedSteps}
          onToggleIngredient={toggleIngredient}
          onToggleStep={toggleStep}
          onStartTimer={onStartTimer}
          onRateCook={() => {
            setCookModeOpen(false);
            if (rateScrollTimerRef.current) clearTimeout(rateScrollTimerRef.current);
            rateScrollTimerRef.current = setTimeout(() => {
              scrollToReviews();
            }, 120);
          }}
          onClose={handleCloseCookMode}
        />
      )}
    </>
  );
}
