'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChefHat,
  Clock,
  ExternalLink,
  FileImage,
  MessageSquarePlus,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCw,
  Timer,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { compressImageFile } from '@/lib/image-compress';
import { formatScaledIngredient, parseIngredientsText } from '@/lib/ingredients';
import { enqueueOfflineMutation } from '@/lib/offline-store';
import { parseStepTimers } from '@/lib/timers';
import type { CookNote, FamilyMember, Recipe, RecipeCollection } from '@/lib/types';
import { CookModeOverlay } from './CookModeOverlay';
import { MediaImage, primeMediaCache } from './MediaImage';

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
  const [cookModeOpen, setCookModeOpen] = useState(false);

  const [scansModalOpen, setScansModalOpen] = useState(false);
  const [activeScanIndex, setActiveScanIndex] = useState(0);
  const [scanZoom, setScanZoom] = useState(1);
  const [scanRotation, setScanRotation] = useState(0);

  const [noteText, setNoteText] = useState('');
  const [notePhotoPreview, setNotePhotoPreview] = useState<{
    dataUrl: string;
    mimeType: 'image/jpeg' | 'image/webp';
    caption: string;
  } | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');

  const baseServings = Math.max(1, recipe.servings || 4);
  const scale = targetServings / baseServings;
  const parsedIngredients = parseIngredientsText(recipe.ingredientsText);
  const totalMinutes = (recipe.prepMinutes || 0) + (recipe.cookMinutes || 0);
  const recipeCollections = collections.filter((c) => recipe.collections.includes(c.id));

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

  const queueNoteOffline = async (trimmed: string) => {
    const now = new Date().toISOString();
    const tempNoteId = `offline-note-${Date.now()}`;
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
      pendingPhoto: notePhotoPreview ? { kind: 'note', ...notePhotoPreview } : null,
      createdAt: now,
    });
    onOfflineNoteAdded({
      id: tempNoteId,
      recipeId: recipe.id,
      text: trimmed.slice(0, 2000),
      photoMediaId: tempPhotoId,
      authorId: currentMember.uid,
      authorName: currentMember.displayName,
      authorPhotoURL: currentMember.photoURL || '',
      createdAt: now,
    });
    setNoteText('');
    setNotePhotoPreview(null);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed) return;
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
        }),
      });
      if (!noteRes.ok) {
        const errData = await noteRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Could not post cook note.');
      }

      setNoteText('');
      setNotePhotoPreview(null);
      await onRefresh();
    } catch (err) {
      if (err instanceof TypeError) {
        await queueNoteOffline(trimmed);
      } else {
        setNoteError(
          err instanceof Error ? err.message : 'Could not save cook note. Please try again.'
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
    <article className="print-recipe-container animate-view-enter mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-6 md:pb-24 md:pt-6">
      {/* Top Action Bar (Tablets, iPads & Laptops) */}
      <div className="no-print mb-5 hidden flex-wrap items-center justify-between gap-3 md:flex">
        <button
          type="button"
          onClick={onBack}
          className="m3-btn inline-flex items-center gap-2 rounded-full bg-card-manila px-4 py-2 text-xs font-semibold text-ink hover:bg-[#E4EBF5]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Recipe Box
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="start-cook-mode-btn"
            type="button"
            onClick={() => setCookModeOpen(true)}
            className="m3-btn inline-flex items-center gap-2 rounded-full bg-terracotta px-5 py-2 text-xs font-semibold tracking-wide text-white shadow-card hover:bg-terracotta-hover hover:shadow-card-hover"
          >
            <ChefHat className="h-4 w-4" />
            Cook Mode
          </button>

          {recipe.scanMediaIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveScanIndex(0);
                setScanZoom(1);
                setScanRotation(0);
                setScansModalOpen(true);
              }}
              className="m3-btn inline-flex items-center gap-1.5 rounded-full border border-paper-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-card-manila"
            >
              <FileImage className="h-3.5 w-3.5 text-herb" />
              Scan{recipe.scanMediaIds.length > 1 ? `s (${recipe.scanMediaIds.length})` : ''}
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="m3-btn inline-flex items-center gap-1.5 rounded-full border border-paper-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-card-manila"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Print Card</span>
          </button>

          <button
            type="button"
            onClick={() => onEdit(recipe)}
            className="m3-btn inline-flex items-center gap-1.5 rounded-full border border-paper-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-card-manila"
          >
            <Pencil className="h-3.5 w-3.5" />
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
            className="m3-btn rounded-full border border-paper-border bg-white p-2.5 text-ink-muted hover:border-terracotta/40 hover:bg-terracotta-soft hover:text-terracotta"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Unfolded Heirloom Index Card */}
      <div className="index-card overflow-hidden shadow-stack">
        {/* Top Unruled Card Header above Crimson Double Rule */}
        <header className="index-card-header px-5 pb-5 pt-5 sm:px-8 sm:pt-6">
          <div className="grid items-start gap-6 md:grid-cols-12">
            <div
              className={
                recipe.heroImageUrl || recipe.heroMediaId ? 'md:col-span-8' : 'md:col-span-12'
              }
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs uppercase tracking-[0.14em] text-herb">
                <span className="font-bold">
                  FROM THE KITCHEN OF: {recipe.sourceName || 'OUR FAMILY'}
                </span>
                {recipe.sourceUrl && (
                  <a
                    href={recipe.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="no-print inline-flex items-center gap-1 text-terracotta hover:underline"
                  >
                    Source <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight text-ink sm:text-4xl sm:leading-[1.12]">
                {recipe.title}
              </h1>

              {recipe.summary && (
                <p className="mt-2.5 text-sm leading-relaxed text-ink-muted sm:text-base">
                  {recipe.summary}
                </p>
              )}

              {/* Pre-printed Index Card Blanks: PREP / COOK / TOTAL / YIELD */}
              <div className="mt-5 grid grid-cols-2 gap-2 border-y border-paper-border/90 py-2.5 font-mono text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-ink-subtle">
                    Prep Time
                  </span>
                  <span className="font-bold text-ink">
                    {recipe.prepMinutes ? `${recipe.prepMinutes} min` : '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-ink-subtle">
                    Cook Time
                  </span>
                  <span className="font-bold text-ink">
                    {recipe.cookMinutes ? `${recipe.cookMinutes} min` : '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-ink-subtle">
                    Total
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-ink">
                    <Clock className="h-3 w-3 text-terracotta" />
                    {totalMinutes ? `${totalMinutes} min` : '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-ink-subtle">
                    Yield
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-ink">
                    <Users className="h-3 w-3 text-herb" />
                    {Math.round(targetServings * 10) / 10} {recipe.servingsLabel || 'serv.'}
                  </span>
                </div>
              </div>

              {/* Collections & Tags */}
              {(recipeCollections.length > 0 || recipe.tags.length > 0) && (
                <div className="mt-3.5 flex flex-wrap gap-1.5 text-[11px]">
                  {recipeCollections.map((col) => (
                    <span
                      key={col.id}
                      className="rounded-full bg-card-manila px-3 py-0.5 font-semibold text-ink"
                    >
                      {col.name}
                    </span>
                  ))}
                  {recipe.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-paper-border bg-white px-2.5 py-0.5 font-mono text-ink-muted"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <p className="no-print mt-3 font-mono text-[11px] text-ink-subtle">
                Updated by {recipe.updatedByName || recipe.createdByName} ·{' '}
                {new Date(recipe.updatedAt).toLocaleDateString()}
              </p>
            </div>

            {(recipe.heroImageUrl || recipe.heroMediaId) && (
              <div className="md:col-span-4">
                <div className="card-photo-frame overflow-hidden">
                  <div className="aspect-[4/3] overflow-hidden rounded-[9px] bg-paper-warm">
                    <MediaImage
                      mediaId={recipe.heroMediaId || undefined}
                      imageUrl={recipe.heroImageUrl || undefined}
                      alt={recipe.title}
                      className="h-full w-full object-cover transition-transform duration-500 ease-m3 hover:scale-[1.03]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Pale-Blue Ruled Two-Column Recipe Card Body */}
        <div className="index-card-ruled print-two-col grid gap-8 px-5 py-6 sm:px-8 sm:py-7 md:grid-cols-12">
          {/* Ingredients Column */}
          <section className="md:col-span-5 md:border-r md:border-card-red/25 md:pr-6 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-terracotta">
                Ingredients
              </h2>
              {checkedIngredients.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedIngredients(new Set())}
                  className="no-print m3-btn rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold text-terracotta hover:bg-terracotta-soft"
                >
                  Clear checks
                </button>
              )}
            </div>

            {/* Material 3 Serving Scaler Pill Strip */}
            <div className="no-print mt-3 rounded-2xl bg-card-manila/90 p-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {[0.5, 1, 2].map((mult) => {
                    const presetServings = Math.max(0.5, Math.round(baseServings * mult * 10) / 10);
                    const active = Math.abs(scale - mult) < 0.01;
                    return (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => setTargetServings(presetServings)}
                        className={`m3-btn rounded-full px-2.5 py-1 font-mono text-xs font-bold ${
                          active
                            ? 'bg-terracotta text-white shadow-sm'
                            : 'bg-white text-ink-muted hover:text-ink'
                        }`}
                      >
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
                    className="m3-btn flex h-7 w-7 items-center justify-center rounded-full border border-paper-border bg-white text-ink-muted hover:border-ink hover:text-ink"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[4.25rem] text-center font-mono text-xs font-bold text-ink">
                    {Math.round(targetServings * 10) / 10} {recipe.servingsLabel || 'serv.'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTargetServings((s) => Math.min(200, Math.round((s + 1) * 10) / 10))
                    }
                    aria-label="Increase servings"
                    className="m3-btn flex h-7 w-7 items-center justify-center rounded-full border border-paper-border bg-white text-ink-muted hover:border-ink hover:text-ink"
                  >
                    <Plus className="h-3 w-3" />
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
                      className="pt-2 font-mono text-xs font-bold uppercase tracking-[0.12em] text-herb first:pt-0"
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
                      className={`group flex w-full items-start gap-2.5 rounded-xl px-2 py-0.5 text-left transition-colors duration-200 hover:bg-card-manila/60 ${
                        checked ? 'text-ink-subtle line-through' : 'text-ink'
                      }`}
                    >
                      <span
                        className={`no-print mt-2 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'animate-check-pop border-herb bg-herb text-white'
                            : 'border-ink-subtle/60 bg-white group-hover:border-ink'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <span className="leading-[30px]">
                        {formatted.quantity && (
                          <strong className="mr-1.5 font-mono text-[14px] font-bold text-ink">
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
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-terracotta">
                Directions
              </h2>
              {checkedSteps.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedSteps(new Set())}
                  className="no-print m3-btn rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold text-terracotta hover:bg-terracotta-soft"
                >
                  Reset steps
                </button>
              )}
            </div>

            <ol className="mt-4 space-y-4">
              {recipe.steps.map((step, idx) => {
                const checked = checkedSteps.has(idx);
                const segments = parseStepTimers(step);
                return (
                  <li
                    key={idx}
                    className={`print-avoid-break rounded-2xl border border-transparent px-2.5 py-2 transition-all duration-200 ease-m3 ${
                      checked
                        ? 'bg-card-manila/45 opacity-60'
                        : 'hover:border-paper-border/70 hover:bg-white/75'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleStep(idx)}
                        aria-label={`Mark step ${idx + 1} complete`}
                        className={`m3-btn mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                          checked
                            ? 'animate-check-pop bg-herb text-white shadow-sm'
                            : 'border border-card-red/50 bg-white text-terracotta hover:bg-terracotta hover:text-white'
                        }`}
                      >
                        {checked ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                      </button>

                      <p className="flex-1 text-[16px] leading-[32px] text-ink">
                        {segments.map((seg, sIdx) =>
                          seg.type === 'timer' && seg.seconds ? (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() =>
                                onStartTimer(seg.seconds!, seg.label || seg.text, recipe.title)
                              }
                              title={`Start ${seg.text} timer`}
                              className="m3-btn mx-0.5 inline-flex items-center gap-1 rounded-full bg-herb-soft px-2.5 py-0.5 font-mono text-xs font-bold text-herb hover:bg-herb hover:text-white"
                            >
                              <Timer className="no-print h-3 w-3" />
                              {seg.text}
                            </button>
                          ) : (
                            <span key={sIdx}>{seg.text}</span>
                          )
                        )}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>

      {/* Clipped 3x5 Family Cook Notes Section */}
      <section className="no-print mt-10">
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <h2 className="font-serif text-2xl font-medium text-ink">
              Kitchen Notes &amp; Tweaks{' '}
              <span className="font-mono text-xs font-normal text-ink-muted">
                ({notes.length})
              </span>
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Jot down substitutions, oven notes, or attach a photo from when you made it.
            </p>
          </div>
        </div>

        {/* Add Note 3x5 Card */}
        <form onSubmit={handleAddNote} className="index-card overflow-hidden">
          <div className="index-card-header px-4 py-2.5">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-herb">
              NEW COOK NOTE — {currentMember.displayName}
            </span>
          </div>
          <div className="index-card-ruled-compact px-4 py-3">
            <textarea
              rows={2}
              maxLength={2000}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="e.g., Baked 3 minutes longer and added extra thyme—everyone loved it."
              className="w-full resize-none bg-transparent text-sm leading-[28px] text-ink placeholder:text-ink-subtle focus:outline-none"
            />

            {notePhotoPreview && (
              <div className="animate-card-enter relative mt-2 inline-block">
                <div className="card-photo-frame">
                  <img
                    src={notePhotoPreview.dataUrl}
                    alt="Cook note preview"
                    className="h-24 w-32 rounded-[8px] object-cover"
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
              <p role="alert" className="mt-2 text-xs text-terracotta">
                {noteError}
              </p>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-paper-border pt-2.5">
              <label className="m3-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-ink-muted hover:bg-card-manila hover:text-ink">
                <Camera className="h-3.5 w-3.5" />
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
                disabled={savingNote || !noteText.trim()}
                className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-terracotta px-4 py-2 text-xs font-semibold text-white shadow-card hover:bg-terracotta-hover disabled:opacity-45"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                {savingNote ? 'Pinning…' : 'Pin Note Card'}
              </button>
            </div>
          </div>
        </form>

        {/* Existing Pinned Note Cards */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {notes.length === 0 ? (
            <p className="text-sm italic text-ink-subtle sm:col-span-2">
              No cook notes pinned yet—leave a tip after making this dish.
            </p>
          ) : (
            notes.map((note, idx) => (
              <div
                key={note.id}
                style={{ animationDelay: `${Math.min(idx * 45, 270)}ms` }}
                className="index-card animate-card-enter overflow-hidden"
              >
                <div className="index-card-header flex items-center justify-between px-4 py-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
                    <span className="font-bold text-ink">{note.authorName}</span>
                    <span className="text-ink-subtle">
                      · {new Date(note.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  {note.authorId === currentMember.uid && (
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(note.id)}
                      aria-label="Delete cook note"
                      className="m3-btn rounded-full p-1.5 text-ink-subtle hover:bg-terracotta-soft hover:text-terracotta"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="index-card-ruled-compact px-4 py-3">
                  <p className="whitespace-pre-wrap text-sm leading-[28px] text-ink">
                    {note.text}
                  </p>
                  {note.photoMediaId && (
                    <div className="card-photo-frame mt-3 inline-block max-w-xs">
                      <MediaImage
                        mediaId={note.photoMediaId}
                        alt={`Made by ${note.authorName}`}
                        className="max-h-48 w-full rounded-[8px] object-cover"
                      />
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Original Recipe Card Scans Viewer Modal */}
      {scansModalOpen && recipe.scanMediaIds.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Original recipe card scans"
          className="no-print animate-backdrop-enter fixed inset-0 z-50 flex flex-col bg-ink/90 p-4 backdrop-blur-sm sm:p-6"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-white">
            <div>
              <h3 className="font-serif text-xl font-medium">Original Recipe Card Scan</h3>
              <p className="font-mono text-xs text-white/70">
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

          <div className="flex flex-1 items-center justify-center overflow-auto rounded-2xl bg-black/40 p-4">
            <div
              style={{
                transform: `scale(${scanZoom}) rotate(${scanRotation}deg)`,
                transition: 'transform 200ms cubic-bezier(0.2, 0, 0, 1)',
              }}
              className="origin-center"
            >
              <MediaImage
                mediaId={recipe.scanMediaIds[activeScanIndex]}
                alt={`Original scan ${activeScanIndex + 1} for ${recipe.title}`}
                className="max-h-[75vh] max-w-full rounded-xl shadow-2xl"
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
                  className={`m3-btn rounded-full px-4 py-1.5 text-xs font-semibold ${
                    idx === activeScanIndex
                      ? 'bg-terracotta text-white shadow-sm'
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

      {/* Material 3 Bottom Navigation Bar (Phones Only; Tablets & Laptops use Top Action Bar) */}
      <nav
        aria-label="Mobile recipe controls"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="no-print animate-slide-up fixed inset-x-0 bottom-0 z-30 border-t border-paper-border bg-white/95 shadow-[0_-2px_12px_rgba(60,64,67,0.08)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2 py-2">
          <button
            type="button"
            onClick={onBack}
            className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
          >
            <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
              <ArrowLeft className="h-4 w-4 text-ink-muted" />
            </span>
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => setCookModeOpen(true)}
            className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-semibold text-terracotta"
          >
            <span className="flex h-8 w-14 items-center justify-center rounded-full bg-terracotta text-white shadow-sm transition-colors group-active:bg-terracotta-hover">
              <ChefHat className="h-4 w-4" />
            </span>
            <span>Cook</span>
          </button>

          {recipe.scanMediaIds.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setActiveScanIndex(0);
                setScanZoom(1);
                setScanRotation(0);
                setScansModalOpen(true);
              }}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
                <FileImage className="h-4 w-4 text-herb" />
              </span>
              <span>Scan</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => window.print()}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
                <Printer className="h-4 w-4 text-ink-muted" />
              </span>
              <span>Print</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onEdit(recipe)}
            className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
          >
            <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
              <Pencil className="h-4 w-4 text-ink-muted" />
            </span>
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Delete "${recipe.title}" from the family recipe box?`)) {
                onDelete(recipe);
              }
            }}
            className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-terracotta"
          >
            <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-terracotta-soft group-active:bg-terracotta-soft">
              <Trash2 className="h-4 w-4" />
            </span>
            <span>Delete</span>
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
          onClose={() => setCookModeOpen(false)}
        />
      )}
    </article>
  );
}
