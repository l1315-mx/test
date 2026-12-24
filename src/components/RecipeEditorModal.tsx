'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cpu,
  FileCode,
  FileImage,
  FolderOpen,
  Globe,
  Loader2,
  Mic,
  MicOff,
  PenLine,
  Plus,
  RotateCw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import {
  collectDroppedRecipeFiles,
  scanSelectedRecipeFiles,
  type FolderScanResult,
} from '@/lib/html-folder-import';
import { compressImageFile, type CompressedImage } from '@/lib/image-compress';
import { extractIngredientKeys, parseIngredientsText } from '@/lib/ingredients';
import {
  parseFreeformRecipeCardText,
  readRecipeCardsWithMl,
  type MlCardReadProgress,
} from '@/lib/ml-card-reader';
import { enqueueOfflineMutation, getOfflineMedia } from '@/lib/offline-store';
import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from '@/lib/smart-tagging';
import {
  detectSocialPlatform,
  parseRecipeFromSocialText,
} from '@/lib/social-recipe-parser';
import type {
  FamilyMember,
  ImportedRecipeDraft,
  Recipe,
  RecipeCollection,
} from '@/lib/types';
import { MediaImage, primeMediaCache } from './MediaImage';

export type EditorStartMode = 'manual' | 'ai' | 'scan' | 'url' | 'html' | 'social';

interface BatchImportItemResult {
  fileName: string;
  status: 'imported' | 'skipped' | 'error';
  id?: string;
  title?: string;
  collectionName?: string;
  reason?: string;
}

interface RecipeEditorModalProps {
  mode: EditorStartMode;
  existingRecipe?: Recipe | null;
  initialSocialUrl?: string;
  initialSocialText?: string;
  collections: RecipeCollection[];
  currentMember: FamilyMember;
  isOffline?: boolean;
  aiConfigured?: boolean;
  onOpenSettings?: () => void;
  onClose: () => void;
  onSaved: (recipeId: string) => Promise<void> | void;
  onOfflineSaved: (recipe: Recipe) => void;
  onBatchImported?: () => Promise<void> | void;
  onDelete?: (recipe: Recipe) => Promise<void> | void;
}

interface PendingScan {
  id?: string; // existing mediaId if already saved
  compressed?: CompressedImage; // new local compressed image
}

