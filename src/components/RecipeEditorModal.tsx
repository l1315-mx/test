'use client';

import { useMemo, useState } from 'react';
import {
  Camera,
  FileCode,
  FileImage,
  Globe,
  Loader2,
  PenLine,
  Plus,
  RotateCw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { compressImageFile, type CompressedImage } from '@/lib/image-compress';
import { extractIngredientKeys, parseIngredientsText } from '@/lib/ingredients';
import { enqueueOfflineMutation } from '@/lib/offline-store';
import type {
  FamilyMember,
  ImportedRecipeDraft,
  Recipe,
  RecipeCollection,
} from '@/lib/types';
import { MediaImage, primeMediaCache } from './MediaImage';

export type EditorStartMode = 'manual' | 'scan' | 'url' | 'html';

interface RecipeEditorModalProps {
  mode: EditorStartMode;
  existingRecipe?: Recipe | null;
  collections: RecipeCollection[];
  currentMember: FamilyMember;
  isOffline?: boolean;
  onClose: () => void;
  onSaved: (recipeId: string) => Promise<void> | void;
  onOfflineSaved: (recipe: Recipe) => void;
  onDelete?: (recipe: Recipe) => Promise<void> | void;
}

interface PendingScan {
  id?: string; // existing mediaId if already saved
  compressed?: CompressedImage; // new local compressed image
}

export function RecipeEditorModal({
  mode,
  existingRecipe,
  collections,
  currentMember,
  isOffline = false,
  onClose,
  onSaved,
  onOfflineSaved,
  onDelete,
}: RecipeEditorModalProps) {
  const [activeTab, setActiveTab] = useState<EditorStartMode>(
    existingRecipe ? 'manual' : mode
  );

  // URL & HTML import state
  const [importUrl, setImportUrl] = useState('');
  const [rawHtmlInput, setRawHtmlInput] = useState('');
  const [htmlSourceUrl, setHtmlSourceUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState('');

  // Form fields
  const [title, setTitle] = useState(existingRecipe?.title || '');
  const [summary, setSummary] = useState(existingRecipe?.summary || '');
  const [sourceName, setSourceName] = useState(existingRecipe?.sourceName || '');
  const [sourceUrl, setSourceUrl] = useState(existingRecipe?.sourceUrl || '');
  const [prepMinutes, setPrepMinutes] = useState(
    existingRecipe ? String(existingRecipe.prepMinutes) : '15'
  );
  const [cookMinutes, setCookMinutes] = useState(
    existingRecipe ? String(existingRecipe.cookMinutes) : '30'
  );
  const [servings, setServings] = useState(
    existingRecipe ? String(existingRecipe.servings) : '4'
  );
  const [servingsLabel, setServingsLabel] = useState(
    existingRecipe?.servingsLabel || 'servings'
  );
  const [ingredientsText, setIngredientsText] = useState(
    existingRecipe?.ingredientsText || ''
  );
  const [steps, setSteps] = useState<string[]>(
    existingRecipe && existingRecipe.steps.length > 0 ? existingRecipe.steps : ['']
  );
  const [tagsInput, setTagsInput] = useState(
    existingRecipe ? existingRecipe.tags.join(', ') : ''
  );
  const [selectedCollections, setSelectedCollections] = useState<string[]>(
    existingRecipe?.collections || []
  );

  // Hero photo state
  const [heroImageUrl, setHeroImageUrl] = useState(existingRecipe?.heroImageUrl || '');
  const [heroMediaId, setHeroMediaId] = useState(existingRecipe?.heroMediaId || '');
  const [pendingHero, setPendingHero] = useState<CompressedImage | null>(null);

  // Recipe card scan state
  const [scans, setScans] = useState<PendingScan[]>(
    (existingRecipe?.scanMediaIds || []).map((id) => ({ id }))
  );
  const [activeScanIdx, setActiveScanIdx] = useState(0);
  const [scanZoom, setScanZoom] = useState(1);
  const [scanRotation, setScanRotation] = useState(0);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsedPreview = useMemo(
    () => parseIngredientsText(ingredientsText),
    [ingredientsText]
  );
  const parsedIngredientCount = parsedPreview.filter((l) => !l.isHeader).length;

  const hasScanWorkspace = activeTab === 'scan' && scans.length > 0;

  const applyImportedDraft = (data: ImportedRecipeDraft, defaultMessage: string) => {
    if (data.title) setTitle(data.title);
    if (data.summary) setSummary(data.summary);
    if (data.sourceName) setSourceName(data.sourceName);
    if (data.sourceUrl) setSourceUrl(data.sourceUrl);
    if (data.prepMinutes) setPrepMinutes(String(data.prepMinutes));
    if (data.cookMinutes) setCookMinutes(String(data.cookMinutes));
    if (data.servings) setServings(String(data.servings));
    if (data.servingsLabel) setServingsLabel(data.servingsLabel);
    if (data.ingredientsText) setIngredientsText(data.ingredientsText);
    if (data.steps && data.steps.length > 0) setSteps(data.steps);
    if (data.tags && data.tags.length > 0) setTagsInput(data.tags.join(', '));
    if (data.heroImageUrl) {
      setHeroImageUrl(data.heroImageUrl);
      setPendingHero(null);
      setHeroMediaId('');
    }
    setImportNotice(data.warning || defaultMessage);
    setActiveTab('manual');
  };

  const handleHeroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, 'hero');
      setPendingHero(compressed);
      setHeroImageUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load photo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleScanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setError('');
    try {
      const remaining = Math.max(0, 10 - scans.length);
      const toProcess = files.slice(0, remaining);
      const newlyCompressed: PendingScan[] = [];
      for (const f of toProcess) {
        const compressed = await compressImageFile(f, 'scan');
        newlyCompressed.push({ compressed });
      }
      setScans((prev) => {
        const next = [...prev, ...newlyCompressed];
        if (prev.length === 0) setActiveScanIdx(0);
        return next;
      });
      setActiveTab('scan');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process scan image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setError('URL import requires an internet connection.');
      return;
    }
    setError('');
    setImportNotice('');
    setImporting(true);
    try {
      const res = await fetch('/api/recipes/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim() }),
      });
      const data = (await res.json()) as ImportedRecipeDraft & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not import that URL.');
        return;
      }
      applyImportedDraft(data, 'Imported from URL—review and tweak anything before saving.');
    } catch {
      setError('Network error while importing recipe URL.');
    } finally {
      setImporting(false);
    }
  };

  const runHtmlImport = async (htmlContent: string, fileName?: string, optSourceUrl?: string) => {
    if (!htmlContent.trim()) {
      setError('Please upload an HTML file or paste HTML markup.');
      return;
    }
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setError('HTML import requires an internet connection.');
      return;
    }
    setError('');
    setImportNotice('');
    setImporting(true);
    try {
      const res = await fetch('/api/recipes/import-html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          html: htmlContent,
          fileName,
          sourceUrl: optSourceUrl?.trim() || undefined,
        }),
      });
      const data = (await res.json()) as ImportedRecipeDraft & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not parse that HTML.');
        return;
      }
      applyImportedDraft(
        data,
        fileName
          ? `Imported from ${fileName}—review and tweak anything before saving.`
          : 'Imported from HTML—review and tweak anything before saving.'
      );
    } catch {
      setError('Network error while parsing HTML.');
    } finally {
      setImporting(false);
    }
  };

  const handleHtmlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      await runHtmlImport(text, file.name, htmlSourceUrl);
    } catch {
      setError('Could not read the selected HTML file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleHtmlPasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runHtmlImport(rawHtmlInput, undefined, htmlSourceUrl);
  };

  const handleStepChange = (index: number, value: string) => {
    setSteps((prev) => prev.map((s, i) => (i === index ? value : s)));
  };

  const handleAddStep = () => {
    setSteps((prev) => [...prev, '']);
  };

  const handleRemoveStep = (index: number) => {
    setSteps((prev) => (prev.length <= 1 ? [''] : prev.filter((_, i) => i !== index)));
  };

  const toggleCollection = (id: string) => {
    setSelectedCollections((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const uploadMedia = async (
    kind: 'hero' | 'scan',
    compressed: CompressedImage
  ): Promise<string> => {
    const res = await fetch('/api/media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        caption: compressed.caption,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not upload image.');
    primeMediaCache(data.id, compressed.dataUrl);
    return data.id;
  };

  const saveOfflineRecipe = async (
    cleanTitle: string,
    cleanIngredients: string,
    cleanSteps: string[],
    tags: string[]
  ) => {
    const now = new Date().toISOString();
    let localHeroMediaId = heroMediaId;
    let localHeroUrl = heroImageUrl.trim().slice(0, 1000);
    if (pendingHero) {
      localHeroMediaId = `offline-media-hero-${Date.now()}`;
      localHeroUrl = '';
      primeMediaCache(localHeroMediaId, pendingHero.dataUrl);
    }

    const existingScanIds: string[] = [];
    const newScanPayloads: Array<{ kind: 'scan' } & CompressedImage> = [];
    const localScanIds: string[] = [];
    scans.slice(0, 10).forEach((s, idx) => {
      if (s.id) {
        existingScanIds.push(s.id);
        localScanIds.push(s.id);
      } else if (s.compressed) {
        const tempId = `offline-media-scan-${Date.now()}-${idx}`;
        primeMediaCache(tempId, s.compressed.dataUrl);
        localScanIds.push(tempId);
        newScanPayloads.push({ kind: 'scan', ...s.compressed });
      }
    });

    const baseFields = {
      title: cleanTitle,
      summary: summary.trim().slice(0, 400),
      sourceName: sourceName.trim().slice(0, 100),
      sourceUrl: sourceUrl.trim().slice(0, 500),
      prepMinutes: Math.min(1440, Math.max(0, Number(prepMinutes) || 0)),
      cookMinutes: Math.min(2880, Math.max(0, Number(cookMinutes) || 0)),
      servings: Math.min(100, Math.max(1, Number(servings) || 4)),
      servingsLabel: (servingsLabel.trim() || 'servings').slice(0, 40),
      ingredientsText: cleanIngredients,
      steps: cleanSteps,
      tags,
      collections: selectedCollections.slice(0, 20),
      heroImageUrl: localHeroUrl,
      heroMediaId: pendingHero ? '' : heroMediaId,
      scanMediaIds: existingScanIds,
    };

    const recipeId = existingRecipe ? existingRecipe.id : `offline-recipe-${Date.now()}`;
    await enqueueOfflineMutation(
      existingRecipe
        ? {
            id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'update-recipe',
            recipeId: existingRecipe.id,
            payload: baseFields,
            pendingHero: pendingHero ? { kind: 'hero', ...pendingHero } : null,
            pendingScans: newScanPayloads,
            createdAt: now,
          }
        : {
            id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'create-recipe',
            tempRecipeId: recipeId,
            payload: baseFields,
            pendingHero: pendingHero ? { kind: 'hero', ...pendingHero } : null,
            pendingScans: newScanPayloads,
            createdAt: now,
          }
    );

    const optimisticRecipe: Recipe = {
      id: recipeId,
      ...baseFields,
      heroMediaId: localHeroMediaId,
      scanMediaIds: localScanIds,
      ingredientKeys: extractIngredientKeys(cleanIngredients),
      createdBy: existingRecipe?.createdBy || currentMember.uid,
      createdByName: existingRecipe?.createdByName || currentMember.displayName,
      updatedBy: currentMember.uid,
      updatedByName: currentMember.displayName,
      createdAt: existingRecipe?.createdAt || now,
      updatedAt: now,
    };
    onOfflineSaved(optimisticRecipe);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim().slice(0, 140);
    const cleanIngredients = ingredientsText.trim().slice(0, 12000);
    const cleanSteps = steps
      .map((s) => s.trim().slice(0, 2000))
      .filter(Boolean)
      .slice(0, 80);

    if (!cleanTitle) {
      setError('Please enter a recipe title.');
      return;
    }
    if (!cleanIngredients) {
      setError('Please enter at least one ingredient.');
      return;
    }
    if (cleanSteps.length === 0) {
      setError('Please enter at least one cooking step.');
      return;
    }

    const tags = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
          .filter((t) => t.length > 0 && t.length <= 40)
      )
    ).slice(0, 20);

    setSaving(true);
    try {
      if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await saveOfflineRecipe(cleanTitle, cleanIngredients, cleanSteps, tags);
        return;
      }

      let finalHeroMediaId = heroMediaId;
      let finalHeroImageUrl = heroImageUrl.trim().slice(0, 1000);
      if (pendingHero) {
        finalHeroMediaId = await uploadMedia('hero', pendingHero);
        finalHeroImageUrl = '';
      }

      const finalScanIds: string[] = [];
      for (const scan of scans.slice(0, 10)) {
        if (scan.id) {
          finalScanIds.push(scan.id);
        } else if (scan.compressed) {
          finalScanIds.push(await uploadMedia('scan', scan.compressed));
        }
      }

      const payload = {
        title: cleanTitle,
        summary: summary.trim().slice(0, 400),
        sourceName: sourceName.trim().slice(0, 100),
        sourceUrl: sourceUrl.trim().slice(0, 500),
        prepMinutes: Math.min(1440, Math.max(0, Number(prepMinutes) || 0)),
        cookMinutes: Math.min(2880, Math.max(0, Number(cookMinutes) || 0)),
        servings: Math.min(100, Math.max(1, Number(servings) || 4)),
        servingsLabel: (servingsLabel.trim() || 'servings').slice(0, 40),
        ingredientsText: cleanIngredients,
        steps: cleanSteps,
        tags,
        collections: selectedCollections.slice(0, 20),
        heroImageUrl: finalHeroImageUrl,
        heroMediaId: finalHeroMediaId,
        scanMediaIds: finalScanIds,
      };

      const url = existingRecipe
        ? `/api/recipes/${encodeURIComponent(existingRecipe.id)}`
        : '/api/recipes';
      const method = existingRecipe ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save recipe.');
      }

      await onSaved(data.id);
    } catch (err) {
      if (err instanceof TypeError) {
        await saveOfflineRecipe(cleanTitle, cleanIngredients, cleanSteps, tags);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not save recipe. Please check your entries and try again.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const activeScan = scans[activeScanIdx];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={existingRecipe ? `Edit ${existingRecipe.title}` : 'Add recipe'}
      className="no-print animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 backdrop-blur-sm sm:p-5"
    >
      <div
        className={`index-card animate-modal-enter flex max-h-[94vh] w-full flex-col overflow-hidden !rounded-[28px] shadow-2xl ${
          hasScanWorkspace ? 'max-w-7xl' : 'max-w-3xl'
        }`}
      >
        {/* Material 3 Dialog Header */}
        <header className="index-card-header flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <div>
              <span className="block text-xs font-medium text-m3-primary">
                {existingRecipe ? 'Edit recipe card' : 'New 3×5 recipe card'}
              </span>
              <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                {existingRecipe ? existingRecipe.title : 'Write a Family Recipe Card'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!existingRecipe && (
              <div className="inline-flex overflow-hidden rounded-full border border-m3-outline-variant bg-white text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setActiveTab('manual')}
                  className={`m3-btn inline-flex items-center gap-1 px-2.5 py-2 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'manual'
                      ? 'bg-m3-secondary-container font-semibold text-m3-on-secondary-container'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <PenLine className="h-3.5 w-3.5" />
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('scan')}
                  className={`m3-btn inline-flex items-center gap-1 border-l border-m3-outline-variant px-2.5 py-2 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'scan'
                      ? 'bg-m3-secondary-container font-semibold text-m3-on-secondary-container'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <FileImage className="h-3.5 w-3.5" />
                  Scan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('url')}
                  className={`m3-btn inline-flex items-center gap-1 border-l border-m3-outline-variant px-2.5 py-2 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'url'
                      ? 'bg-m3-secondary-container font-semibold text-m3-on-secondary-container'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  URL
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('html')}
                  className={`m3-btn inline-flex items-center gap-1 border-l border-m3-outline-variant px-2.5 py-2 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'html'
                      ? 'bg-m3-secondary-container font-semibold text-m3-on-secondary-container'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <FileCode className="h-3.5 w-3.5" />
                  HTML
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close recipe editor"
              className="m3-btn rounded-full p-2 text-ink-muted hover:bg-m3-surface-container-high hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* URL Import Panel */}
        {activeTab === 'url' && (
          <div className="index-card-ruled animate-view-enter overflow-y-auto p-6 sm:p-8">
            <h3 className="font-serif text-xl font-medium text-ink">
              Import from a recipe website
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Paste a recipe link. We&apos;ll extract the title, ingredients, steps, times, and
              photo so you can review and save it into your family recipe box.
            </p>

            <form onSubmit={handleUrlImport} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <input
                type="url"
                required
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://example.com/recipes/roasted-chicken"
                className="flex-1 rounded-xl border border-paper-border bg-white px-4 py-3 text-sm text-ink placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={importing}
                className="m3-btn inline-flex items-center justify-center gap-2 rounded-full bg-terracotta px-6 py-3 text-xs font-semibold tracking-wide text-white shadow-card hover:bg-terracotta-hover disabled:opacity-60"
              >
                {importing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Importing…
                  </>
                ) : (
                  <>
                    <Globe className="h-4 w-4" />
                    Fetch Recipe
                  </>
                )}
              </button>
            </form>

            <p className="mt-4 text-xs text-ink-muted">
              Site behind a paywall or blocking automatic fetch? Save the page in your browser and
              use the{' '}
              <button
                type="button"
                onClick={() => setActiveTab('html')}
                className="font-semibold text-terracotta underline"
              >
                HTML import tab
              </button>
              .
            </p>

            {error && (
              <p role="alert" className="mt-3 text-sm font-medium text-m3-error">
                {error}
              </p>
            )}
          </div>
        )}

        {/* HTML File & Raw Markup Import Panel */}
        {activeTab === 'html' && (
          <div className="index-card-ruled animate-view-enter overflow-y-auto p-6 sm:p-8">
            <h3 className="font-serif text-xl font-medium text-ink">
              Import from an HTML file or raw HTML
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Upload a saved webpage (<code className="font-mono text-xs">.html</code> /{' '}
              <code className="font-mono text-xs">.htm</code>), cookbook export, or paste HTML
              markup below. Extracts JSON-LD, Microdata, or standard ingredient and step lists.
            </p>

            {/* Upload .html/.htm file */}
            <div className="mt-5 rounded-2xl border-2 border-dashed border-paper-border bg-card-ivory/95 p-5 text-center">
              <FileCode className="mx-auto h-8 w-8 text-herb" />
              <p className="mt-2 text-sm font-medium text-ink">
                Choose a saved recipe webpage or HTML export
              </p>
              <label className="m3-btn mt-3 inline-flex cursor-pointer items-center gap-2 rounded-full bg-herb px-5 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-herb-hover">
                {importing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Parsing HTML…
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload .html / .htm File
                  </>
                )}
                <input
                  type="file"
                  accept=".html,.htm,text/html"
                  disabled={importing}
                  onChange={handleHtmlFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* Or Paste Raw HTML */}
            <form onSubmit={handleHtmlPasteSubmit} className="mt-6 space-y-3">
              <div>
                <label className="block font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">
                  Or Paste Raw HTML Markup
                </label>
                <textarea
                  rows={6}
                  value={rawHtmlInput}
                  onChange={(e) => setRawHtmlInput(e.target.value)}
                  placeholder="Paste full page source (<html>...) or a recipe HTML snippet (<h1>...</h1><ul>...</ul><ol>...</ol>)"
                  className="mt-1.5 w-full rounded-xl border border-paper-border bg-white px-3.5 py-2.5 font-mono text-xs leading-relaxed text-ink placeholder:text-ink-subtle"
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                    Original Source URL (optional)
                  </label>
                  <input
                    type="url"
                    value={htmlSourceUrl}
                    onChange={(e) => setHtmlSourceUrl(e.target.value)}
                    placeholder="https://... (auto-detected from HTML if present)"
                    className="mt-1 w-full rounded-xl border border-paper-border bg-white px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                  />
                </div>

                <button
                  type="submit"
                  disabled={importing || !rawHtmlInput.trim()}
                  className="m3-btn inline-flex items-center justify-center gap-2 rounded-full bg-terracotta px-6 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-terracotta-hover disabled:opacity-50"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Parsing…
                    </>
                  ) : (
                    <>
                      <FileCode className="h-4 w-4" />
                      Parse HTML into Card
                    </>
                  )}
                </button>
              </div>
            </form>

            {error && (
              <p role="alert" className="mt-4 text-sm font-medium text-m3-error">
                {error}
              </p>
            )}
          </div>
        )}

        {/* Scan Upload Empty State */}
        {activeTab === 'scan' && scans.length === 0 && (
          <div className="animate-view-enter overflow-y-auto p-6 sm:p-10">
            <div className="mx-auto max-w-lg rounded-2xl border-2 border-dashed border-paper-border bg-paper-card p-8 text-center">
              <FileImage className="mx-auto h-10 w-10 text-herb" />
              <h3 className="mt-3 font-serif text-xl font-medium text-ink">
                Transcribe a handwritten card or cookbook page
              </h3>
              <p className="mt-2 text-sm text-ink-muted">
                Upload one or more photos of your recipe card. We&apos;ll display the scan
                side-by-side with the recipe form so you can transcribe it cleanly while keeping the
                original scan attached forever.
              </p>
              <label className="m3-btn mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full bg-terracotta px-6 py-3 text-sm font-semibold text-white shadow-card hover:bg-terracotta-hover">
                <Upload className="h-4 w-4" />
                Choose Card Photo(s)
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleScanUpload}
                  className="hidden"
                />
              </label>
              {error && (
                <p role="alert" className="mt-4 text-sm font-medium text-m3-error">
                  {error}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Main Recipe Form (Standalone OR Side-by-Side with Scan) */}
        {(activeTab === 'manual' || hasScanWorkspace) && (
          <div
            className={`grid min-h-0 flex-1 overflow-hidden ${
              hasScanWorkspace ? 'lg:grid-cols-12' : ''
            }`}
          >
            {/* Left Side-by-Side Scan Panel */}
            {hasScanWorkspace && activeScan && (
              <div className="flex flex-col border-b border-paper-border bg-[#14171D] text-white lg:col-span-5 lg:border-b-0 lg:border-r">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs">
                  <span className="font-medium text-slate-200">
                    Original Scan ({activeScanIdx + 1}/{scans.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setScanZoom((z) => Math.max(0.6, z - 0.25))}
                      aria-label="Zoom out scan"
                      className="rounded p-1.5 hover:bg-white/15"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setScanZoom((z) => Math.min(2.8, z + 0.25))}
                      aria-label="Zoom in scan"
                      className="rounded p-1.5 hover:bg-white/15"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setScanRotation((r) => (r + 90) % 360)}
                      aria-label="Rotate scan"
                      className="rounded p-1.5 hover:bg-white/15"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <label
                      title="Add another scan page"
                      className="cursor-pointer rounded p-1.5 hover:bg-white/15"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleScanUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex max-h-64 flex-1 items-center justify-center overflow-auto p-3 lg:max-h-none">
                  <div
                    style={{
                      transform: `scale(${scanZoom}) rotate(${scanRotation}deg)`,
                      transition: 'transform 150ms ease',
                    }}
                    className="origin-center"
                  >
                    {activeScan.compressed ? (
                      <img
                        src={activeScan.compressed.dataUrl}
                        alt="Uploaded recipe card scan"
                        className="max-h-[60vh] max-w-full rounded shadow-lg"
                      />
                    ) : (
                      <MediaImage
                        mediaId={activeScan.id}
                        alt="Saved recipe card scan"
                        className="max-h-[60vh] max-w-full rounded shadow-lg"
                      />
                    )}
                  </div>
                </div>

                {scans.length > 1 && (
                  <div className="flex items-center justify-center gap-1.5 border-t border-white/10 px-3 py-2">
                    {scans.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setActiveScanIdx(idx);
                          setScanZoom(1);
                          setScanRotation(0);
                        }}
                        className={`rounded px-2.5 py-1 text-xs ${
                          idx === activeScanIdx
                            ? 'bg-terracotta text-white'
                            : 'bg-white/10 text-white/75 hover:bg-white/20'
                        }`}
                      >
                        Page {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Right (or Full) Editable Recipe Form */}
            <form
              onSubmit={handleSave}
              className={`flex min-h-0 flex-col overflow-hidden ${
                hasScanWorkspace ? 'lg:col-span-7' : ''
              }`}
            >
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                {importNotice && (
                  <div className="rounded-xl border border-herb/30 bg-herb-soft px-4 py-3 text-sm text-herb">
                    {importNotice}
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-m3-error/25 bg-m3-error-container px-4 py-3 text-sm font-medium text-m3-on-error-container"
                  >
                    {error}
                  </div>
                )}

                {/* Title & Source */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Recipe Title *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Grandma's Cast-Iron Chicken Pot Pie"
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3.5 py-2.5 text-base font-medium text-ink placeholder:text-ink-subtle"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      From / Source
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={sourceName}
                      onChange={(e) => setSourceName(e.target.value)}
                      placeholder="e.g., Mom, Uncle Joe, NYT Cooking"
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Source Link (optional)
                    </label>
                    <input
                      type="url"
                      maxLength={500}
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                    />
                  </div>
                </div>

                {/* Summary */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    Short Summary (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="One quick line on what makes this dish great."
                    className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                  />
                </div>

                {/* Timing & Yield */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Prep (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={prepMinutes}
                      onChange={(e) => setPrepMinutes(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3 py-2 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Cook (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={2880}
                      value={cookMinutes}
                      onChange={(e) => setCookMinutes(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3 py-2 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Yield #
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={servings}
                      onChange={(e) => setServings(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3 py-2 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Yield Label
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={servingsLabel}
                      onChange={(e) => setServingsLabel(e.target.value)}
                      placeholder="servings, cookies"
                      className="mt-1.5 w-full rounded-lg border border-paper-border bg-paper-card px-3 py-2 text-sm text-ink"
                    />
                  </div>
                </div>

                {/* Dish Photo + Attached Scans Strip */}
                <div className="grid gap-4 rounded-xl border border-paper-border bg-paper-card p-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Dish Photo
                    </span>
                    <div className="mt-2 flex items-center gap-3">
                      {pendingHero ? (
                        <img
                          src={pendingHero.dataUrl}
                          alt="Hero preview"
                          className="h-14 w-20 rounded-lg border border-paper-border object-cover"
                        />
                      ) : heroMediaId || heroImageUrl ? (
                        <MediaImage
                          mediaId={heroMediaId || undefined}
                          imageUrl={heroImageUrl || undefined}
                          alt="Current dish photo"
                          className="h-14 w-20 rounded-lg border border-paper-border object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-20 items-center justify-center rounded-lg border border-dashed border-paper-border bg-paper text-ink-subtle">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}
                      <div className="flex flex-col gap-1">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-paper-border bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-ink">
                          <Upload className="h-3.5 w-3.5" />
                          Upload Photo
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleHeroUpload}
                            className="hidden"
                          />
                        </label>
                        {(pendingHero || heroMediaId || heroImageUrl) && (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingHero(null);
                              setHeroMediaId('');
                              setHeroImageUrl('');
                            }}
                            className="text-left text-xs font-medium text-m3-error hover:underline"
                          >
                            Remove photo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Recipe Card Scans ({scans.length})
                    </span>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <label className="m3-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-m3-outline-variant bg-white px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-m3-surface-container-high">
                        <FileImage className="h-3.5 w-3.5 text-herb" />
                        Attach Scan
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleScanUpload}
                          className="hidden"
                        />
                      </label>
                      {scans.length > 0 && activeTab !== 'scan' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('scan')}
                          className="text-xs font-medium text-m3-primary hover:underline"
                        >
                          Open side-by-side
                        </button>
                      )}
                      {scans.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setScans([])}
                          className="text-xs font-medium text-m3-error hover:underline"
                        >
                          Clear scans
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Ingredients Fast Text-Per-Line */}
                <div>
                  <div className="flex items-baseline justify-between">
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Ingredients (one per line) *
                    </label>
                    <span className="text-xs text-herb">
                      {parsedIngredientCount} parsed · use{' '}
                      <code className="rounded bg-paper-warm px-1">## Heading</code> for sections
                    </span>
                  </div>
                  <textarea
                    required
                    rows={7}
                    maxLength={12000}
                    value={ingredientsText}
                    onChange={(e) => setIngredientsText(e.target.value)}
                    placeholder={`## For the filling\n1 1/2 cups all-purpose flour, sifted\n2 tbsp unsalted butter, melted\n3 cloves garlic, minced`}
                    className="m3-input mt-1.5 w-full px-3.5 py-2.5 font-mono text-sm leading-relaxed text-ink placeholder:text-ink-subtle"
                  />
                </div>

                {/* Preparation Steps */}
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Preparation Steps *
                    </label>
                    <span className="text-xs text-ink-subtle">
                      Durations like &ldquo;20 minutes&rdquo; become clickable timers
                    </span>
                  </div>
                  <div className="mt-2 space-y-2.5">
                    {steps.map((step, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <span className="mt-2.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-m3-primary-container text-xs font-semibold text-m3-on-primary-container">
                          {idx + 1}
                        </span>
                        <textarea
                          rows={2}
                          maxLength={2000}
                          value={step}
                          onChange={(e) => handleStepChange(idx, e.target.value)}
                          placeholder={`Describe step ${idx + 1}…`}
                          className="m3-input flex-1 px-3 py-2 text-sm text-ink placeholder:text-ink-subtle"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveStep(idx)}
                          aria-label={`Remove step ${idx + 1}`}
                          className="m3-btn mt-2 rounded-full p-2 text-ink-subtle hover:bg-m3-error-container hover:text-m3-error"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddStep}
                    className="m3-btn mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-paper-border bg-white px-4 py-1.5 text-xs font-semibold text-ink hover:bg-card-manila"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Step
                  </button>
                </div>

                {/* Collections & Tags */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      Tags (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="dinner, chicken, quick, holiday"
                      className="mt-1.5 w-full rounded-xl border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                    />
                  </div>

                  {collections.length > 0 && (
                    <div>
                      <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                        Collections
                      </span>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {collections.map((col) => {
                          const active = selectedCollections.includes(col.id);
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => toggleCollection(col.id)}
                              className={`m3-btn rounded-full px-3.5 py-1 text-xs font-semibold ${
                                active
                                  ? 'bg-herb text-white shadow-sm'
                                  : 'border border-paper-border bg-paper-card text-ink-muted hover:bg-card-manila hover:text-ink'
                              }`}
                            >
                              {col.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Form Footer */}
              <footer className="flex items-center justify-between gap-2.5 border-t border-paper-border bg-paper-card px-5 py-4 sm:px-6">
                <div>
                  {existingRecipe && onDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete "${existingRecipe.title}" from the family recipe box?`
                          )
                        ) {
                          onDelete(existingRecipe);
                        }
                      }}
                      className="m3-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-m3-error hover:bg-m3-error-container"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="m3-btn rounded-full border border-m3-outline-variant bg-white px-4 py-2.5 text-sm font-semibold text-ink-muted hover:bg-m3-surface-container-high hover:text-ink sm:px-5"
                  >
                    Cancel
                  </button>
                  <button
                    id="save-recipe-submit"
                    type="submit"
                    disabled={saving}
                    className="m3-btn inline-flex items-center gap-2 rounded-full bg-m3-primary px-5 py-2.5 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-card-hover disabled:opacity-60 sm:px-6"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {saving
                      ? 'Saving…'
                      : existingRecipe
                        ? 'Save Changes'
                        : 'Save to Cookbook'}
                  </button>
                </div>
              </footer>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
