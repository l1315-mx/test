'use client';

import dynamic from 'next/dynamic';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CakeSlice,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudUpload,
  Coffee,
  CupSoda,
  Droplets,
  FileCode,
  FileImage,
  Filter,
  Flame,
  Globe,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Plus,
  Salad,
  Sandwich,
  Search,
  Settings,
  Soup,
  Sparkles,
  Star,
  Tag,
  Users,
  Utensils,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import { getRecipeCookSummary, type RecipeCookSummary } from '@/lib/cook-stats';
import {
  clearOfflineVault,
  listOfflineMutations,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  syncOfflineMutations,
} from '@/lib/offline-store';
import {
  getRecipePrimaryCategory,
  RECIPE_CATEGORIES,
  type RecipeCategoryId,
  type RecipeCategoryMeta,
} from '@/lib/smart-tagging';
import { extractFirstUrlFromText } from '@/lib/social-recipe-parser';
import type {
  CookNote,
  FamilyMember,
  FamilyStatus,
  Recipe,
  RecipeCollection,
} from '@/lib/types';
import { clearMediaCache, MediaImage } from './MediaImage';
import { RecipeDetail } from './RecipeDetail';
import type { EditorStartMode } from './RecipeEditorModal';
import { TimerDock, type TimerDockHandle } from './TimerDock';

const AuthGate = dynamic(() => import('./AuthGate').then((m) => m.AuthGate), {
  ssr: false,
});
const CookSummaryModal = dynamic(
  () => import('./CookSummaryModal').then((m) => m.CookSummaryModal),
  { ssr: false }
);
const RecipeEditorModal = dynamic(
  () => import('./RecipeEditorModal').then((m) => m.RecipeEditorModal),
  { ssr: false }
);
const SettingsModal = dynamic(
  () => import('./SettingsModal').then((m) => m.SettingsModal),
  { ssr: false }
);

const VIEW_MODE_STORAGE_KEY = 'klm-recipe-view-mode';
const GROUP_MODE_STORAGE_KEY = 'klm-recipe-group-mode';
const FOCUS_REFRESH_COOLDOWN_MS = 30_000;

function CategoryIcon({ id, className = 'h-4 w-4' }: { id: RecipeCategoryId; className?: string }) {
  switch (id) {
    case 'dinner':
      return <Utensils className={className} />;
    case 'baking':
      return <CakeSlice className={className} />;
    case 'breakfast':
      return <Coffee className={className} />;
    case 'soups':
      return <Soup className={className} />;
    case 'salads-sides':
      return <Salad className={className} />;
    case 'lunch':
      return <Sandwich className={className} />;
    case 'appetizers':
      return <Flame className={className} />;
    case 'sauces':
      return <Droplets className={className} />;
    case 'drinks':
      return <CupSoda className={className} />;
    default:
      return <Tag className={className} />;
  }
}