export function RecipeEditorModal({
  mode,
  existingRecipe,
  initialSocialUrl = '',
  initialSocialText = '',
  collections,
  currentMember,
  isOffline = false,
  aiConfigured = false,
  onOpenSettings,
  onClose,
  onSaved,
  onOfflineSaved,
  onBatchImported,
  onDelete,
}: RecipeEditorModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalBehavior(dialogRef, onClose);

  const [activeTab, setActiveTab] = useState<EditorStartMode>(
    existingRecipe ? 'manual' : mode
  );

  // URL, Social & HTML import state
  const [importUrl, setImportUrl] = useState('');
  const [socialUrl, setSocialUrl] = useState(initialSocialUrl);
  const [socialCaptionText, setSocialCaptionText] = useState(initialSocialText);
  const [rawHtmlInput, setRawHtmlInput] = useState('');
  const [htmlSourceUrl, setHtmlSourceUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState('');

  // AI (Gemini) & On-Device ML recipe card input state
  const [aiRawNotes, setAiRawNotes] = useState('');
  const [aiSourceNote, setAiSourceNote] = useState('');
  const [extractingEngine, setExtractingEngine] = useState<'gemini' | 'ml' | null>(null);
  const [mlProgress, setMlProgress] = useState<MlCardReadProgress | null>(null);
  const [ocrRawPreview, setOcrRawPreview] = useState('');
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      setVoiceSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    }
    return () => {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  // HTML folder / multi-file batch import state
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOverHtml, setDragOverHtml] = useState(false);
  const [scanningFolder, setScanningFolder] = useState(false);
  const [folderScan, setFolderScan] = useState<FolderScanResult | null>(null);
  const [createSubfolderCols, setCreateSubfolderCols] = useState(true);
  const [useRootFolderCol, setUseRootFolderCol] = useState(false);
  const [batchCollectionIds, setBatchCollectionIds] = useState<string[]>([]);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    currentLabel: string;
  } | null>(null);
  const [batchSummary, setBatchSummary] = useState<{
    importedCount: number;
    skippedCount: number;
    createdCollections: string[];
    results: BatchImportItemResult[];
  } | null>(null);

  const setFolderInputNode = (node: HTMLInputElement | null) => {
    folderInputRef.current = node;
    if (node) {
      node.setAttribute('webkitdirectory', '');
      node.setAttribute('directory', '');
    }
  };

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

  const currentTagsList = useMemo(
    () =>
      tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
        .filter(Boolean),
    [tagsInput]
  );

  const deferredTitle = useDeferredValue(title);
  const deferredSummary = useDeferredValue(summary);
  const deferredIngredientsText = useDeferredValue(ingredientsText);
  const deferredSteps = useDeferredValue(steps);
  const deferredTagsList = useDeferredValue(currentTagsList);
  const deferredPrepMinutes = useDeferredValue(prepMinutes);
  const deferredCookMinutes = useDeferredValue(cookMinutes);

  const smartAnalysis = useMemo(
    () =>
      analyzeRecipeForTagsAndGroup({
        title: deferredTitle,
        summary: deferredSummary,
        ingredientsText: deferredIngredientsText,
        steps: deferredSteps,
        tags: deferredTagsList,
        prepMinutes: Number(deferredPrepMinutes) || 0,
        cookMinutes: Number(deferredCookMinutes) || 0,
      }),
    [
      deferredTitle,
      deferredSummary,
      deferredIngredientsText,
      deferredSteps,
      deferredTagsList,
      deferredPrepMinutes,
      deferredCookMinutes,
    ]
  );

  const missingSuggestedTags = useMemo(
    () => smartAnalysis.suggestedTags.filter((t) => !currentTagsList.includes(t)),
    [smartAnalysis.suggestedTags, currentTagsList]
  );

  const addSingleSmartTag = (tag: string) => {
    const merged = mergeSmartTags(currentTagsList, [tag], 20);
    setTagsInput(merged.join(', '));
  };

  const applyAllSmartTags = () => {
    const merged = mergeSmartTags(currentTagsList, smartAnalysis.suggestedTags, 20);
    setTagsInput(merged.join(', '));
  };

  const hasScanWorkspace = activeTab === 'scan' && scans.length > 0;

  const applyImportedDraft = (
    data: ImportedRecipeDraft,
    defaultMessage: string,
    options?: { keepScanWorkspace?: boolean }
  ) => {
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
    setActiveTab(options?.keepScanWorkspace ? 'scan' : 'manual');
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

  const handleScanUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    stayOnAiTab = false
  ) => {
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
      if (!stayOnAiTab) {
        setActiveTab('scan');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process scan image.');
    } finally {
      e.target.value = '';
    }
  };

  const resolveScanImagesForExtraction = async (): Promise<
    Array<{ dataUrl: string; mimeType: string; rotationDeg: number }>
  > => {
    const resolved: Array<{ dataUrl: string; mimeType: string; rotationDeg: number }> = [];
    for (let i = 0; i < Math.min(scans.length, 6); i++) {
      const scan = scans[i];
      const rotationDeg = i === activeScanIdx ? scanRotation : 0;
      if (scan.compressed?.dataUrl) {
        resolved.push({
          dataUrl: scan.compressed.dataUrl,
          mimeType: scan.compressed.mimeType || 'image/jpeg',
          rotationDeg,
        });
      } else if (scan.id) {
        let dataUrl = (await getOfflineMedia(scan.id)) || '';
        if (!dataUrl && !isOffline) {
          const res = await fetch(`/api/media/${encodeURIComponent(scan.id)}`);
          if (res.ok) {
            const payload = (await res.json()) as { dataUrl?: string };
            dataUrl = payload.dataUrl || '';
          }
        }
        if (dataUrl) {
          const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/i);
          resolved.push({
            dataUrl,
            mimeType: mimeMatch?.[1] || 'image/jpeg',
            rotationDeg,
          });
        }
      }
    }
    return resolved;
  };

  const runGeminiExtraction = async (options?: {
    includeNotes?: boolean;
    keepScanWorkspace?: boolean;
  }) => {
    const includeNotes = options?.includeNotes ?? false;
    const rawText = includeNotes ? aiRawNotes.trim() : '';

    if (scans.length === 0 && !rawText) {
      setError('Upload a recipe card photo or type/dictate recipe notes first.');
      return;
    }
    if (isOffline) {
      setError('You are offline. Use On-Device ML instead—it works completely offline!');
      return;
    }

    setError('');
    setOcrRawPreview('');
    setExtractingEngine('gemini');
    setMlProgress({ percent: 25, status: 'Sending recipe card to Google Gemini…' });

    try {
      const images = scans.length > 0 ? await resolveScanImagesForExtraction() : [];
      if (images.length === 0 && !rawText) {
        setError('Could not load the recipe card photo for Gemini.');
        return;
      }

      setMlProgress({ percent: 60, status: 'Gemini is reading your recipe card…' });

      const res = await fetch('/api/recipes/ai-extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: images.map((img) => ({ dataUrl: img.dataUrl, mimeType: img.mimeType })),
          rawText,
          sourceNote: aiSourceNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        draft?: ImportedRecipeDraft;
        model?: string;
        error?: string;
      };

      if (!res.ok || !data.draft) {
        setError(data.error || 'Gemini could not read this recipe card.');
        return;
      }

      const keepScan = Boolean(options?.keepScanWorkspace ?? scans.length > 0);
      applyImportedDraft(
        data.draft,
        `Transcribed with Google Gemini${data.model ? ` (${data.model})` : ''}. Review every line before saving.`,
        { keepScanWorkspace: keepScan }
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Network error while contacting Google Gemini.'
      );
    } finally {
      setExtractingEngine(null);
      setMlProgress(null);
    }
  };

  const runOnDeviceMlExtraction = async (options?: {
    includeNotes?: boolean;
    keepScanWorkspace?: boolean;
  }) => {
    const includeNotes = options?.includeNotes ?? false;
    const rawText = includeNotes ? aiRawNotes.trim() : '';

    if (scans.length === 0 && !rawText) {
      setError('Upload a recipe card photo or type/dictate recipe notes first.');
      return;
    }

    setError('');
    setExtractingEngine('ml');
    setMlProgress({ percent: 5, status: 'Preparing on-device ML reader…' });

    try {
      let combinedDraft: ImportedRecipeDraft;
      let rawOcr = '';
      let confidenceNote = '';

      if (scans.length > 0) {
        const images = await resolveScanImagesForExtraction();
        if (images.length === 0) {
          setError('Could not load the recipe card photo for on-device ML.');
          return;
        }
        const result = await readRecipeCardsWithMl(images, (prog) => setMlProgress(prog));
        rawOcr = result.rawText;
        setOcrRawPreview(result.rawText);

        if (rawText) {
          combinedDraft = parseFreeformRecipeCardText(`${result.rawText}\n\n${rawText}`, {
            sourceNote: aiSourceNote.trim() || 'Scanned Recipe Card',
          });
        } else {
          combinedDraft = result.draft;
          if (aiSourceNote.trim()) {
            combinedDraft.sourceName = aiSourceNote.trim();
          }
        }
        confidenceNote = ` (${result.confidence}% text confidence)`;
      } else {
        setMlProgress({ percent: 65, status: 'Structuring recipe card on device…' });
        combinedDraft = parseFreeformRecipeCardText(rawText, {
          sourceNote: aiSourceNote.trim(),
        });
      }

      const keepScan = Boolean(options?.keepScanWorkspace ?? scans.length > 0);
      applyImportedDraft(
        combinedDraft,
        rawOcr
          ? `Read with On-Device ML${confidenceNote}. Check measurements against the scan before saving.`
          : 'Structured with On-Device ML. Review and edit any line before saving.',
        { keepScanWorkspace: keepScan }
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'On-device ML could not read this recipe card.'
      );
    } finally {
      setExtractingEngine(null);
      setMlProgress(null);
    }
  };

  const toggleVoiceDictation = () => {
    if (isListeningVoice) {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListeningVoice(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice dictation is not supported in this browser.');
      return;
    }

    setError('');
    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      let appended = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal && res[0]?.transcript) {
          appended += `${res[0].transcript.trim()}\n`;
        }
      }
      if (appended) {
        setAiRawNotes((prev) => (prev ? `${prev.trimEnd()}\n${appended}` : appended));
      }
    };
    recognition.onerror = () => {
      setIsListeningVoice(false);
    };
    recognition.onend = () => {
      setIsListeningVoice(false);
    };

    speechRecRef.current = recognition;
    setIsListeningVoice(true);
    recognition.start();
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

  const detectedSocialPlatform = useMemo(
    () => (socialUrl.trim() ? detectSocialPlatform(socialUrl.trim()) : null),
    [socialUrl]
  );

  const handleSocialImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = socialUrl.trim();
    const cleanCaption = socialCaptionText.trim();
    if (!cleanUrl && !cleanCaption) {
      setError('Paste a social media or video link, a post caption/transcript, or both.');
      return;
    }

    setError('');
    setImportNotice('');

    // If only caption text was pasted (or offline with caption text), parse immediately in the browser
    if (!cleanUrl || isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      if (!cleanCaption) {
        setError('Importing a social media URL requires an internet connection—or paste the post caption below to extract offline.');
        return;
      }
      const localDraft = parseRecipeFromSocialText({
        text: cleanCaption,
        sourceUrl: cleanUrl || undefined,
      });
      applyImportedDraft(
        localDraft,
        'Extracted from pasted caption—review and tweak anything before saving.'
      );
      return;
    }

    setImporting(true);
    try {
      const res = await fetch('/api/recipes/import-social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: cleanUrl || undefined,
          captionText: cleanCaption || undefined,
        }),
      });
      const data = (await res.json()) as ImportedRecipeDraft & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not import from that social post or video.');
        return;
      }
      applyImportedDraft(
        data,
        'Imported from social post/video—review and tweak anything before saving.'
      );
    } catch {
      setError('Network error while importing social post or video.');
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

  const processSelectedHtmlEntries = async (
    entries: Array<{ file: File; relativePath?: string }>,
    fromFolderPicker: boolean
  ) => {
    setError('');
    setBatchSummary(null);
    if (entries.length === 0) return;

    // Single file picked via regular file picker -> open in manual editor for review
    if (!fromFolderPicker && entries.length === 1) {
      const file = entries[0].file;
      try {
        const text = await file.text();
        await runHtmlImport(text, file.name, htmlSourceUrl);
      } catch {
        setError('Could not read the selected HTML file.');
      }
      return;
    }

    setScanningFolder(true);
    try {
      const scanned = await scanSelectedRecipeFiles(entries);
      if (scanned.htmlFiles.length === 0) {
        setFolderScan(null);
        setError('No .html or .htm recipe files were found in that selection.');
        return;
      }

      // Single HTML file dropped without folder hierarchy -> open in manual editor for quick review
      if (!fromFolderPicker && scanned.htmlFiles.length === 1 && !scanned.rootFolderName) {
        const text = await scanned.htmlFiles[0].file.text();
        await runHtmlImport(text, scanned.htmlFiles[0].fileName, htmlSourceUrl);
        return;
      }

      setFolderScan(scanned);
      setCreateSubfolderCols(scanned.subfolders.length > 0);
      setUseRootFolderCol(scanned.subfolders.length === 0 && Boolean(scanned.rootFolderName));
    } catch {
      setError('Could not read the selected folder.');
    } finally {
      setScanningFolder(false);
    }
  };

  const handleHtmlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    await processSelectedHtmlEntries(
      files.map((file) => ({ file })),
      false
    );
  };

  const handleHtmlFolderUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    await processSelectedHtmlEntries(
      files.map((file) => ({ file })),
      true
    );
  };

  const handleHtmlDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverHtml(false);
    if (importing || scanningFolder) return;
    setError('');
    setScanningFolder(true);
    try {
      const dropped = await collectDroppedRecipeFiles(e.dataTransfer);
      setScanningFolder(false);
      await processSelectedHtmlEntries(dropped, dropped.length > 1);
    } catch {
      setScanningFolder(false);
      setError('Could not read the dropped folder or files.');
    }
  };

  const handleRemoveQueuedFile = (id: string) => {
    setFolderScan((prev) => {
      if (!prev) return null;
      const nextFiles = prev.htmlFiles.filter((f) => f.id !== id);
      if (nextFiles.length === 0) return null;
      const nextSubfolders = Array.from(
        new Set(nextFiles.map((f) => f.subfolderName).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b));
      const nextImageCount = nextFiles.filter((f) => Boolean(f.matchedImageFile)).length;
      return {
        ...prev,
        htmlFiles: nextFiles,
        subfolders: nextSubfolders,
        matchedImageCount: nextImageCount,
      };
    });
  };

  const toggleBatchCollection = (id: string) => {
    setBatchCollectionIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleRunBatchHtmlImport = async () => {
    if (!folderScan || folderScan.htmlFiles.length === 0) return;
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setError('HTML folder import requires an internet connection.');
      return;
    }

    setError('');
    setImporting(true);
    setBatchSummary(null);

    const files = folderScan.htmlFiles;
    const total = files.length;
    const CHUNK_SIZE = 5;
    let done = 0;
    let totalImported = 0;
    let totalSkipped = 0;
    const allResults: BatchImportItemResult[] = [];
    const createdColNames = new Set<string>();

    try {
      for (let start = 0; start < total; start += CHUNK_SIZE) {
        const chunk = files.slice(start, start + CHUNK_SIZE);
        const batchPayloadItems: Array<{
          html: string;
          fileName: string;
          subfolderName: string;
          heroMediaId: string;
        }> = [];

        for (const item of chunk) {
          setBatchProgress({
            done,
            total,
            currentLabel: `Reading ${item.fileName}…`,
          });

          let htmlText = '';
          try {
            htmlText = await item.file.text();
          } catch {
            allResults.push({
              fileName: item.fileName,
              status: 'error',
              reason: 'Could not read file from disk.',
            });
            totalSkipped += 1;
            done += 1;
            continue;
          }

          let uploadedHeroId = '';
          if (item.matchedImageFile) {
            try {
              setBatchProgress({
                done,
                total,
                currentLabel: `Uploading photo for ${item.fileName}…`,
              });
              const compressed = await compressImageFile(item.matchedImageFile, 'hero');
              uploadedHeroId = await uploadMedia('hero', compressed);
            } catch {
              // Non-fatal: still import the recipe text even if local image fails
            }
          }

          batchPayloadItems.push({
            html: htmlText,
            fileName: item.fileName,
            subfolderName: item.subfolderName,
            heroMediaId: uploadedHeroId,
          });
        }

        if (batchPayloadItems.length === 0) continue;

        setBatchProgress({
          done,
          total,
          currentLabel: `Importing ${Math.min(start + chunk.length, total)} of ${total} recipe cards…`,
        });

        const res = await fetch('/api/recipes/import-html-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: batchPayloadItems,
            collectionIds: batchCollectionIds,
            createSubfolderCollections: createSubfolderCols,
            folderCollectionName:
              useRootFolderCol && folderScan.rootFolderName ? folderScan.rootFolderName : '',
          }),
        });

        const data = (await res.json()) as {
          results?: BatchImportItemResult[];
          importedCount?: number;
          skippedCount?: number;
          createdCollections?: Array<{ id: string; name: string }>;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || 'Batch HTML import failed.');
        }

        totalImported += data.importedCount || 0;
        totalSkipped += data.skippedCount || 0;
        if (Array.isArray(data.results)) allResults.push(...data.results);
        if (Array.isArray(data.createdCollections)) {
          data.createdCollections.forEach((c) => createdColNames.add(c.name));
        }

        done = Math.min(total, start + chunk.length);
        setBatchProgress({
          done,
          total,
          currentLabel: `Imported ${totalImported} of ${total}…`,
        });
      }

      setBatchSummary({
        importedCount: totalImported,
        skippedCount: totalSkipped,
        createdCollections: Array.from(createdColNames),
        results: allResults,
      });
      setFolderScan(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete HTML folder import.');
    } finally {
      setImporting(false);
      setBatchProgress(null);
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
      className="no-print animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 sm:p-5 sm:backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        className={`index-card animate-modal-enter flex max-h-[94dvh] w-full flex-col overflow-hidden !rounded-[32px] shadow-2xl ${
          hasScanWorkspace ? 'max-w-7xl' : 'max-w-3xl'
        }`}
      >
        {/* Material 3 Expressive Dialog Header */}
        <header className="index-card-header flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <div>
              <span className="block text-xs font-bold text-m3-primary">
                {existingRecipe ? 'Edit recipe card' : 'New 3×5 recipe card'}
              </span>
              <h2 className="m3-display text-xl text-ink sm:text-2xl">
                {existingRecipe ? existingRecipe.title : 'Write a Family Recipe Card'}
              </h2>
            </div>
          </div>

          <div className="flex max-w-full items-center gap-2">
            {!existingRecipe && (
              <div className="m3-connected-group max-w-full overflow-x-auto text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setActiveTab('manual')}
                  className={`m3-connected-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'manual'
                      ? 'm3-connected-btn-active'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  <PenLine className="h-3.5 w-3.5" />
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ai')}
                  className={`m3-connected-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'ai'
                      ? 'm3-connected-btn-active'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI / ML
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('scan')}
                  className={`m3-connected-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'scan'
                      ? 'm3-connected-btn-active'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  <FileImage className="h-3.5 w-3.5" />
                  Scan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('url')}
                  className={`m3-connected-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'url'
                      ? 'm3-connected-btn-active'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  URL
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('social')}
                  className={`m3-connected-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'social'
                      ? 'm3-connected-btn-active'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  Social
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('html')}
                  className={`m3-connected-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 sm:gap-1.5 sm:px-3.5 ${
                    activeTab === 'html'
                      ? 'm3-connected-btn-active'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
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

        {/* AI (Google Gemini) & On-Device ML Recipe Card Input Panel */}
        {activeTab === 'ai' && (
          <div className="index-card-ruled animate-view-enter overflow-y-auto p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-semibold tracking-tight text-ink">
                    AI &amp; ML Recipe Card Input
                  </h3>
                  {aiConfigured ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2.5 py-0.5 text-[11px] font-semibold text-herb">
                      <Sparkles className="h-3 w-3" />
                      Google Gemini Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-m3-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-m3-on-secondary-container">
                      <Cpu className="h-3 w-3" />
                      On-Device ML Ready
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-ink-muted">
                  Snap or upload photos of a handwritten or printed 3×5 recipe card (front &amp;
                  back), paste rough notes, or dictate by voice—and turn it into a structured card
                  automatically.
                </p>
              </div>

              {!aiConfigured && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="m3-btn inline-flex items-center gap-1.5 rounded-full border border-m3-primary/30 bg-m3-primary-container/60 px-3.5 py-1.5 text-xs font-semibold text-m3-on-primary-container hover:bg-m3-primary-container"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Connect Google Gemini Key
                </button>
              )}
            </div>

            {/* Step 1: Card Photos (Camera or Library) */}
            <div className="mt-5 rounded-3xl border border-paper-border bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wide text-m3-primary">
                    1. Recipe Card Photos (Optional)
                  </span>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Upload up to 6 pages—original card photos stay attached to the recipe forever.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="m3-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-m3-primary px-4 py-2 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover">
                    <Camera className="h-3.5 w-3.5" />
                    Take Photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handleScanUpload(e, true)}
                      className="hidden"
                    />
                  </label>
                  <label className="m3-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-paper-border bg-m3-surface-container px-4 py-2 text-xs font-semibold text-ink hover:bg-m3-surface-container-high">
                    <Upload className="h-3.5 w-3.5 text-m3-primary" />
                    Choose Photo(s)
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => handleScanUpload(e, true)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {scans.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {scans.map((scan, idx) => (
                    <div
                      key={scan.id || `ai-scan-${idx}`}
                      className="group relative h-24 w-32 overflow-hidden rounded-2xl border border-paper-border bg-m3-surface-container shadow-card"
                    >
                      {scan.compressed ? (
                        <img
                          src={scan.compressed.dataUrl}
                          alt={`Card photo ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <MediaImage
                          mediaId={scan.id}
                          alt={`Card photo ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      )}
                      <span className="absolute bottom-1 left-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white">
                        Page {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setScans((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove card photo ${idx + 1}`}
                        className="absolute right-1 top-1 rounded-full bg-black/65 p-1 text-white hover:bg-m3-error"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 2: Optional Notes / Paste / Voice Dictation */}
            <div className="mt-4 rounded-3xl border border-paper-border bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="ai-raw-notes"
                  className="text-xs font-bold uppercase tracking-wide text-m3-primary"
                >
                  2. Or Paste Rough Notes / Dictate by Voice
                </label>
                {voiceSupported && (
                  <button
                    type="button"
                    onClick={toggleVoiceDictation}
                    className={`m3-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      isListeningVoice
                        ? 'bg-m3-error text-white shadow-card'
                        : 'bg-m3-secondary-container text-m3-on-secondary-container hover:bg-m3-primary-container'
                    }`}
                  >
                    {isListeningVoice ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        Stop Dictating
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        Dictate Recipe
                      </>
                    )}
                  </button>
                )}
              </div>
              <textarea
                id="ai-raw-notes"
                rows={4}
                value={aiRawNotes}
                onChange={(e) => setAiRawNotes(e.target.value)}
                placeholder={`Paste a text message, scribbled notes, or dictate out loud:\n"Grandma's banana bread — 3 ripe bananas, 1/3 cup melted butter, 3/4 cup sugar, 1 egg, 1 tsp vanilla, 1 tsp baking soda, pinch of salt, 1 1/2 cups flour. Bake at 350 for 55 minutes..."`}
                className="m3-input mt-2.5 w-full px-4 py-3 text-sm leading-relaxed text-ink placeholder:text-ink-subtle"
              />
              <div className="mt-3">
                <label
                  htmlFor="ai-source-note"
                  className="mb-1 block text-xs font-semibold text-ink-muted"
                >
                  Source Note (optional — e.g. Grandma&apos;s recipe box, cookbook title)
                </label>
                <input
                  id="ai-source-note"
                  type="text"
                  maxLength={100}
                  value={aiSourceNote}
                  onChange={(e) => setAiSourceNote(e.target.value)}
                  placeholder="e.g., Grandma's 3×5 card box, Better Homes & Gardens"
                  className="m3-input w-full px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                />
              </div>
            </div>

            {/* Progress Bar */}
            {mlProgress && (
              <div className="mt-4 rounded-2xl border border-m3-primary/25 bg-m3-primary-container/40 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-m3-on-primary-container">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-m3-primary" />
                    {mlProgress.status}
                  </span>
                  <span className="font-mono">{mlProgress.percent}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/80">
                  <div
                    className="h-full rounded-full bg-m3-primary transition-[width] duration-300 ease-m3"
                    style={{ width: `${Math.max(4, Math.min(100, mlProgress.percent))}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-subtle">
                {aiConfigured
                  ? 'Google Gemini excels at cursive handwriting & messy cards. On-Device ML works 100% offline.'
                  : 'On-Device ML works immediately & offline. Connect a free Google Gemini key in Settings for cursive handwriting.'}
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={
                    extractingEngine !== null ||
                    (scans.length === 0 && !aiRawNotes.trim())
                  }
                  onClick={() =>
                    runOnDeviceMlExtraction({
                      includeNotes: true,
                      keepScanWorkspace: scans.length > 0,
                    })
                  }
                  className={`m3-btn inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold tracking-wide disabled:opacity-50 ${
                    aiConfigured
                      ? 'border border-paper-border bg-white text-ink shadow-card hover:bg-m3-surface-container-high'
                      : 'bg-m3-primary text-white shadow-card hover:bg-m3-primary-hover'
                  }`}
                >
                  {extractingEngine === 'ml' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Cpu className="h-4 w-4" />
                  )}
                  Read with On-Device ML
                </button>

                <button
                  type="button"
                  disabled={
                    extractingEngine !== null ||
                    isOffline ||
                    (scans.length === 0 && !aiRawNotes.trim())
                  }
                  onClick={() =>
                    runGeminiExtraction({
                      includeNotes: true,
                      keepScanWorkspace: scans.length > 0,
                    })
                  }
                  className={`m3-btn inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-xs font-semibold tracking-wide disabled:opacity-50 ${
                    aiConfigured
                      ? 'bg-m3-primary text-white shadow-card hover:bg-m3-primary-hover'
                      : 'border border-m3-primary/40 bg-m3-primary-container/60 text-m3-on-primary-container hover:bg-m3-primary-container'
                  }`}
                >
                  {extractingEngine === 'gemini' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Read with Google Gemini
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-3 text-sm font-medium text-m3-error">
                {error}
              </p>
            )}
          </div>
        )}

        {/* URL Import Panel */}
        {activeTab === 'url' && (
          <div className="index-card-ruled animate-view-enter overflow-y-auto p-6 sm:p-8">
            <h3 className="text-xl font-semibold tracking-tight text-ink">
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
                className="m3-btn inline-flex items-center justify-center gap-2 rounded-full bg-m3-primary px-6 py-3 text-xs font-semibold tracking-wide text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-60"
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
              Importing from YouTube, TikTok, Instagram, Facebook, Pinterest, or Reddit? Use the{' '}
              <button
                type="button"
                onClick={() => setActiveTab('social')}
                className="font-semibold text-m3-primary underline"
              >
                Social / Video tab
              </button>
              , or for paywalled blogs save the page and use{' '}
              <button
                type="button"
                onClick={() => setActiveTab('html')}
                className="font-semibold text-m3-primary underline"
              >
                HTML import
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

        {/* Social Media & Video Recipe Import Panel */}
        {activeTab === 'social' && (
          <div className="index-card-ruled animate-view-enter overflow-y-auto p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-semibold tracking-tight text-ink">
                Import from Social Media or Video
              </h3>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              Paste a video or post link—or copy the post caption, pinned comment, or video
              transcript. We&apos;ll extract ingredients, numbered steps, times, servings, tags,
              and link back to the original video.
            </p>

            {/* Supported Platforms Chips */}
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium">
              {['YouTube & Shorts', 'TikTok', 'Instagram Reels', 'Facebook', 'Pinterest', 'Reddit', 'X / Threads'].map(
                (name) => (
                  <span
                    key={name}
                    className="rounded-lg bg-m3-surface-container px-2.5 py-1 text-ink-muted"
                  >
                    {name}
                  </span>
                )
              )}
            </div>

            <form onSubmit={handleSocialImport} className="mt-5 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="social-import-url" className="text-xs font-semibold text-ink">
                    Video or Social Post Link{' '}
                    <span className="font-normal text-ink-subtle">(optional if pasting text)</span>
                  </label>
                  {detectedSocialPlatform && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-m3-primary-container px-2.5 py-0.5 text-[11px] font-semibold text-m3-on-primary-container">
                      <Video className="h-3 w-3" />
                      {detectedSocialPlatform.label} detected
                    </span>
                  )}
                </div>
                <input
                  id="social-import-url"
                  type="url"
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=... or tiktok.com / instagram.com / reddit.com"
                  className="w-full rounded-xl border border-paper-border bg-white px-4 py-3 text-sm text-ink placeholder:text-ink-subtle focus:border-m3-primary focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-ink-subtle">
                  YouTube &amp; Shorts automatically read descriptions and public video captions;
                  TikTok and Reddit pull captions &amp; OP comments automatically.
                </p>
              </div>

              <div>
                <label htmlFor="social-import-caption" className="mb-1.5 block text-xs font-semibold text-ink">
                  Post Caption, Pinned Comment, or Video Transcript{' '}
                  <span className="font-normal text-ink-subtle">
                    (optional — great for Instagram, Facebook, or comments)
                  </span>
                </label>
                <textarea
                  id="social-import-caption"
                  rows={6}
                  value={socialCaptionText}
                  onChange={(e) => setSocialCaptionText(e.target.value)}
                  placeholder={`Paste the caption or recipe text here, e.g.:\nCrispy Honey Garlic Salmon\nIngredients:\n- 4 salmon fillets\n- 3 tbsp honey\n- 3 cloves garlic, minced\nDirections:\n1. Sear salmon 4 minutes per side...\n#dinner #weeknight`}
                  className="w-full rounded-xl border border-paper-border bg-white px-4 py-3 text-sm leading-relaxed text-ink placeholder:text-ink-subtle focus:border-m3-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-ink-subtle">
                  You can review &amp; edit every line on the 3×5 card before saving.
                </span>
                <button
                  type="submit"
                  disabled={importing || (!socialUrl.trim() && !socialCaptionText.trim())}
                  className="m3-btn inline-flex items-center justify-center gap-2 rounded-full bg-m3-primary px-6 py-3 text-xs font-semibold tracking-wide text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Extracting Recipe…
                    </>
                  ) : (
                    <>
                      <Video className="h-4 w-4" />
                      Extract Recipe Card
                    </>
                  )}
                </button>
              </div>
            </form>

            {error && (
              <p role="alert" className="mt-3 text-sm font-medium text-m3-error">
                {error}
              </p>
            )}
          </div>
        )}

        {/* HTML Folder, File(s) & Raw Markup Import Panel */}
        {activeTab === 'html' && (
          <div className="index-card-ruled animate-view-enter overflow-y-auto p-6 sm:p-8">
            <h3 className="text-xl font-semibold tracking-tight text-ink">
              Import HTML files or a folder of recipes
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Choose an entire folder of saved recipe webpages (
              <code className="font-mono text-xs">.html</code> /{' '}
              <code className="font-mono text-xs">.htm</code>), select multiple HTML files, drag
              and drop a folder below, or paste raw HTML. Subfolders can automatically become
              recipe collections.
            </p>

            {/* Batch Import Completion Summary */}
            {batchSummary && (
              <div className="animate-card-enter mt-5 rounded-3xl border border-herb/30 bg-white p-5 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-3 py-1 text-xs font-semibold text-herb">
                        <Check className="h-3.5 w-3.5" />
                        {batchSummary.importedCount}{' '}
                        {batchSummary.importedCount === 1 ? 'recipe' : 'recipes'} imported
                      </span>
                      {batchSummary.skippedCount > 0 && (
                        <span className="inline-flex items-center rounded-full bg-m3-surface-container-high px-3 py-1 text-xs font-medium text-ink-muted">
                          {batchSummary.skippedCount} skipped
                        </span>
                      )}
                    </div>
                    {batchSummary.createdCollections.length > 0 && (
                      <p className="mt-2 text-xs text-ink-muted">
                        Created collections:{' '}
                        <span className="font-medium text-ink">
                          {batchSummary.createdCollections.join(', ')}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBatchSummary(null)}
                      className="m3-btn rounded-full border border-m3-outline-variant bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
                    >
                      Import Another Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onBatchImported) {
                          onBatchImported();
                        } else {
                          onClose();
                        }
                      }}
                      className="m3-btn rounded-full bg-m3-primary px-5 py-2 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover"
                    >
                      Done — View Recipe Box
                    </button>
                  </div>
                </div>

                {batchSummary.results.some((r) => r.status !== 'imported') && (
                  <details className="mt-3 border-t border-paper-border pt-3 text-xs">
                    <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
                      View skipped files (
                      {batchSummary.results.filter((r) => r.status !== 'imported').length})
                    </summary>
                    <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-ink-muted">
                      {batchSummary.results
                        .filter((r) => r.status !== 'imported')
                        .map((r, i) => (
                          <li key={`${r.fileName}-${i}`} className="flex justify-between gap-2">
                            <span className="truncate font-mono">{r.fileName}</span>
                            <span className="shrink-0 text-ink-subtle">{r.reason}</span>
                          </li>
                        ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            {/* Live Batch Progress Bar */}
            {batchProgress && (
              <div className="animate-card-enter mt-5 rounded-3xl border border-paper-border bg-white p-5 shadow-card">
                <div className="flex items-center justify-between gap-3 text-sm font-medium text-ink">
                  <span className="flex items-center gap-2 truncate">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-m3-primary" />
                    <span className="truncate">{batchProgress.currentLabel}</span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-m3-primary">
                    {batchProgress.done} / {batchProgress.total}
                  </span>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-m3-primary-container">
                  <div
                    style={{
                      transform: `scaleX(${Math.max(
                        0.06,
                        batchProgress.done / Math.max(1, batchProgress.total)
                      )})`,
                    }}
                    className="h-full w-full origin-left rounded-full bg-m3-primary transition-transform duration-300 ease-m3"
                  />
                </div>
              </div>
            )}

            {/* Folder / Multi-File Batch Queue Review Card */}
            {folderScan && !batchProgress && (
              <div className="animate-card-enter mt-5 rounded-3xl border border-m3-primary/25 bg-white p-5 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-m3-primary-container px-3 py-1 text-xs font-semibold text-m3-on-primary-container">
                        <FolderOpen className="h-3.5 w-3.5 text-m3-primary" />
                        {folderScan.htmlFiles.length}{' '}
                        {folderScan.htmlFiles.length === 1 ? 'HTML recipe' : 'HTML recipes'} ready
                      </span>
                      {folderScan.matchedImageCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2.5 py-1 text-xs font-medium text-herb">
                          <FileImage className="h-3.5 w-3.5" />
                          {folderScan.matchedImageCount} local{' '}
                          {folderScan.matchedImageCount === 1 ? 'photo' : 'photos'} matched
                        </span>
                      )}
                    </div>
                    {folderScan.rootFolderName && (
                      <p className="mt-1.5 text-xs text-ink-muted">
                        Folder: <strong className="text-ink">{folderScan.rootFolderName}</strong>
                        {folderScan.ignoredCount > 0
                          ? ` · ignored ${folderScan.ignoredCount} non-HTML asset files`
                          : ''}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setFolderScan(null)}
                    className="m3-btn rounded-full px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-m3-surface-container-high hover:text-ink"
                  >
                    Clear
                  </button>
                </div>

                {/* Folder-to-Collection Mapping Options */}
                <div className="mt-4 space-y-2.5 rounded-2xl bg-m3-surface-container p-3.5">
                  {folderScan.subfolders.length > 0 && (
                    <label className="flex cursor-pointer items-start gap-2.5 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={createSubfolderCols}
                        onChange={(e) => setCreateSubfolderCols(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded accent-m3-primary"
                      />
                      <span>
                        <strong className="block font-semibold">
                          Organize subfolders into collections ({folderScan.subfolders.length})
                        </strong>
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {folderScan.subfolders.slice(0, 8).map((sub) => (
                            <span
                              key={sub}
                              className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-ink-muted shadow-sm"
                            >
                              {sub}
                            </span>
                          ))}
                          {folderScan.subfolders.length > 8 && (
                            <span className="text-[11px] text-ink-subtle">
                              +{folderScan.subfolders.length - 8} more
                            </span>
                          )}
                        </span>
                      </span>
                    </label>
                  )}

                  {folderScan.rootFolderName && (
                    <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={useRootFolderCol}
                        onChange={(e) => setUseRootFolderCol(e.target.checked)}
                        className="h-4 w-4 rounded accent-m3-primary"
                      />
                      <span>
                        Tag all imported cards into collection{' '}
                        <strong className="font-semibold">&ldquo;{folderScan.rootFolderName}&rdquo;</strong>
                      </span>
                    </label>
                  )}

                  {collections.length > 0 && (
                    <div className="pt-1">
                      <span className="block text-[11px] font-medium text-ink-muted">
                        Also add to existing collections (optional):
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {collections.map((col) => {
                          const active = batchCollectionIds.includes(col.id);
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => toggleBatchCollection(col.id)}
                              className={`m3-btn inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                active
                                  ? 'border-transparent bg-m3-secondary-container text-m3-on-secondary-container'
                                  : 'border-m3-outline-variant bg-white text-ink-muted hover:text-ink'
                              }`}
                            >
                              {active && <Check className="h-3 w-3" />}
                              {col.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Scrollable File List Preview */}
                <ul className="mt-3 max-h-44 divide-y divide-paper-border overflow-y-auto rounded-2xl border border-paper-border bg-white text-xs">
                  {folderScan.htmlFiles.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileCode className="h-3.5 w-3.5 shrink-0 text-m3-primary" />
                        <span className="truncate font-medium text-ink">{item.fileName}</span>
                        {item.subfolderName && (
                          <span className="shrink-0 rounded-md bg-m3-surface-container px-2 py-0.5 text-[11px] text-ink-muted">
                            {item.subfolderName}
                          </span>
                        )}
                        {item.matchedImageFile && (
                          <span className="shrink-0 rounded-md bg-herb-soft px-1.5 py-0.5 text-[10px] font-medium text-herb">
                            photo
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveQueuedFile(item.id)}
                        aria-label={`Remove ${item.fileName}`}
                        className="m3-btn shrink-0 rounded-full p-1 text-ink-subtle hover:bg-m3-error-container hover:text-m3-error"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleRunBatchHtmlImport}
                    disabled={importing}
                    className="m3-btn inline-flex items-center gap-2 rounded-full bg-m3-primary px-6 py-2.5 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-card-hover disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" />
                    Import {folderScan.htmlFiles.length}{' '}
                    {folderScan.htmlFiles.length === 1 ? 'Recipe Card' : 'Recipe Cards'}
                  </button>
                </div>
              </div>
            )}

            {/* Drag-and-Drop Folder & File Picker Zone */}
            {!folderScan && !batchProgress && (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverHtml(true);
                  }}
                  onDragLeave={() => setDragOverHtml(false)}
                  onDrop={handleHtmlDrop}
                  className={`mt-5 rounded-3xl border-2 border-dashed p-6 text-center transition-colors duration-200 ${
                    dragOverHtml
                      ? 'border-m3-primary bg-m3-primary-container/40'
                      : 'border-m3-outline-variant bg-white/95'
                  }`}
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-m3-primary-container text-m3-primary">
                    {scanningFolder ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : (
                      <FolderOpen className="h-6 w-6" />
                    )}
                  </div>
                  <p className="mt-3 text-sm font-semibold text-ink">
                    {scanningFolder
                      ? 'Scanning folder for HTML recipes…'
                      : 'Drop a folder of HTML recipes here, or choose below'}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Supports nested subfolders and local recipe photos alongside your{' '}
                    <code className="font-mono">.html</code> files.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <label className="m3-btn inline-flex cursor-pointer items-center gap-2 rounded-full bg-m3-primary px-5 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover">
                      <FolderOpen className="h-4 w-4" />
                      Choose Folder
                      <input
                        ref={setFolderInputNode}
                        type="file"
                        multiple
                        disabled={importing || scanningFolder}
                        onChange={handleHtmlFolderUpload}
                        className="hidden"
                      />
                    </label>

                    <label className="m3-btn inline-flex cursor-pointer items-center gap-2 rounded-full bg-m3-secondary-container px-5 py-2.5 text-xs font-semibold text-m3-on-secondary-container">
                      {importing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Parsing HTML…
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4" />
                          Choose HTML File(s)
                        </>
                      )}
                      <input
                        type="file"
                        accept=".html,.htm,text/html"
                        multiple
                        disabled={importing || scanningFolder}
                        onChange={handleHtmlFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Or Paste Raw HTML */}
                <form onSubmit={handleHtmlPasteSubmit} className="mt-6 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted">
                      Or paste raw HTML markup
                    </label>
                    <textarea
                      rows={5}
                      value={rawHtmlInput}
                      onChange={(e) => setRawHtmlInput(e.target.value)}
                      placeholder="Paste full page source (<html>...) or a recipe HTML snippet (<h1>...</h1><ul>...</ul><ol>...</ol>)"
                      className="m3-input mt-1.5 w-full px-3.5 py-2.5 font-mono text-xs leading-relaxed text-ink placeholder:text-ink-subtle"
                    />
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-ink-muted">
                        Original Source URL (optional)
                      </label>
                      <input
                        type="url"
                        value={htmlSourceUrl}
                        onChange={(e) => setHtmlSourceUrl(e.target.value)}
                        placeholder="https://... (auto-detected from HTML if present)"
                        className="m3-input mt-1 w-full px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={importing || !rawHtmlInput.trim()}
                      className="m3-btn inline-flex items-center justify-center gap-2 rounded-full bg-m3-primary px-6 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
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
              </>
            )}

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
            <div className="mx-auto max-w-lg rounded-3xl border-2 border-dashed border-paper-border bg-white p-8 text-center shadow-card">
              <FileImage className="mx-auto h-10 w-10 text-m3-primary" />
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-ink">
                Scan a handwritten card or cookbook page
              </h3>
              <p className="mt-2 text-sm text-ink-muted">
                Snap or upload one or more photos of your recipe card. We&apos;ll display the scan
                side-by-side with the 3×5 card form—and you can auto-fill it with{' '}
                <strong>Google Gemini AI</strong> or <strong>On-Device ML</strong> while keeping the
                original scan attached forever.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <label className="m3-btn inline-flex cursor-pointer items-center gap-2 rounded-full bg-m3-primary px-6 py-3 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover">
                  <Camera className="h-4 w-4" />
                  Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handleScanUpload(e)}
                    className="hidden"
                  />
                </label>
                <label className="m3-btn inline-flex cursor-pointer items-center gap-2 rounded-full border border-paper-border bg-m3-surface-container px-6 py-3 text-sm font-semibold text-ink hover:bg-m3-surface-container-high">
                  <Upload className="h-4 w-4 text-m3-primary" />
                  Choose Card Photo(s)
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => handleScanUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>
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
                        onChange={(e) => handleScanUpload(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Inline AI / ML Auto-Transcribe Bar */}
                <div className="border-b border-white/10 bg-white/5 px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={extractingEngine !== null || isOffline}
                      onClick={() =>
                        runGeminiExtraction({ includeNotes: false, keepScanWorkspace: true })
                      }
                      className={`m3-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                        aiConfigured
                          ? 'bg-m3-primary text-white shadow-card hover:bg-m3-primary-hover'
                          : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      {extractingEngine === 'gemini' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Read with Gemini
                    </button>

                    <button
                      type="button"
                      disabled={extractingEngine !== null}
                      onClick={() =>
                        runOnDeviceMlExtraction({ includeNotes: false, keepScanWorkspace: true })
                      }
                      className={`m3-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                        aiConfigured
                          ? 'bg-white/10 text-slate-200 hover:bg-white/20'
                          : 'bg-m3-primary text-white shadow-card hover:bg-m3-primary-hover'
                      }`}
                    >
                      {extractingEngine === 'ml' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Cpu className="h-3.5 w-3.5" />
                      )}
                      On-Device ML
                    </button>

                    {!aiConfigured && onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="ml-auto text-[11px] font-medium text-sky-300 underline hover:text-sky-200"
                      >
                        Add Gemini key
                      </button>
                    )}
                  </div>

                  {mlProgress && (
                    <div className="mt-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-300">
                        <span className="truncate">{mlProgress.status}</span>
                        <span className="ml-2 font-mono">{mlProgress.percent}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full rounded-full bg-sky-400 transition-[width] duration-300"
                          style={{ width: `${Math.max(4, Math.min(100, mlProgress.percent))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {ocrRawPreview && !mlProgress && (
                    <details className="mt-2 text-[11px] text-slate-300">
                      <summary className="cursor-pointer font-medium text-sky-300 hover:text-sky-200">
                        View raw ML text
                      </summary>
                      <pre className="mt-1.5 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/40 p-2 font-mono text-[10px] leading-relaxed text-slate-200">
                        {ocrRawPreview}
                      </pre>
                    </details>
                  )}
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
                      Source Note (website, cookbook, etc.)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={sourceName}
                      onChange={(e) => setSourceName(e.target.value)}
                      placeholder="e.g., NYT Cooking, Grandma's binder, YouTube"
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

                {/* Collections & Smart Tags */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                        Tags (comma-separated)
                      </label>
                      {missingSuggestedTags.length > 0 && (
                        <button
                          type="button"
                          onClick={applyAllSmartTags}
                          className="m3-btn inline-flex items-center gap-1 rounded-full bg-m3-primary-container px-2.5 py-0.5 text-[11px] font-semibold text-m3-on-primary-container hover:brightness-95"
                        >
                          <Sparkles className="h-3 w-3" />
                          Auto-fill tags
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="dinner, chicken, quick, holiday"
                      className="m3-input mt-1.5 w-full px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
                    />
                    {(title.trim() || ingredientsText.trim()) && (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-ink-subtle">Auto-group:</span>
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-semibold ${smartAnalysis.primaryCategory.badgeClass}`}
                          >
                            {smartAnalysis.primaryCategory.label}
                          </span>
                        </div>
                        {missingSuggestedTags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[11px] text-ink-subtle">Suggested:</span>
                            {missingSuggestedTags.map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => addSingleSmartTag(tag)}
                                className="m3-btn inline-flex items-center gap-0.5 rounded-lg border border-m3-outline-variant bg-white px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:border-m3-primary hover:bg-m3-primary-container/50 hover:text-m3-primary"
                              >
                                <Plus className="h-2.5 w-2.5" />
                                #{tag}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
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
