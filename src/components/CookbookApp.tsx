'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  CloudUpload,
  FileCode,
  FileImage,
  Filter,
  Globe,
  LogOut,
  Plus,
  Search,
  Settings,
  Users,
  Utensils,
  WifiOff,
  X,
} from 'lucide-react';
import {
  clearOfflineVault,
  listOfflineMutations,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  syncOfflineMutations,
} from '@/lib/offline-store';
import { playTimerChime } from '@/lib/timers';
import type {
  ActiveTimer,
  CookNote,
  FamilyMember,
  FamilyStatus,
  Recipe,
  RecipeCollection,
} from '@/lib/types';
import { AuthGate } from './AuthGate';
import { MediaImage } from './MediaImage';
import { RecipeDetail } from './RecipeDetail';
import { RecipeEditorModal, type EditorStartMode } from './RecipeEditorModal';
import { SettingsModal } from './SettingsModal';
import { TimerBar } from './TimerBar';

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
  }>({ open: false, mode: 'manual', recipe: null });
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCollectionId, setActiveCollectionId] = useState<string>('all');
  const [activeSource, setActiveSource] = useState<string>('all');
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([]);
  const [ingredientFilterOpen, setIngredientFilterOpen] = useState(false);
  const [ingredientSearch, setIngredientSearch] = useState('');

  // Floating kitchen timers
  const [timers, setTimers] = useState<ActiveTimer[]>([]);

  const statusRef = useRef<FamilyStatus | null>(null);
  statusRef.current = familyStatus;

  const refreshPendingCount = useCallback(async () => {
    const items = await listOfflineMutations();
    setPendingSyncCount(items.length);
  }, []);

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
    try {
      // Replay any offline-queued recipes or cook notes first when back online
      if (typeof navigator === 'undefined' || navigator.onLine) {
        const syncRes = await syncOfflineMutations();
        setPendingSyncCount(syncRes.remaining);
      }

      const res = await fetch('/api/cookbook', { cache: 'no-store' });
      if (res.status === 401) {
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

  // Load & sync cookbook data when signed in, on reconnect, and on focus
  useEffect(() => {
    if (!familyStatus?.isMember) return;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      loadCookbookData();
    }

    const handleReconnectOrFocus = () => {
      if (navigator.onLine) {
        loadCookbookData();
      }
    };
    window.addEventListener('online', handleReconnectOrFocus);
    window.addEventListener('focus', handleReconnectOrFocus);
    return () => {
      window.removeEventListener('online', handleReconnectOrFocus);
      window.removeEventListener('focus', handleReconnectOrFocus);
    };
  }, [familyStatus?.isMember, loadCookbookData]);

  // Countdown tick for active kitchen timers
  useEffect(() => {
    const hasRunning = timers.some((t) => t.running && !t.finished);
    if (!hasRunning) return;

    const interval = setInterval(() => {
      setTimers((prev) =>
        prev.map((t) => {
          if (!t.running || t.finished) return t;
          if (t.remainingSeconds <= 1) {
            playTimerChime();
            return { ...t, remainingSeconds: 0, running: false, finished: true };
          }
          return { ...t, remainingSeconds: t.remainingSeconds - 1 };
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, [timers]);

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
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

  const handleOfflineRecipeSaved = (optimisticRecipe: Recipe) => {
    setRecipes((prev) => {
      const exists = prev.some((r) => r.id === optimisticRecipe.id);
      const next = exists
        ? prev.map((r) => (r.id === optimisticRecipe.id ? optimisticRecipe : r))
        : [optimisticRecipe, ...prev];
      persistSnapshot(familyStatus, next, collections, cookNotes, members);
      return next;
    });
    setEditorState({ open: false, mode: 'manual', recipe: null });
    setSelectedRecipeId(optimisticRecipe.id);
    refreshPendingCount();
  };

  const handleOfflineNoteAdded = (optimisticNote: CookNote) => {
    setCookNotes((prev) => {
      const next = [optimisticNote, ...prev];
      persistSnapshot(familyStatus, recipes, collections, next, members);
      return next;
    });
    refreshPendingCount();
  };

  const handleStartTimer = useCallback(
    (seconds: number, label: string, recipeTitle: string) => {
      setTimers((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label,
          recipeTitle,
          totalSeconds: seconds,
          remainingSeconds: seconds,
          running: true,
          finished: false,
        },
      ]);
    },
    []
  );

  const handleToggleTimer = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) => (t.id === id ? { ...t, running: !t.running } : t))
    );
  }, []);

  const handleResetTimer = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, remainingSeconds: t.totalSeconds, running: false, finished: false }
          : t
      )
    );
  }, []);

  const handleAddMinute = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              remainingSeconds: t.remainingSeconds + 60,
              totalSeconds: t.totalSeconds + 60,
              finished: false,
            }
          : t
      )
    );
  }, []);

  const handleDismissTimer = useCallback((id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      if (r.sourceName.trim()) set.add(r.sourceName.trim());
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

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      if (activeCollectionId !== 'all' && !r.collections.includes(activeCollectionId)) {
        return false;
      }
      if (activeSource !== 'all' && r.sourceName.trim() !== activeSource) {
        return false;
      }
      if (selectedIngredients.length > 0) {
        const hay = `${r.ingredientsText.toLowerCase()} ${(r.ingredientKeys || []).join(' ')}`;
        for (const ing of selectedIngredients) {
          if (!hay.includes(ing.toLowerCase())) return false;
        }
      }
      if (q) {
        const searchable = [
          r.title,
          r.summary,
          r.sourceName,
          r.ingredientsText,
          ...(r.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      return true;
    });
  }, [recipes, activeCollectionId, activeSource, selectedIngredients, searchQuery]);

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) || null,
    [recipes, selectedRecipeId]
  );

  const selectedRecipeNotes = useMemo(
    () => cookNotes.filter((n) => n.recipeId === selectedRecipeId),
    [cookNotes, selectedRecipeId]
  );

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

  return (
    <div className="min-h-screen text-ink">
      {/* Sticky Material 3 Top App Bar */}
      <header
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        className="no-print sticky top-0 z-30 border-b border-card-red/35 bg-white/95 shadow-sm backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setSelectedRecipeId(null)}
            className="m3-btn group flex items-center gap-3 rounded-2xl pr-2 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta shadow-sm transition-transform duration-200 ease-m3 group-hover:scale-105">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <span className="block font-serif text-xl font-medium leading-none text-ink">
                {familyStatus.cookbookName}
              </span>
              <span className="mt-1 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
                <span>
                  {recipes.length} {recipes.length === 1 ? 'Card' : 'Cards'}
                </span>
                {isOffline && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-soft px-2 py-0.5 text-[10px] font-bold text-terracotta">
                    <WifiOff className="h-2.5 w-2.5" />
                    Offline
                  </span>
                )}
                {pendingSyncCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2 py-0.5 text-[10px] font-bold text-herb">
                    <CloudUpload className="h-2.5 w-2.5" />
                    {pendingSyncCount} pending
                  </span>
                )}
              </span>
            </div>
          </button>

          <div className="hidden items-center gap-2 md:flex">
            <button
              id="add-recipe-btn"
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'manual', recipe: null })}
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-terracotta px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-card hover:bg-terracotta-hover hover:shadow-card-hover"
            >
              <Plus className="h-4 w-4" />
              <span>New Card</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'scan', recipe: null })}
              title="Transcribe a handwritten recipe card scan"
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-card-manila px-3.5 py-2 text-xs font-semibold text-ink hover:bg-[#E4EBF5]"
            >
              <FileImage className="h-3.5 w-3.5 text-herb" />
              <span>Scan Card</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'url', recipe: null })}
              title="Import from a recipe website URL"
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-card-manila px-3.5 py-2 text-xs font-semibold text-ink hover:bg-[#E4EBF5]"
            >
              <Globe className="h-3.5 w-3.5 text-terracotta" />
              <span>URL</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'html', recipe: null })}
              title="Import from an HTML file or pasted HTML"
              className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-card-manila px-3.5 py-2 text-xs font-semibold text-ink hover:bg-[#E4EBF5]"
            >
              <FileCode className="h-3.5 w-3.5 text-herb" />
              <span>HTML</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Family settings, offline storage, passkeys, and export"
              title="Settings, offline storage & export"
              className="m3-btn rounded-full p-2.5 text-ink-muted hover:bg-card-manila hover:text-ink"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title={`Signed in as ${currentMember.displayName} — Sign out`}
              className="m3-btn rounded-full p-2.5 text-ink-muted hover:bg-card-manila hover:text-ink"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main View: Either Full Recipe Card Detail OR 3x5 Recipe Box Deck */}
      {selectedRecipe ? (
        <RecipeDetail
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
        <main className="animate-view-enter mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-24">
          {dataError && (
            <div
              role="alert"
              className="index-card animate-view-enter mb-6 border-terracotta/40 bg-terracotta-soft px-4 py-3 text-sm text-terracotta"
            >
              {dataError}
            </div>
          )}

          {/* Material 3 Search & Filter Surface */}
          <section aria-label="Search and filter recipes" className="space-y-4">
            <div className="index-card p-3 sm:p-3.5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                  <input
                    id="cookbook-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search recipe cards by title, ingredient, tag, or who it's from…"
                    className="w-full rounded-full border border-transparent bg-[#EFF3F8] py-2.5 pl-11 pr-4 text-sm text-ink transition-all duration-200 ease-m3 placeholder:text-ink-subtle focus:border-card-blue/50 focus:bg-white focus:shadow-card"
                  />
                </div>

                <div className="flex items-center gap-2">
                  {availableSources.length > 0 && (
                    <select
                      aria-label="Filter by source"
                      value={activeSource}
                      onChange={(e) => setActiveSource(e.target.value)}
                      className="m3-btn rounded-full border border-paper-border bg-white px-4 py-2.5 text-xs font-semibold text-ink hover:bg-card-manila"
                    >
                      <option value="all">From: Everyone</option>
                      {availableSources.map((src) => (
                        <option key={src} value={src}>
                          From: {src}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => setIngredientFilterOpen((v) => !v)}
                    className={`m3-btn inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold ${
                      ingredientFilterOpen || selectedIngredients.length > 0
                        ? 'border-transparent bg-herb-soft text-herb shadow-sm'
                        : 'border-paper-border bg-white text-ink hover:bg-card-manila'
                    }`}
                  >
                    <Filter className="h-3.5 w-3.5" />
                    <span>
                      Ingredients
                      {selectedIngredients.length > 0 ? ` (${selectedIngredients.length})` : ''}
                    </span>
                  </button>
                </div>
              </div>

              {ingredientFilterOpen && (
                <div className="animate-view-enter mt-3 border-t border-paper-border pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink">
                        Filter by ingredients on hand
                      </h2>
                      <p className="text-xs text-ink-muted">
                        Pick one or more ingredients to pull matching cards from the box.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ingredientSearch}
                        onChange={(e) => setIngredientSearch(e.target.value)}
                        placeholder="Find ingredient…"
                        className="rounded-full border border-paper-border bg-[#EFF3F8] px-3.5 py-1.5 text-xs text-ink transition focus:bg-white placeholder:text-ink-subtle"
                      />
                      {selectedIngredients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedIngredients([])}
                          className="m3-btn rounded-full px-2.5 py-1 text-xs font-semibold text-terracotta hover:bg-terracotta-soft"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {visibleIngredientChips.map(({ name, count }) => {
                      const active = selectedIngredients.includes(name);
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => toggleIngredientFilter(name)}
                          className={`m3-btn rounded-full px-3 py-1 text-xs font-medium ${
                            active
                              ? 'bg-herb text-white shadow-sm'
                              : 'border border-paper-border bg-white text-ink-muted hover:bg-card-manila hover:text-ink'
                          }`}
                        >
                          {name}{' '}
                          <span className={active ? 'text-white/80' : 'text-ink-subtle'}>
                            ({count})
                          </span>
                        </button>
                      );
                    })}
                    {visibleIngredientChips.length === 0 && (
                      <span className="text-xs italic text-ink-subtle">
                        No matching ingredients found.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {selectedIngredients.length > 0 && !ingredientFilterOpen && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-paper-border pt-2.5">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    With:
                  </span>
                  {selectedIngredients.map((ing) => (
                    <button
                      key={ing}
                      type="button"
                      onClick={() => toggleIngredientFilter(ing)}
                      className="m3-btn inline-flex items-center gap-1 rounded-full bg-herb px-3 py-1 text-xs font-medium text-white shadow-sm"
                    >
                      {ing}
                      <X className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Material 3 Collection Filter Chip Rail */}
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              <button
                type="button"
                onClick={() => setActiveCollectionId('all')}
                className={`divider-tab shrink-0 px-4 py-1.5 text-xs font-semibold ${
                  activeCollectionId === 'all' ? 'divider-tab-active' : ''
                }`}
              >
                All Cards ({recipes.length})
              </button>
              {collections.map((col) => {
                const count = recipes.filter((r) => r.collections.includes(col.id)).length;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setActiveCollectionId(col.id)}
                    className={`divider-tab shrink-0 px-4 py-1.5 text-xs font-semibold ${
                      activeCollectionId === col.id ? 'divider-tab-active' : ''
                    }`}
                  >
                    {col.name} ({count})
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="m3-btn ml-0.5 shrink-0 rounded-full border border-dashed border-[#C4C7C5] bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-ink-muted hover:border-ink hover:bg-card-manila hover:text-ink"
              >
                + Divider Tab
              </button>
            </div>
          </section>

          {/* 3x5 Index Card Grid */}
          {filteredRecipes.length === 0 ? (
            <div className="index-card animate-card-enter mt-8 overflow-hidden shadow-stack">
              <div className="index-card-header px-6 py-4 text-center">
                <span className="font-mono text-xs uppercase tracking-[0.14em] text-ink-subtle">
                  RECIPE BOX INDEX
                </span>
                <h2 className="mt-1 font-serif text-2xl font-medium text-ink">
                  {recipes.length === 0 ? 'Your recipe box is ready' : 'No matching recipe cards'}
                </h2>
              </div>
              <div className="index-card-ruled px-6 py-10 text-center">
                <Utensils className="mx-auto h-8 w-8 text-ink-subtle" />
                <p className="mx-auto mt-3 max-w-md text-sm text-ink-muted">
                  {recipes.length === 0
                    ? 'Write your first 3×5 recipe card manually, scan a handwritten card to transcribe, or import from a website or HTML file.'
                    : 'Try clearing a filter or switching divider tabs.'}
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                  {recipes.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveCollectionId('all');
                        setActiveSource('all');
                        setSelectedIngredients([]);
                      }}
                      className="m3-btn rounded-full border border-paper-border bg-white px-5 py-2.5 text-xs font-semibold text-ink hover:bg-card-manila"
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
                        className="m3-btn rounded-full bg-terracotta px-5 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-terracotta-hover hover:shadow-card-hover"
                      >
                        Write First Card
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({ open: true, mode: 'scan', recipe: null })
                        }
                        className="m3-btn rounded-full bg-card-manila px-5 py-2.5 text-xs font-semibold text-ink hover:bg-[#E4EBF5]"
                      >
                        Scan a Card
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <section aria-label="Family recipe cards" className="mt-6 grid gap-6 md:grid-cols-2">
              {filteredRecipes.map((recipe, idx) => {
                const totalMins = (recipe.prepMinutes || 0) + (recipe.cookMinutes || 0);
                const cardNo = String(idx + 1).padStart(3, '0');
                const topIngredients = (recipe.ingredientKeys || []).slice(0, 4);
                const isPendingLocal = recipe.id.startsWith('offline-recipe-');

                return (
                  <article
                    key={recipe.id}
                    onClick={() => setSelectedRecipeId(recipe.id)}
                    role="button"
                    tabIndex={0}
                    style={{ animationDelay: `${Math.min(idx * 45, 360)}ms` }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRecipeId(recipe.id);
                      }
                    }}
                    className="index-card animate-card-enter group flex cursor-pointer flex-col overflow-hidden transition-all duration-300 ease-m3 hover:-translate-y-1 hover:shadow-card-hover active:scale-[0.99]"
                  >
                    <div className="index-card-header px-5 pb-3 pt-3.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
                        <span className="truncate font-bold text-herb">
                          FROM: {recipe.sourceName || 'FAMILY KITCHEN'}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          {isPendingLocal && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-soft px-2 py-0.5 text-[10px] font-bold text-terracotta">
                              PENDING SYNC
                            </span>
                          )}
                          {recipe.scanMediaIds.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2 py-0.5 text-[10px] font-bold text-herb">
                              <FileImage className="h-2.5 w-2.5" />
                              SCAN
                            </span>
                          )}
                          <span>NO. {cardNo}</span>
                        </div>
                      </div>

                      <h2 className="mt-1 line-clamp-1 font-serif text-2xl font-medium text-ink transition-colors duration-200 group-hover:text-terracotta">
                        {recipe.title}
                      </h2>
                    </div>

                    <div className="index-card-ruled-compact flex flex-1 flex-col justify-between px-5 pb-4 pt-3.5">
                      <div className="flex items-start gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                            {totalMins > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3 text-terracotta" />
                                {totalMins} min
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3 w-3 text-herb" />
                              {recipe.servings} {recipe.servingsLabel || 'serv.'}
                            </span>
                          </div>

                          {recipe.summary && (
                            <p className="mt-1.5 line-clamp-2 text-sm leading-[28px] text-ink-muted">
                              {recipe.summary}
                            </p>
                          )}

                          {topIngredients.length > 0 && (
                            <p className="mt-1 truncate font-mono text-[11px] leading-[28px] text-ink-subtle">
                              KEY: {topIngredients.join(' · ')}
                            </p>
                          )}
                        </div>

                        {(recipe.heroImageUrl || recipe.heroMediaId) && (
                          <div className="card-photo-frame w-28 shrink-0 sm:w-32">
                            <div className="aspect-[4/3] overflow-hidden rounded-[9px] bg-paper-warm">
                              <MediaImage
                                mediaId={recipe.heroMediaId || undefined}
                                imageUrl={recipe.heroImageUrl || undefined}
                                alt={recipe.title}
                                className="h-full w-full object-cover transition-transform duration-300 ease-m3 group-hover:scale-[1.04]"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 pt-1 font-mono text-[11px] text-ink-subtle">
                        <div className="flex flex-wrap gap-x-2 gap-y-0.5 truncate">
                          {recipe.tags.slice(0, 3).map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </div>
                        <span className="shrink-0 font-bold uppercase tracking-wider text-terracotta opacity-85 transition-all duration-200 ease-m3 group-hover:translate-x-0.5 group-hover:opacity-100">
                          Open Card →
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </main>
      )}

      {/* Material 3 Bottom Navigation Bar (Phones Only; Tablets & Laptops use Top App Bar) */}
      {!selectedRecipe && (
        <nav
          aria-label="Mobile recipe box controls"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          className="no-print animate-slide-up fixed inset-x-0 bottom-0 z-30 border-t border-paper-border bg-white/95 shadow-[0_-2px_12px_rgba(60,64,67,0.08)] backdrop-blur-md md:hidden"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2 py-2">
            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'manual', recipe: null })}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-semibold text-terracotta"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full bg-terracotta text-white shadow-sm transition-colors group-active:bg-terracotta-hover">
                <Plus className="h-4 w-4" />
              </span>
              <span>New</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'scan', recipe: null })}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
                <FileImage className="h-4 w-4 text-herb" />
              </span>
              <span>Scan</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'url', recipe: null })}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
                <Globe className="h-4 w-4 text-terracotta" />
              </span>
              <span>URL</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'html', recipe: null })}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
                <FileCode className="h-4 w-4 text-herb" />
              </span>
              <span>HTML</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="m3-btn group flex flex-col items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-card-manila group-active:bg-[#DCE4F0]">
                <Settings className="h-4 w-4 text-ink-muted" />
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
          collections={collections}
          currentMember={currentMember}
          isOffline={isOffline}
          onClose={() => setEditorState({ open: false, mode: 'manual', recipe: null })}
          onSaved={async (savedId) => {
            setEditorState({ open: false, mode: 'manual', recipe: null });
            await loadCookbookData();
            setSelectedRecipeId(savedId);
          }}
          onOfflineSaved={handleOfflineRecipeSaved}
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

      <TimerBar
        timers={timers}
        onToggle={handleToggleTimer}
        onReset={handleResetTimer}
        onAddMinute={handleAddMinute}
        onDismiss={handleDismissTimer}
      />
    </div>
  );
}