export function CookbookApp() {
  const [statusLoading, setStatusLoading] = useState(true);
  const [familyStatus, setFamilyStatus] = useState<FamilyStatus | null>(null);

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [collections, setCollections] = useState<RecipeCollection[]>([]);
  const [cookNotes, setCookNotes] = useState<CookNote[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [dataError, setDataError] = useState('');

  // Offline / PWA state
  const [isOffline, setIsOffline] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  // Navigation & modals
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: EditorStartMode;
    recipe: Recipe | null;
    initialSocialUrl?: string;
    initialSocialText?: string;
  }>({ open: false, mode: 'manual', recipe: null });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  // Search, filters, intelligent grouping & layout view mode
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [activeCollectionId, setActiveCollectionId] = useState<string>('all');
  const [activeCategoryId, setActiveCategoryId] = useState<RecipeCategoryId | 'all'>('all');
  const [activeTag, setActiveTag] = useState<string>('');
  const [activeSource, setActiveSource] = useState<string>('all');
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([]);
  const [ingredientFilterOpen, setIngredientFilterOpen] = useState(false);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [groupByCategory, setGroupByCategory] = useState<boolean>(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [autoTagging, setAutoTagging] = useState(false);
  const [autoTagNotice, setAutoTagNotice] = useState('');

  // Isolated kitchen timers imperative handle
  const timerDockRef = useRef<TimerDockHandle | null>(null);

  const statusRef = useRef<FamilyStatus | null>(null);
  statusRef.current = familyStatus;

  const recipesRef = useRef<Recipe[]>(recipes);
  recipesRef.current = recipes;
  const collectionsRef = useRef<RecipeCollection[]>(collections);
  collectionsRef.current = collections;
  const cookNotesRef = useRef<CookNote[]>(cookNotes);
  cookNotesRef.current = cookNotes;
  const membersRef = useRef<FamilyMember[]>(members);
  membersRef.current = members;

  const lastFetchAtRef = useRef<number>(0);
  const inFlightFetchRef = useRef<Promise<void> | null>(null);

  const refreshPendingCount = useCallback(async () => {
    const items = await listOfflineMutations();
    setPendingSyncCount(items.length);
  }, []);

  // Restore persisted grid/list view and grouping preferences
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === 'list' || saved === 'grid') {
        setViewMode(saved);
      }
      const savedGroup = window.localStorage.getItem(GROUP_MODE_STORAGE_KEY);
      if (savedGroup === 'true' || savedGroup === 'false') {
        setGroupByCategory(savedGroup === 'true');
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSetViewMode = (nextMode: 'grid' | 'list') => {
    setViewMode(nextMode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleGroupByCategory = () => {
    setGroupByCategory((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(GROUP_MODE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleGroupCollapsed = (categoryId: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  };

  // Register Service Worker & track browser online/offline state
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const persistSnapshot = useCallback(
    (
      nextStatus: FamilyStatus | null,
      nextRecipes: Recipe[],
      nextCollections: RecipeCollection[],
      nextNotes: CookNote[],
      nextMembers: FamilyMember[]
    ) => {
      if (!nextStatus?.isMember) return;
      const savedAt = new Date().toISOString();
      setLastSyncedAt(savedAt);
      saveOfflineSnapshot({
        status: nextStatus,
        recipes: nextRecipes,
        collections: nextCollections,
        cookNotes: nextNotes,
        members: nextMembers,
        savedAt,
      }).catch(() => {});
    },
    []
  );

  const loadCookbookData = useCallback(async () => {
    if (inFlightFetchRef.current) {
      return inFlightFetchRef.current;
    }

    const run = (async () => {
      try {
        // Replay any offline-queued recipes or cook notes first when back online
        if (typeof navigator === 'undefined' || navigator.onLine) {
          const syncRes = await syncOfflineMutations();
          setPendingSyncCount(syncRes.remaining);
        }

        const res = await fetch('/api/cookbook', { cache: 'no-store' });
        if (res.status === 401) {
          clearMediaCache();
          await clearOfflineVault();
          setFamilyStatus((prev) =>
            prev ? { ...prev, isMember: false, member: undefined } : prev
          );
          return;
        }
        if (!res.ok) {
          setDataError('Could not load recipe cards right now.');
          return;
        }
        const data = (await res.json()) as {
          recipes: Recipe[];
          collections: RecipeCollection[];
          cookNotes: CookNote[];
          members: FamilyMember[];
        };
        const nextRecipes = data.recipes || [];
        const nextCollections = data.collections || [];
        const nextNotes = data.cookNotes || [];
        const nextMembers = data.members || [];

        lastFetchAtRef.current = Date.now();
        setRecipes(nextRecipes);
        setCollections(nextCollections);
        setCookNotes(nextNotes);
        setMembers(nextMembers);
        setDataError('');
        setIsOffline(false);

        persistSnapshot(statusRef.current, nextRecipes, nextCollections, nextNotes, nextMembers);
      } catch {
        setIsOffline(true);
        await refreshPendingCount();
      }
    })().finally(() => {
      inFlightFetchRef.current = null;
    });

    inFlightFetchRef.current = run;
    return run;
  }, [persistSnapshot, refreshPendingCount]);

  // Initial load: hydrate instantly from IndexedDB offline vault, then refresh from server
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const cached = await loadOfflineSnapshot();
      const pending = await listOfflineMutations();
      if (!cancelled) {
        setPendingSyncCount(pending.length);
      }

      if (cached && cached.status?.isMember && !cancelled) {
        setFamilyStatus(cached.status);
        setRecipes(cached.recipes || []);
        setCollections(cached.collections || []);
        setCookNotes(cached.cookNotes || []);
        setMembers(cached.members || []);
        setLastSyncedAt(cached.savedAt || null);
        setStatusLoading(false);
      }

      try {
        const res = await fetch('/api/family/status', { cache: 'no-store' });
        if (cancelled) return;
        if (res.ok) {
          const liveStatus = (await res.json()) as FamilyStatus;
          setIsOffline(false);
          if (!liveStatus.isMember && cached?.status?.isMember) {
            clearMediaCache();
            await clearOfflineVault();
            setRecipes([]);
            setCollections([]);
            setCookNotes([]);
            setMembers([]);
          }
          setFamilyStatus(liveStatus);
        } else if (!cached?.status?.isMember) {
          setFamilyStatus({ initialized: false, isMember: false, cookbookName: 'Family Table' });
        }
      } catch {
        if (!cancelled) {
          setIsOffline(true);
          if (!cached?.status?.isMember) {
            setFamilyStatus({ initialized: false, isMember: false, cookbookName: 'Family Table' });
          }
        }
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load & sync cookbook data when signed in, on reconnect, and on throttled focus/visibilitychange
  useEffect(() => {
    if (!familyStatus?.isMember) return;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      loadCookbookData();
    }

    const handleReconnect = () => {
      if (navigator.onLine) {
        loadCookbookData();
      }
    };
    const handleFocusOrVisible = () => {
      if (!navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchAtRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      loadCookbookData();
    };
    window.addEventListener('online', handleReconnect);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      window.removeEventListener('online', handleReconnect);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [familyStatus?.isMember, loadCookbookData]);

  // Open Social/Video importer automatically when shared into the PWA via Share Sheet
  useEffect(() => {
    if (!familyStatus?.isMember || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const shareUrl = params.get('share_url')?.trim() || '';
    const shareText = params.get('share_text')?.trim() || '';
    const shareTitle = params.get('share_title')?.trim() || '';
    if (!shareUrl && !shareText && !shareTitle) return;

    const resolvedUrl = shareUrl || extractFirstUrlFromText(shareText);
    const remainingText = [shareTitle, shareText]
      .filter(Boolean)
      .join('\n')
      .replace(resolvedUrl, '')
      .trim();

    setSelectedRecipeId(null);
    setEditorState({
      open: true,
      mode: 'social',
      recipe: null,
      initialSocialUrl: resolvedUrl,
      initialSocialText: remainingText,
    });

    params.delete('share_url');
    params.delete('share_text');
    params.delete('share_title');
    const nextSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  }, [familyStatus?.isMember]);

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearMediaCache();
    await clearOfflineVault();
    setRecipes([]);
    setCollections([]);
    setCookNotes([]);
    setMembers([]);
    setPendingSyncCount(0);
    setSelectedRecipeId(null);
    setFamilyStatus((prev) =>
      prev
        ? {
            initialized: prev.initialized,
            isMember: false,
            cookbookName: prev.cookbookName,
          }
        : { initialized: true, isMember: false, cookbookName: 'Family Table' }
    );
  };

  const handleOfflineRecipeSaved = useCallback(
    (optimisticRecipe: Recipe) => {
      const prevRecipes = recipesRef.current;
      const exists = prevRecipes.some((r) => r.id === optimisticRecipe.id);
      const nextRecipes = exists
        ? prevRecipes.map((r) => (r.id === optimisticRecipe.id ? optimisticRecipe : r))
        : [optimisticRecipe, ...prevRecipes];

      setRecipes(nextRecipes);
      persistSnapshot(
        statusRef.current,
        nextRecipes,
        collectionsRef.current,
        cookNotesRef.current,
        membersRef.current
      );
      setEditorState({ open: false, mode: 'manual', recipe: null });
      setSelectedRecipeId(optimisticRecipe.id);
      refreshPendingCount();
    },
    [persistSnapshot, refreshPendingCount]
  );

  const handleOfflineNoteAdded = useCallback(
    (optimisticNote: CookNote) => {
      const nextNotes = [optimisticNote, ...cookNotesRef.current];
      setCookNotes(nextNotes);
      persistSnapshot(
        statusRef.current,
        recipesRef.current,
        collectionsRef.current,
        nextNotes,
        membersRef.current
      );
      refreshPendingCount();
    },
    [persistSnapshot, refreshPendingCount]
  );

  const handleStartTimer = useCallback(
    (seconds: number, label: string, recipeTitle: string) => {
      timerDockRef.current?.startTimer(seconds, label, recipeTitle);
    },
    []
  );

  const availableContributors = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      const contributor = (r.createdByName || '').trim();
      if (contributor) set.add(contributor);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recipes]);

  const availableIngredients = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes) {
      for (const k of r.ingredientKeys || []) {
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [recipes]);

  const visibleIngredientChips = useMemo(() => {
    const q = ingredientSearch.trim().toLowerCase();
    const list = q
      ? availableIngredients.filter((item) => item.name.includes(q))
      : availableIngredients;
    return list.slice(0, 24);
  }, [availableIngredients, ingredientSearch]);

  const collectionNameById = useMemo(
    () => new Map(collections.map((c) => [c.id, c.name])),
    [collections]
  );

  const collectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes) {
      for (const colId of r.collections) {
        counts.set(colId, (counts.get(colId) || 0) + 1);
      }
    }
    return counts;
  }, [recipes]);

  const recipeCategoryMap = useMemo(() => {
    const map = new Map<string, RecipeCategoryMeta>();
    for (const r of recipes) {
      const colNames = r.collections.map((id) => collectionNameById.get(id) || '').filter(Boolean);
      map.set(r.id, getRecipePrimaryCategory(r, colNames));
    }
    return map;
  }, [recipes, collectionNameById]);

  const smartCategoryCounts = useMemo(() => {
    const counts = new Map<RecipeCategoryId, number>();
    for (const r of recipes) {
      const cat = recipeCategoryMap.get(r.id);
      if (cat) {
        counts.set(cat.id, (counts.get(cat.id) || 0) + 1);
      }
    }
    return RECIPE_CATEGORIES.map((cat) => ({
      category: cat,
      count: counts.get(cat.id) || 0,
    })).filter((item) => item.count > 0);
  }, [recipes, recipeCategoryMap]);

  const filteredRecipes = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      if (activeCollectionId !== 'all' && !r.collections.includes(activeCollectionId)) {
        return false;
      }
      if (activeCategoryId !== 'all') {
        const cat = recipeCategoryMap.get(r.id);
        if (!cat || cat.id !== activeCategoryId) return false;
      }
      if (activeTag) {
        const lowerTags = (r.tags || []).map((t) => t.toLowerCase());
        if (!lowerTags.includes(activeTag.toLowerCase())) return false;
      }
      if (activeSource !== 'all' && (r.createdByName || '').trim() !== activeSource) {
        return false;
      }
      if (selectedIngredients.length > 0) {
        const hay = `${r.ingredientsText.toLowerCase()} ${(r.ingredientKeys || []).join(' ')}`;
        for (const ing of selectedIngredients) {
          if (!hay.includes(ing.toLowerCase())) return false;
        }
      }
      if (q) {
        const cat = recipeCategoryMap.get(r.id);
        const searchable = [
          r.title,
          r.summary,
          r.createdByName,
          r.sourceName,
          r.ingredientsText,
          cat?.label || '',
          ...(r.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      return true;
    });
  }, [
    recipes,
    activeCollectionId,
    activeCategoryId,
    activeTag,
    activeSource,
    selectedIngredients,
    deferredSearchQuery,
    recipeCategoryMap,
  ]);

  const groupedRecipes = useMemo(() => {
    const buckets = new Map<RecipeCategoryId, Recipe[]>();
    for (const r of filteredRecipes) {
      const catId = recipeCategoryMap.get(r.id)?.id || 'other';
      const list = buckets.get(catId);
      if (list) list.push(r);
      else buckets.set(catId, [r]);
    }
    return RECIPE_CATEGORIES.map((category) => ({
      category,
      recipes: buckets.get(category.id) || [],
    })).filter((group) => group.recipes.length > 0);
  }, [filteredRecipes, recipeCategoryMap]);

  const handleAutoTagAll = async () => {
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setDataError('Auto-tagging all recipes requires an internet connection.');
      return;
    }
    setAutoTagging(true);
    setAutoTagNotice('');
    setDataError('');
    try {
      const res = await fetch('/api/recipes/auto-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ createCategoryCollections: false }),
      });
      const data = (await res.json()) as {
        totalScanned?: number;
        updatedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setDataError(data.error || 'Could not auto-tag recipes.');
        return;
      }
      await loadCookbookData();
      setAutoTagNotice(
        data.updatedCount && data.updatedCount > 0
          ? `Smart-tagged ${data.updatedCount} of ${data.totalScanned ?? recipes.length} recipe cards.`
          : `All ${data.totalScanned ?? recipes.length} recipe cards already have smart tags.`
      );
    } catch {
      setDataError('Network error while auto-tagging recipes.');
    } finally {
      setAutoTagging(false);
    }
  };

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) || null,
    [recipes, selectedRecipeId]
  );

  const selectedRecipeNotes = useMemo(
    () => cookNotes.filter((n) => n.recipeId === selectedRecipeId),
    [cookNotes, selectedRecipeId]
  );

  const recipeStatsMap = useMemo(() => {
    const grouped = new Map<string, CookNote[]>();
    for (const note of cookNotes) {
      const list = grouped.get(note.recipeId) || [];
      list.push(note);
      grouped.set(note.recipeId, list);
    }
    const map = new Map<string, RecipeCookSummary>();
    for (const [recipeId, list] of grouped.entries()) {
      map.set(recipeId, getRecipeCookSummary(list));
    }
    return map;
  }, [cookNotes]);

  const totalFamilyCooks = useMemo(() => {
    const recipeIds = new Set(recipes.map((r) => r.id));
    return cookNotes.filter((n) => recipeIds.has(n.recipeId)).length;
  }, [recipes, cookNotes]);

  const handleDeleteRecipe = async (recipe: Recipe) => {
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setDataError('Deleting recipe cards requires an internet connection.');
      return;
    }
    try {
      const res = await fetch(`/api/recipes/${encodeURIComponent(recipe.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setDataError('Could not delete recipe.');
        return;
      }
      if (selectedRecipeId === recipe.id) {
        setSelectedRecipeId(null);
      }
      await loadCookbookData();
    } catch {
      setDataError('Could not delete recipe.');
    }
  };

  const toggleIngredientFilter = (ing: string) => {
    setSelectedIngredients((prev) =>
      prev.includes(ing) ? prev.filter((i) => i !== ing) : [...prev, ing]
    );
  };

  if (statusLoading || !familyStatus) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
          Opening recipe box…
        </p>
      </main>
    );
  }

  if (!familyStatus.isMember || !familyStatus.member) {
    return (
      <AuthGate
        status={familyStatus}
        onAuthenticated={(next) => {
          setFamilyStatus(next);
        }}
      />
    );
  }

  const currentMember = familyStatus.member;

  const renderRecipeList = (items: Recipe[], showCategoryBadge: boolean) => (
    <ul className="divide-y divide-card-blue/20 bg-white">
      {items.map((recipe, idx) => {
        const totalMins = (recipe.prepMinutes || 0) + (recipe.cookMinutes || 0);
        const isPendingLocal = recipe.id.startsWith('offline-recipe-');
        const stats = recipeStatsMap.get(recipe.id);
        const category = recipeCategoryMap.get(recipe.id);
        return (
          <li
            key={recipe.id}
            style={idx < 14 ? { animationDelay: `${Math.min(idx * 24, 220)}ms` } : undefined}
            className={`recipe-row-contain ${idx < 14 ? 'animate-card-enter' : ''}`}
          >
            <button
              type="button"
              onClick={() => setSelectedRecipeId(recipe.id)}
              className="group flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors duration-150 hover:bg-m3-surface-container-low active:bg-m3-surface-container sm:px-5 sm:py-3.5"
            >
              {recipe.heroImageUrl || recipe.heroMediaId ? (
                <div className="h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-paper-border bg-paper-warm sm:h-14 sm:w-20">
                  <MediaImage
                    mediaId={recipe.heroMediaId || undefined}
                    imageUrl={recipe.heroImageUrl || undefined}
                    alt={recipe.title}
                    className="h-full w-full object-cover transition-transform duration-300 ease-m3 group-hover:scale-105"
                  />
                </div>
              ) : (
                <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-m3-surface-container text-m3-primary/70 sm:h-14 sm:w-20">
                  <Utensils className="h-5 w-5" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="truncate text-base font-semibold tracking-tight text-ink transition-colors group-hover:text-m3-primary sm:text-[17px]">
                    {recipe.title}
                  </h2>
                  {showCategoryBadge && category && category.id !== 'other' && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${category.badgeClass}`}
                    >
                      {category.shortLabel}
                    </span>
                  )}
                  {isPendingLocal && (
                    <span className="inline-flex items-center rounded-full bg-m3-primary-container px-2 py-0.5 text-[10px] font-medium text-m3-on-primary-container">
                      Pending sync
                    </span>
                  )}
                  {recipe.scanMediaIds.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-herb-soft px-2 py-0.5 text-[10px] font-medium text-herb">
                      <FileImage className="h-2.5 w-2.5" />
                      Scan
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-muted">
                  <span className="truncate font-medium text-m3-primary">
                    Added by {recipe.createdByName || 'Our Family'}
                  </span>
                  {recipe.sourceName && (
                    <span className="truncate text-ink-subtle">
                      · Source: {recipe.sourceName}
                    </span>
                  )}
                  {recipe.summary && (
                    <span className="hidden truncate text-ink-subtle md:inline">
                      · {recipe.summary}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted sm:hidden">
                  {stats && stats.totalCooks > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-mono font-semibold text-amber-800">
                      {stats.averageRating !== null ? (
                        <>
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                          {stats.averageRating.toFixed(1)} · {stats.totalCooks}×
                        </>
                      ) : (
                        <>
                          <Flame className="h-2.5 w-2.5 text-amber-600" />
                          {stats.totalCooks}×
                        </>
                      )}
                    </span>
                  )}
                  {totalMins > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3 text-m3-primary" />
                      {totalMins}m
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Users className="h-3 w-3 text-herb" />
                    {recipe.servings} {recipe.servingsLabel || 'serv.'}
                  </span>
                </div>
              </div>

              <div className="hidden shrink-0 items-center gap-2 sm:flex">
                {stats && stats.totalCooks > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 font-mono text-xs font-semibold text-amber-900">
                    {stats.averageRating !== null ? (
                      <>
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {stats.averageRating.toFixed(1)}
                        <span className="font-normal text-amber-800/75">({stats.totalCooks}×)</span>
                      </>
                    ) : (
                      <>
                        <Flame className="h-3.5 w-3.5 text-amber-600" />
                        {stats.totalCooks}×
                      </>
                    )}
                  </span>
                )}
                {totalMins > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-m3-surface-container px-2.5 py-1 font-mono text-xs text-ink">
                    <Clock className="h-3.5 w-3.5 text-m3-primary" />
                    {totalMins} min
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-lg bg-m3-surface-container px-2.5 py-1 font-mono text-xs text-ink">
                  <Users className="h-3.5 w-3.5 text-herb" />
                  {recipe.servings} {recipe.servingsLabel || 'serv.'}
                </span>
              </div>

              <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-200 ease-m3 group-hover:translate-x-0.5 group-hover:text-m3-primary" />
            </button>
          </li>
        );
      })}
    </ul>
  );

  const renderRecipeGrid = (items: Recipe[], showCategoryBadge: boolean) => (
    <div className="grid gap-5 md:grid-cols-2">
      {items.map((recipe, idx) => {
        const totalMins = (recipe.prepMinutes || 0) + (recipe.cookMinutes || 0);
        const cardNo = String(idx + 1).padStart(3, '0');
        const topIngredients = (recipe.ingredientKeys || []).slice(0, 4);
        const isPendingLocal = recipe.id.startsWith('offline-recipe-');
        const stats = recipeStatsMap.get(recipe.id);
        const category = recipeCategoryMap.get(recipe.id);

        return (
          <article
            key={recipe.id}
            onClick={() => setSelectedRecipeId(recipe.id)}
            role="button"
            tabIndex={0}
            style={idx < 10 ? { animationDelay: `${Math.min(idx * 28, 240)}ms` } : undefined}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedRecipeId(recipe.id);
              }
            }}
            className={`index-card m3-card-elevate recipe-card-contain group flex cursor-pointer flex-col overflow-hidden transition-transform duration-300 ease-m3-spatial hover:-translate-y-1.5 active:scale-[0.985] ${
              idx < 10 ? 'animate-card-enter' : ''
            }`}
          >
            <div className="index-card-header px-5 pb-3.5 pt-4">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-subtle">
                <span className="truncate font-semibold text-m3-primary">
                  Added by {recipe.createdByName || 'Our Family'}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {showCategoryBadge && category && category.id !== 'other' && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${category.badgeClass}`}
                    >
                      {category.shortLabel}
                    </span>
                  )}
                  {isPendingLocal && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-m3-primary-container px-2 py-0.5 text-[11px] font-semibold text-m3-on-primary-container">
                      Pending sync
                    </span>
                  )}
                  {recipe.scanMediaIds.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2 py-0.5 text-[11px] font-semibold text-herb">
                      <FileImage className="h-3 w-3" />
                      Scan
                    </span>
                  )}
                  <span className="font-mono text-[11px] font-medium text-ink-subtle">#{cardNo}</span>
                </div>
              </div>

              <h2 className="m3-headline mt-1.5 line-clamp-1 text-xl text-ink transition-colors duration-200 group-hover:text-m3-primary">
                {recipe.title}
              </h2>
            </div>

            <div className="index-card-ruled-compact flex flex-1 flex-col justify-between px-5 pb-4 pt-3.5">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-muted">
                    {totalMins > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-m3-surface-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                        <Clock className="h-3 w-3 text-m3-primary" />
                        {totalMins} min
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-m3-surface-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                      <Users className="h-3 w-3 text-herb" />
                      {recipe.servings} {recipe.servingsLabel || 'serv.'}
                    </span>
                    {stats && stats.totalCooks > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
                        {stats.averageRating !== null ? (
                          <>
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                            {stats.averageRating.toFixed(1)} · {stats.totalCooks}×
                          </>
                        ) : (
                          <>
                            <Flame className="h-3 w-3 text-amber-600" />
                            {stats.totalCooks}×
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  {recipe.summary && (
                    <p className="mt-2 line-clamp-2 text-sm leading-[28px] text-ink-muted">
                      {recipe.summary}
                    </p>
                  )}

                  {topIngredients.length > 0 && (
                    <p className="mt-1 truncate text-xs leading-[28px] text-ink-subtle">
                      {topIngredients.join(' · ')}
                    </p>
                  )}

                  {recipe.sourceName && (
                    <p className="mt-0.5 truncate text-[11px] leading-[22px] text-ink-subtle">
                      Source: {recipe.sourceName}
                    </p>
                  )}
                </div>

                {(recipe.heroImageUrl || recipe.heroMediaId) && (
                  <div className="card-photo-frame w-28 shrink-0 sm:w-32">
                    <div className="aspect-[4/3] overflow-hidden rounded-[14px] bg-paper-warm">
                      <MediaImage
                        mediaId={recipe.heroMediaId || undefined}
                        imageUrl={recipe.heroImageUrl || undefined}
                        alt={recipe.title}
                        priority={idx < 4}
                        className="h-full w-full object-cover transition-transform duration-500 ease-m3-spatial group-hover:scale-[1.07]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 pt-1 text-xs text-ink-subtle">
                <div className="flex flex-wrap gap-1.5 truncate">
                  {recipe.tags.slice(0, 3).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTag((prev) => (prev === tag ? '' : tag));
                      }}
                      title={`Filter by #${tag}`}
                      className={`m3-btn rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                        activeTag.toLowerCase() === tag.toLowerCase()
                          ? 'bg-m3-primary text-white font-semibold'
                          : 'bg-m3-surface-container text-ink-muted hover:bg-m3-primary-container hover:text-m3-on-primary-container'
                      }`}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
                <span className="shrink-0 font-bold text-m3-primary opacity-90 transition-transform duration-200 ease-m3-spatial group-hover:translate-x-1 group-hover:opacity-100">
                  Open →
                </span>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen text-ink">
      {/* Material 3 Expressive Top App Bar */}
      <header
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        className="no-print sticky top-0 z-30 border-b border-paper-border/80 bg-m3-surface-container/96 sm:bg-m3-surface-container/90 sm:backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setSelectedRecipeId(null)}
            className="m3-btn group flex items-center gap-3 rounded-full pr-3 text-left"
          >
            {/* M3 Expressive 10-Petal Scalloped Brand Emblem */}
            <span className="m3-shape-scallop flex h-11 w-11 shrink-0 items-center justify-center bg-m3-primary-container text-m3-primary shadow-sm group-hover:rotate-12 group-hover:scale-110">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <span className="m3-display block text-xl text-ink sm:text-[22px]">
                {familyStatus.cookbookName}
              </span>
              <span className="mt-1 flex items-center gap-2 text-xs font-medium text-ink-subtle">
                <span>
                  {recipes.length} {recipes.length === 1 ? 'recipe card' : 'recipe cards'}
                </span>
                {isOffline && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-m3-error-container px-2 py-0.5 text-[11px] font-semibold text-m3-on-error-container">
                    <WifiOff className="h-3 w-3" />
                    Offline
                  </span>
                )}
                {pendingSyncCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2 py-0.5 text-[11px] font-semibold text-herb">
                    <CloudUpload className="h-3 w-3" />
                    {pendingSyncCount} pending
                  </span>
                )}
              </span>
            </div>
          </button>

          {/* Compact Mobile Cook Summary Button (M3 Expressive Tertiary Pill) */}
          <button
            type="button"
            onClick={() => setSummaryOpen(true)}
            aria-label="Open family cook totals and summaries"
            className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-tertiary-container px-3.5 py-2 text-xs font-bold text-m3-on-tertiary-container shadow-card hover:brightness-95 md:hidden"
          >
            <BarChart3 className="h-4 w-4 text-m3-tertiary" />
            <span>{totalFamilyCooks > 0 ? `${totalFamilyCooks} cooks` : 'Summary'}</span>
          </button>

          <div className="hidden items-center gap-2 md:flex">
            <button
              id="add-recipe-btn"
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'manual', recipe: null })}
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-primary px-4 py-2.5 text-sm font-bold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-card-hover"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>New Card</span>
            </button>

            {/* M3 Expressive Connected Import Button Group */}
            <div className="m3-connected-group" role="group" aria-label="Import recipes">
              <button
                type="button"
                onClick={() => setEditorState({ open: true, mode: 'ai', recipe: null })}
                title="Read a recipe card with Google Gemini AI or On-Device ML"
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-m3-primary hover:bg-m3-primary-container/60"
              >
                <Sparkles className="h-3.5 w-3.5 text-m3-primary" />
                <span>AI / ML</span>
              </button>

              <button
                type="button"
                onClick={() => setEditorState({ open: true, mode: 'scan', recipe: null })}
                title="Transcribe a handwritten recipe card scan"
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <FileImage className="h-3.5 w-3.5 text-herb" />
                <span>Scan</span>
              </button>

              <button
                type="button"
                onClick={() => setEditorState({ open: true, mode: 'url', recipe: null })}
                title="Import from a recipe website URL"
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <Globe className="h-3.5 w-3.5 text-m3-primary" />
                <span>URL</span>
              </button>

              <button
                type="button"
                onClick={() => setEditorState({ open: true, mode: 'social', recipe: null })}
                title="Import from YouTube, TikTok, Instagram, Facebook, Pinterest, Reddit, or pasted caption"
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <Video className="h-3.5 w-3.5 text-m3-tertiary" />
                <span>Social</span>
              </button>

              <button
                type="button"
                onClick={() => setEditorState({ open: true, mode: 'html', recipe: null })}
                title="Import a folder of HTML recipes, HTML file(s), or pasted HTML"
                className="m3-connected-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <FileCode className="h-3.5 w-3.5 text-herb" />
                <span>HTML</span>
              </button>
            </div>

            {/* M3 Expressive Tertiary Tonal Summary Pill */}
            <button
              type="button"
              onClick={() => setSummaryOpen(true)}
              title="View family cook totals, ratings, and summaries"
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-tertiary-container px-4 py-2.5 text-xs font-bold text-m3-on-tertiary-container shadow-card hover:brightness-95"
            >
              <BarChart3 className="h-4 w-4 text-m3-tertiary" />
              <span>Summary</span>
              {totalFamilyCooks > 0 && (
                <span className="rounded-full bg-white/85 px-1.5 py-0.5 font-mono text-[11px] font-bold text-m3-on-tertiary-container">
                  {totalFamilyCooks}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Family settings, offline storage, passkeys, and export"
              title="Settings, offline storage & export"
              className="m3-btn rounded-full bg-white p-2.5 text-ink-muted shadow-card hover:bg-m3-surface-container-high hover:text-ink"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title={`Signed in as ${currentMember.displayName} — Sign out`}
              className="m3-btn rounded-full p-2.5 text-ink-muted hover:bg-m3-surface-container-high hover:text-ink"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main View: Either Full Recipe Card Detail OR 3x5 Recipe Box Deck */}
      {selectedRecipe ? (
        <RecipeDetail
          key={selectedRecipe.id}
          recipe={selectedRecipe}
          collections={collections}
          notes={selectedRecipeNotes}
          currentMember={currentMember}
          isOffline={isOffline}
          onBack={() => setSelectedRecipeId(null)}
          onEdit={(r) => setEditorState({ open: true, mode: 'manual', recipe: r })}
          onDelete={handleDeleteRecipe}
          onRefresh={loadCookbookData}
          onOfflineNoteAdded={handleOfflineNoteAdded}
          onStartTimer={handleStartTimer}
        />
      ) : (
        <main className="animate-view-enter mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-28">
          {dataError && (
            <div
              role="alert"
              className="animate-view-enter mb-5 rounded-2xl border border-m3-error/25 bg-m3-error-container px-4 py-3 text-sm font-medium text-m3-on-error-container"
            >
              {dataError}
            </div>
          )}

          {autoTagNotice && (
            <div className="animate-view-enter mb-4 flex items-center justify-between gap-3 rounded-2xl border border-herb/25 bg-herb-soft px-4 py-2.5 text-sm font-medium text-herb">
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                {autoTagNotice}
              </span>
              <button
                type="button"
                onClick={() => setAutoTagNotice('')}
                aria-label="Dismiss notice"
                className="m3-btn rounded-full p-1 hover:bg-white/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Material 3 Expressive Docked Search Bar & Connected Controls */}
          <section aria-label="Search and filter recipes" className="space-y-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              {/* Signature M3 Expressive Tall Search Bar Pill */}
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-m3-primary" />
                <input
                  id="cookbook-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search recipe cards, categories, ingredients, or tags…"
                  className="h-14 w-full rounded-full border border-paper-border/70 bg-white pl-12 pr-4 text-sm font-medium text-ink shadow-card transition-[border-color,box-shadow] duration-200 ease-m3 placeholder:font-normal placeholder:text-ink-subtle hover:shadow-editorial focus:border-m3-primary focus:shadow-toolbar focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {availableContributors.length > 0 && (
                  <select
                    aria-label="Filter by who added"
                    value={activeSource}
                    onChange={(e) => setActiveSource(e.target.value)}
                    className="m3-btn h-12 rounded-full border border-paper-border bg-white px-4 text-sm font-semibold text-ink shadow-card hover:bg-m3-surface-container-high"
                  >
                    <option value="all">Added by: Everyone</option>
                    {availableContributors.map((name) => (
                      <option key={name} value={name}>
                        Added by: {name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setIngredientFilterOpen((v) => !v)}
                  className={`m3-btn inline-flex h-12 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${
                    ingredientFilterOpen || selectedIngredients.length > 0
                      ? 'rounded-[16px] border-transparent bg-m3-secondary-container text-m3-on-secondary-container shadow-card'
                      : 'border-paper-border bg-white text-ink shadow-card hover:bg-m3-surface-container-high'
                  }`}
                >
                  <Filter className="h-4 w-4" />
                  <span>
                    Ingredients
                    {selectedIngredients.length > 0 ? ` (${selectedIngredients.length})` : ''}
                  </span>
                </button>

                {/* M3 Expressive Connected View & Grouping Button Group */}
                <div
                  role="group"
                  aria-label="Recipe grouping and layout view"
                  className="m3-connected-group ml-auto h-12 sm:ml-0"
                >
                  <button
                    type="button"
                    onClick={handleToggleGroupByCategory}
                    aria-pressed={groupByCategory}
                    title="Group recipes into culinary categories (Dinner, Baking, Breakfast, etc.)"
                    className={`m3-connected-btn inline-flex h-full items-center gap-1.5 px-3.5 text-xs font-semibold sm:text-sm ${
                      groupByCategory
                        ? 'm3-connected-btn-active m3-pill-select'
                        : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                    }`}
                  >
                    <Layers className="h-4 w-4" />
                    <span className="hidden sm:inline">Grouped</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetViewMode('grid')}
                    aria-pressed={viewMode === 'grid'}
                    aria-label="Grid view"
                    title="Grid view"
                    className={`m3-connected-btn inline-flex h-full items-center gap-1.5 px-3 text-xs font-semibold sm:text-sm ${
                      viewMode === 'grid'
                        ? 'm3-connected-btn-active-tonal m3-pill-select'
                        : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                    }`}
                  >
                    <LayoutGrid className="h-4 w-4" />
                    <span className="hidden lg:inline">Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetViewMode('list')}
                    aria-pressed={viewMode === 'list'}
                    aria-label="List view"
                    title="List view"
                    className={`m3-connected-btn inline-flex h-full items-center gap-1.5 px-3 text-xs font-semibold sm:text-sm ${
                      viewMode === 'list'
                        ? 'm3-connected-btn-active-tonal m3-pill-select'
                        : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                    }`}
                  >
                    <List className="h-4 w-4" />
                    <span className="hidden lg:inline">List</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Expandable Ingredient Filter Surface (Smooth M3 Accordion) */}
            <div className="m3-accordion" data-open={ingredientFilterOpen ? 'true' : 'false'}>
              <div
                className="m3-accordion-inner"
                aria-hidden={!ingredientFilterOpen}
                inert={!ingredientFilterOpen}
              >
                <div className="rounded-[28px] border border-paper-border bg-white p-5 shadow-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="m3-headline text-base text-ink">
                        Filter by ingredients on hand
                      </h2>
                      <p className="text-xs text-ink-muted">
                        Pick one or more ingredients to pull matching 3×5 cards.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ingredientSearch}
                        onChange={(e) => setIngredientSearch(e.target.value)}
                        placeholder="Find ingredient…"
                        className="rounded-full border border-m3-outline-variant bg-m3-surface-container-low px-3.5 py-1.5 text-xs text-ink transition focus:border-m3-primary focus:bg-white focus:outline-none placeholder:text-ink-subtle"
                      />
                      {selectedIngredients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedIngredients([])}
                          className="m3-btn rounded-full px-3 py-1.5 text-xs font-bold text-m3-primary hover:bg-m3-primary-container/60"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {visibleIngredientChips.map(({ name, count }) => {
                      const active = selectedIngredients.includes(name);
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => toggleIngredientFilter(name)}
                          className={`divider-tab inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium ${
                            active ? 'divider-tab-active' : ''
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5 animate-check-pop" />}
                          {name}{' '}
                          <span className={active ? 'opacity-75' : 'text-ink-subtle'}>({count})</span>
                        </button>
                      );
                    })}
                    {visibleIngredientChips.length === 0 && (
                      <span className="text-xs text-ink-subtle">No matching ingredients found.</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {((selectedIngredients.length > 0 && !ingredientFilterOpen) || activeTag) && (
              <div className="flex flex-wrap items-center gap-2">
                {activeTag && (
                  <button
                    type="button"
                    onClick={() => setActiveTag('')}
                    className="m3-btn inline-flex items-center gap-1.5 rounded-[14px] bg-m3-primary px-3.5 py-1.5 text-xs font-bold text-white shadow-card"
                  >
                    <Tag className="h-3 w-3" />#{activeTag}
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                {selectedIngredients.length > 0 && !ingredientFilterOpen && (
                  <>
                    <span className="text-xs font-medium text-ink-muted">Ingredients:</span>
                    {selectedIngredients.map((ing) => (
                      <button
                        key={ing}
                        type="button"
                        onClick={() => toggleIngredientFilter(ing)}
                        className="m3-btn inline-flex items-center gap-1.5 rounded-[14px] bg-m3-secondary-container px-3.5 py-1.5 text-xs font-bold text-m3-on-secondary-container shadow-sm"
                      >
                        {ing}
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}

            {/* M3 Expressive Shape-Morphing Category Groups & Custom Collection Rail */}
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              <button
                type="button"
                onClick={() => {
                  setActiveCategoryId('all');
                  setActiveCollectionId('all');
                }}
                className={`divider-tab inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm font-medium ${
                  activeCategoryId === 'all' && activeCollectionId === 'all'
                    ? 'divider-tab-active'
                    : ''
                }`}
              >
                {activeCategoryId === 'all' && activeCollectionId === 'all' && (
                  <Check className="h-3.5 w-3.5 animate-check-pop" />
                )}
                All Cards
                <span className="font-mono text-xs opacity-70">{recipes.length}</span>
              </button>

              {smartCategoryCounts.map(({ category, count }) => {
                const active = activeCategoryId === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setActiveCategoryId(active ? 'all' : category.id);
                      setActiveCollectionId('all');
                    }}
                    className={`divider-tab inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm font-medium ${
                      active ? 'divider-tab-active' : ''
                    }`}
                  >
                    {active ? (
                      <Check className="h-3.5 w-3.5 animate-check-pop" />
                    ) : (
                      <CategoryIcon id={category.id} className="h-3.5 w-3.5 opacity-80" />
                    )}
                    {category.shortLabel}
                    <span className="font-mono text-xs opacity-70">{count}</span>
                  </button>
                );
              })}

              {collections.length > 0 && (
                <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-m3-outline-variant/70" />
              )}

              {collections.map((col) => {
                const count = collectionCounts.get(col.id) || 0;
                const active = activeCollectionId === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => {
                      setActiveCollectionId(active ? 'all' : col.id);
                      setActiveCategoryId('all');
                    }}
                    className={`divider-tab inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm font-medium ${
                      active ? 'divider-tab-active' : ''
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5 animate-check-pop" />}
                    {col.name}
                    <span className="font-mono text-xs opacity-70">{count}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="m3-btn inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-m3-outline-variant bg-white/80 px-3.5 py-2 text-sm font-semibold text-ink-muted hover:border-m3-primary hover:bg-white hover:text-m3-primary"
              >
                <Plus className="h-3.5 w-3.5" />
                New Tab
              </button>

              {recipes.length > 0 && !isOffline && (
                <button
                  type="button"
                  onClick={handleAutoTagAll}
                  disabled={autoTagging}
                  title="Automatically analyze and tag all recipes in your recipe box"
                  className="m3-btn inline-flex shrink-0 items-center gap-1.5 rounded-full bg-m3-tertiary-container px-4 py-2 text-xs font-bold text-m3-on-tertiary-container shadow-sm hover:brightness-95 disabled:opacity-50"
                >
                  {autoTagging ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-m3-tertiary" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-m3-tertiary" />
                  )}
                  {autoTagging ? 'Tagging…' : 'Auto-Tag All'}
                </button>
              )}
            </div>
          </section>

          {/* Pure White Material 3 Expressive × 3x5 Index Card Box (Grouped or Flat) */}
          {filteredRecipes.length === 0 ? (
            <div className="index-card animate-card-enter mt-8 overflow-hidden !rounded-[32px] shadow-stack">
              <div className="index-card-header px-6 py-6 text-center">
                <span className="inline-flex rounded-full bg-m3-primary-container px-3.5 py-1 text-xs font-bold text-m3-on-primary-container">
                  Recipe Box
                </span>
                <h2 className="m3-display mt-3 text-2xl text-ink sm:text-3xl">
                  {recipes.length === 0 ? 'Your recipe box is ready' : 'No matching recipe cards'}
                </h2>
              </div>
              <div className="index-card-ruled px-6 py-10 text-center">
                <div className="m3-shape-scallop mx-auto flex h-16 w-16 items-center justify-center bg-m3-primary-container text-m3-primary">
                  <Utensils className="h-7 w-7" />
                </div>
                <p className="mx-auto mt-4 max-w-md text-sm text-ink-muted">
                  {recipes.length === 0
                    ? 'Write your first 3×5 recipe card manually, scan a handwritten card to transcribe, or import from a website, social video, or HTML file.'
                    : 'Try clearing a filter or switching category chips.'}
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                  {recipes.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveCollectionId('all');
                        setActiveCategoryId('all');
                        setActiveTag('');
                        setActiveSource('all');
                        setSelectedIngredients([]);
                      }}
                      className="m3-btn rounded-full border border-m3-outline-variant bg-white px-6 py-3 text-sm font-bold text-ink hover:bg-m3-surface-container-high"
                    >
                      Clear all filters
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({ open: true, mode: 'manual', recipe: null })
                        }
                        className="m3-btn rounded-full bg-m3-primary px-6 py-3 text-sm font-bold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-card-hover"
                      >
                        Write First Card
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({ open: true, mode: 'scan', recipe: null })
                        }
                        className="m3-btn rounded-full bg-m3-secondary-container px-6 py-3 text-sm font-bold text-m3-on-secondary-container"
                      >
                        Scan a Card
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : groupByCategory && activeCategoryId === 'all' ? (
            <div key={`grouped-${viewMode}`} className="mt-6 space-y-8">
              {groupedRecipes.map((group) => {
                const isCollapsed = collapsedGroups.has(group.category.id);
                return (
                  <section
                    key={group.category.id}
                    aria-label={`${group.category.label} recipes`}
                    className="space-y-4"
                  >
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapsed(group.category.id)}
                      aria-expanded={!isCollapsed}
                      className="m3-btn group flex w-full items-center justify-between gap-3 rounded-[24px] border border-paper-border bg-white px-4 py-3.5 text-left shadow-card hover:border-m3-primary/40 hover:bg-m3-surface-container-low sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className={`m3-shape-squircle flex h-11 w-11 shrink-0 items-center justify-center group-hover:rotate-6 group-hover:scale-105 ${group.category.badgeClass}`}
                        >
                          <CategoryIcon id={group.category.id} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="m3-headline truncate text-lg text-ink group-hover:text-m3-primary sm:text-xl">
                            {group.category.label}
                          </h2>
                          <p className="hidden truncate text-xs text-ink-subtle sm:block">
                            {group.category.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="rounded-full bg-m3-surface-container-high px-3 py-1 font-mono text-xs font-bold text-ink">
                          {group.recipes.length}{' '}
                          {group.recipes.length === 1 ? 'card' : 'cards'}
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-m3-surface-container text-ink-muted transition-colors group-hover:bg-m3-primary-container group-hover:text-m3-primary">
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-300 ease-m3-spatial ${
                              isCollapsed ? '-rotate-90' : 'rotate-0'
                            }`}
                          />
                        </span>
                      </div>
                    </button>

                    <div className="m3-accordion" data-open={!isCollapsed ? 'true' : 'false'}>
                      <div
                        className="m3-accordion-inner"
                        aria-hidden={isCollapsed}
                        inert={isCollapsed}
                      >
                        {viewMode === 'list' ? (
                          <div className="index-card overflow-hidden shadow-card">
                            {renderRecipeList(group.recipes, false)}
                          </div>
                        ) : (
                          renderRecipeGrid(group.recipes, false)
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          ) : viewMode === 'list' ? (
            <section
              key="list"
              aria-label="Family recipe cards list"
              className="index-card animate-view-enter mt-5 overflow-hidden shadow-card"
            >
              <div className="index-card-header flex items-center justify-between px-5 py-3.5 text-xs font-medium text-ink-subtle">
                <span>
                  Showing <strong className="font-bold text-ink">{filteredRecipes.length}</strong>{' '}
                  {filteredRecipes.length === 1 ? 'recipe' : 'recipes'}
                </span>
                <span className="hidden sm:inline">Tap any row to open card</span>
              </div>
              {renderRecipeList(filteredRecipes, true)}
            </section>
          ) : (
            <section
              key="grid"
              aria-label="Family recipe cards"
              className="mt-5"
            >
              {renderRecipeGrid(filteredRecipes, true)}
            </section>
          )}
        </main>
      )}

      {/* Signature Material 3 Expressive Large Extended FAB (Tablets & Laptops) */}
      {!selectedRecipe && (
        <button
          type="button"
          onClick={() => setEditorState({ open: true, mode: 'manual', recipe: null })}
          className="no-print m3-btn animate-fab-enter fixed bottom-6 right-6 z-30 hidden items-center gap-2.5 rounded-[22px] bg-m3-primary px-6 py-4 text-sm font-bold text-white shadow-fab hover:-translate-y-0.5 hover:bg-m3-primary-hover hover:shadow-fab-hover md:inline-flex"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>New Recipe Card</span>
        </button>
      )}

      {/* Static Material 3 Expressive Bottom Navigation Bar (Phones Only; 3 simple actions) */}
      {!selectedRecipe && (
        <nav
          aria-label="Mobile recipe box navigation"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-paper-border bg-white shadow-[0_-2px_10px_rgba(11,87,208,0.06)] md:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-3 items-center px-4 py-1.5">
            <button
              type="button"
              onClick={() => {
                const searchInput = document.getElementById('cookbook-search') as HTMLInputElement | null;
                searchInput?.focus({ preventScroll: true });
                const prefersReduced =
                  typeof window !== 'undefined' &&
                  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
              }}
              className="m3-btn group flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-16 items-center justify-center rounded-full transition-colors group-hover:bg-m3-surface-container-high">
                <Search className="h-5 w-5" />
              </span>
              <span>Search</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'manual', recipe: null })}
              className="m3-btn group flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-bold text-m3-primary"
            >
              <span className="flex h-8 w-16 items-center justify-center rounded-[14px] bg-m3-primary text-white shadow-sm">
                <Plus className="h-5 w-5 stroke-[2.5]" />
              </span>
              <span>Add</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="m3-btn group flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-16 items-center justify-center rounded-full transition-colors group-hover:bg-m3-surface-container-high">
                <Settings className="h-5 w-5" />
              </span>
              <span>Settings</span>
            </button>
          </div>
        </nav>
      )}

      {/* Modals */}
      {editorState.open && (
        <RecipeEditorModal
          mode={editorState.mode}
          existingRecipe={editorState.recipe}
          initialSocialUrl={editorState.initialSocialUrl}
          initialSocialText={editorState.initialSocialText}
          collections={collections}
          currentMember={currentMember}
          isOffline={isOffline}
          aiConfigured={Boolean(familyStatus?.aiConfigured)}
          onOpenSettings={() => {
            setEditorState({ open: false, mode: 'manual', recipe: null });
            setSettingsOpen(true);
          }}
          onClose={() => setEditorState({ open: false, mode: 'manual', recipe: null })}
          onSaved={async (savedId) => {
            setEditorState({ open: false, mode: 'manual', recipe: null });
            await loadCookbookData();
            setSelectedRecipeId(savedId);
          }}
          onOfflineSaved={handleOfflineRecipeSaved}
          onBatchImported={async () => {
            setEditorState({ open: false, mode: 'manual', recipe: null });
            setSelectedRecipeId(null);
            await loadCookbookData();
          }}
          onDelete={
            editorState.recipe
              ? async (r) => {
                  setEditorState({ open: false, mode: 'manual', recipe: null });
                  await handleDeleteRecipe(r);
                }
              : undefined
          }
        />
      )}

      {summaryOpen && (
        <CookSummaryModal
          cookbookName={familyStatus.cookbookName}
          recipes={recipes}
          cookNotes={cookNotes}
          onSelectRecipe={(id) => setSelectedRecipeId(id)}
          onClose={() => setSummaryOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          status={familyStatus}
          members={members}
          recipes={recipes}
          collections={collections}
          cookNotes={cookNotes}
          isOffline={isOffline}
          lastSyncedAt={lastSyncedAt}
          pendingSyncCount={pendingSyncCount}
          onSyncNow={loadCookbookData}
          onUpdatedStatus={(partial) =>
            setFamilyStatus((prev) => (prev ? { ...prev, ...partial } : prev))
          }
          onRefresh={loadCookbookData}
          onSignOut={async () => {
            setSettingsOpen(false);
            await handleSignOut();
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <TimerDock ref={timerDockRef} />
    </div>
  );
}
