'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BookOpen,
  Clock,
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
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '@/lib/firebase-client';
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
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [familyStatus, setFamilyStatus] = useState<FamilyStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Live family data (attached ONLY when signed in AND verified family member)
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [collections, setCollections] = useState<RecipeCollection[]>([]);
  const [cookNotes, setCookNotes] = useState<CookNote[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [dataError, setDataError] = useState('');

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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setFamilyStatus(null);
        setRecipes([]);
        setCollections([]);
        setCookNotes([]);
        setMembers([]);
        setSelectedRecipeId(null);
        return;
      }

      setLoadingStatus(true);
      try {
        const token = await nextUser.getIdToken();
        const res = await fetch('/api/family/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const statusData = (await res.json()) as FamilyStatus;
          setFamilyStatus(statusData);
        } else {
          setFamilyStatus({ initialized: true, isMember: false, cookbookName: 'Family Table' });
        }
      } catch {
        setFamilyStatus({ initialized: true, isMember: false, cookbookName: 'Family Table' });
      } finally {
        setLoadingStatus(false);
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || !familyStatus?.isMember) return;

    const unsubs: Unsubscribe[] = [];
    setDataError('');

    unsubs.push(
      onSnapshot(
        query(collection(db, 'recipes'), orderBy('updatedAt', 'desc')),
        (snap) => {
          setRecipes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Recipe, 'id'>) })));
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'recipes');
          } catch {
            setDataError('Could not load recipes right now.');
          }
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'collections'), orderBy('createdAt', 'asc')),
        (snap) => {
          setCollections(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RecipeCollection, 'id'>) }))
          );
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'collections');
          } catch {
            // Non-blocking
          }
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'cookNotes'), orderBy('createdAt', 'desc')),
        (snap) => {
          setCookNotes(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CookNote, 'id'>) }))
          );
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'cookNotes');
          } catch {
            // Non-blocking
          }
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'familyMembers'), orderBy('joinedAt', 'asc')),
        (snap) => {
          setMembers(snap.docs.map((d) => d.data() as FamilyMember));
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'familyMembers');
          } catch {
            // Non-blocking
          }
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, familyStatus?.isMember]);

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
    try {
      await deleteDoc(doc(db, 'recipes', recipe.id));
      if (selectedRecipeId === recipe.id) {
        setSelectedRecipeId(null);
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `recipes/${recipe.id}`);
      } catch {
        setDataError('Could not delete recipe.');
      }
    }
  };

  const toggleIngredientFilter = (ing: string) => {
    setSelectedIngredients((prev) =>
      prev.includes(ing) ? prev.filter((i) => i !== ing) : [...prev, ing]
    );
  };

  if (!authReady) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
          Opening recipe box…
        </p>
      </main>
    );
  }

  if (!user || !familyStatus?.isMember || !familyStatus.member) {
    return (
      <AuthGate
        user={user}
        status={familyStatus}
        loadingStatus={loadingStatus}
        onAuthenticatedStatus={(next) => setFamilyStatus(next)}
      />
    );
  }

  const currentMember = familyStatus.member;

  return (
    <div className="min-h-screen text-ink">
      {/* Sticky Recipe Box Header */}
      <header className="no-print sticky top-0 z-30 border-b-2 border-card-red/45 bg-card-ivory/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setSelectedRecipeId(null)}
            className="flex items-center gap-3 text-left"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-paper-border bg-card-manila text-terracotta shadow-sm">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <span className="block font-serif text-xl font-medium leading-none text-ink">
                {familyStatus.cookbookName}
              </span>
              <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-subtle">
                {recipes.length} {recipes.length === 1 ? 'Recipe Card' : 'Recipe Cards'}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              id="add-recipe-btn"
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'manual', recipe: null })}
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-terracotta px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-[0.08em] text-white shadow-card transition hover:bg-terracotta-hover"
            >
              <Plus className="h-4 w-4" />
              <span>New Card</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'scan', recipe: null })}
              title="Transcribe a handwritten recipe card scan"
              className="hidden items-center gap-1.5 rounded-[4px] border border-paper-border bg-card-manila/70 px-3 py-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-ink transition hover:border-ink md:inline-flex"
            >
              <FileImage className="h-3.5 w-3.5 text-herb" />
              <span>Scan Card</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'url', recipe: null })}
              title="Import from a recipe website URL"
              className="hidden items-center gap-1.5 rounded-[4px] border border-paper-border bg-card-manila/70 px-3 py-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-ink transition hover:border-ink md:inline-flex"
            >
              <Globe className="h-3.5 w-3.5 text-terracotta" />
              <span>URL</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'html', recipe: null })}
              title="Import from an HTML file or pasted HTML"
              className="hidden items-center gap-1.5 rounded-[4px] border border-paper-border bg-card-manila/70 px-3 py-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-ink transition hover:border-ink lg:inline-flex"
            >
              <FileCode className="h-3.5 w-3.5 text-herb" />
              <span>HTML</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Family settings and export"
              title="Settings, join code & export"
              className="rounded-[4px] border border-paper-border bg-card-ivory p-2 text-ink-muted transition hover:border-ink hover:text-ink"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => signOut(auth)}
              aria-label="Sign out"
              title={`Signed in as ${currentMember.displayName} — Sign out`}
              className="rounded-[4px] border border-paper-border bg-card-ivory p-2 text-ink-muted transition hover:border-ink hover:text-ink"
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
          onBack={() => setSelectedRecipeId(null)}
          onEdit={(r) => setEditorState({ open: true, mode: 'manual', recipe: r })}
          onDelete={handleDeleteRecipe}
          onStartTimer={handleStartTimer}
        />
      ) : (
        <main className="mx-auto max-w-6xl px-4 pb-24 pt-7 sm:px-6">
          {dataError && (
            <div
              role="alert"
              className="index-card mb-6 border-terracotta/50 bg-terracotta-soft px-4 py-3 text-sm text-terracotta"
            >
              {dataError}
            </div>
          )}

          {/* Recipe-Box Search & Filter Card */}
          <section aria-label="Search and filter recipes" className="space-y-4">
            <div className="index-card p-3 sm:p-3.5">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                  <input
                    id="cookbook-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search recipe cards by title, ingredient, tag, or who it's from…"
                    className="w-full rounded-[4px] border border-paper-border bg-white py-2.5 pl-10 pr-4 text-sm text-ink placeholder:text-ink-subtle"
                  />
                </div>

                <div className="flex items-center gap-2">
                  {availableSources.length > 0 && (
                    <select
                      aria-label="Filter by source"
                      value={activeSource}
                      onChange={(e) => setActiveSource(e.target.value)}
                      className="rounded-[4px] border border-paper-border bg-card-manila/60 px-3 py-2.5 font-mono text-xs text-ink"
                    >
                      <option value="all">FROM: EVERYONE</option>
                      {availableSources.map((src) => (
                        <option key={src} value={src}>
                          FROM: {src.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => setIngredientFilterOpen((v) => !v)}
                    className={`inline-flex items-center gap-2 rounded-[4px] border px-3.5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.06em] transition ${
                      ingredientFilterOpen || selectedIngredients.length > 0
                        ? 'border-herb bg-herb-soft text-herb'
                        : 'border-paper-border bg-card-manila/60 text-ink hover:border-ink'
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

              {/* Expandable Ingredient-Based Filter */}
              {ingredientFilterOpen && (
                <div className="mt-3 border-t border-paper-border pt-3">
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
                        className="rounded-[4px] border border-paper-border bg-white px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-subtle"
                      />
                      {selectedIngredients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedIngredients([])}
                          className="font-mono text-xs font-bold text-terracotta hover:underline"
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
                          className={`rounded-[3px] px-2.5 py-1 font-mono text-xs transition ${
                            active
                              ? 'bg-herb text-white'
                              : 'border border-paper-border bg-paper/50 text-ink-muted hover:border-ink hover:text-ink'
                          }`}
                        >
                          {name}{' '}
                          <span className={active ? 'text-white/75' : 'text-ink-subtle'}>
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

              {/* Active Ingredient Filter Pills */}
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
                      className="inline-flex items-center gap-1 rounded-[3px] bg-herb px-2.5 py-0.5 font-mono text-xs text-white"
                    >
                      {ing}
                      <X className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Manila Index Box Divider Tabs */}
            <div className="border-b-2 border-[#CBBDA0] pt-1">
              <div className="flex items-end gap-1.5 overflow-x-auto px-1">
                <button
                  type="button"
                  onClick={() => setActiveCollectionId('all')}
                  className={`divider-tab shrink-0 px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] ${
                    activeCollectionId === 'all'
                      ? 'divider-tab-active -mb-[2px] pb-2.5 text-terracotta'
                      : ''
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
                      className={`divider-tab shrink-0 px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] ${
                        activeCollectionId === col.id
                          ? 'divider-tab-active -mb-[2px] pb-2.5 text-terracotta'
                          : ''
                      }`}
                    >
                      {col.name} ({count})
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="mb-1 ml-1 shrink-0 rounded-[4px] border border-dashed border-[#BCAE92] px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted transition hover:border-ink hover:text-ink"
                >
                  + Divider Tab
                </button>
              </div>
            </div>
          </section>

          {/* 3x5 Index Card Grid */}
          {filteredRecipes.length === 0 ? (
            <div className="index-card mt-10 overflow-hidden shadow-stack">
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
                    ? 'Write your first 3×5 recipe card manually, scan a handwritten card to transcribe, or import from a website.'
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
                      className="rounded-[4px] border border-paper-border bg-card-ivory px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-ink hover:border-ink"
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
                        className="rounded-[4px] bg-terracotta px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white hover:bg-terracotta-hover"
                      >
                        Write First Card
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({ open: true, mode: 'scan', recipe: null })
                        }
                        className="rounded-[4px] border border-paper-border bg-card-manila px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-ink hover:border-ink"
                      >
                        Scan a Card
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <section
              aria-label="Family recipe cards"
              className="mt-6 grid gap-6 md:grid-cols-2"
            >
              {filteredRecipes.map((recipe, idx) => {
                const totalMins = (recipe.prepMinutes || 0) + (recipe.cookMinutes || 0);
                const cardNo = String(idx + 1).padStart(3, '0');
                const topIngredients = (recipe.ingredientKeys || []).slice(0, 4);

                return (
                  <article
                    key={recipe.id}
                    onClick={() => setSelectedRecipeId(recipe.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRecipeId(recipe.id);
                      }
                    }}
                    className="index-card group flex cursor-pointer flex-col overflow-hidden transition duration-200 hover:-translate-y-1 hover:shadow-card-hover"
                  >
                    {/* Classic unruled top header strip above crimson double rule */}
                    <div className="index-card-header px-5 pb-3 pt-3.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
                        <span className="truncate text-herb font-bold">
                          FROM: {recipe.sourceName || 'FAMILY KITCHEN'}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          {recipe.scanMediaIds.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-herb/30 bg-herb-soft px-1.5 py-0.5 text-[10px] font-bold text-herb">
                              <FileImage className="h-2.5 w-2.5" />
                              SCAN
                            </span>
                          )}
                          <span>NO. {cardNo}</span>
                        </div>
                      </div>

                      <h2 className="mt-1 line-clamp-1 font-serif text-2xl font-medium text-ink transition group-hover:text-terracotta">
                        {recipe.title}
                      </h2>
                    </div>

                    {/* Pale-blue ruled 3x5 note card body */}
                    <div className="index-card-ruled-compact flex flex-1 flex-col justify-between px-5 pb-4 pt-3.5">
                      <div className="flex items-start gap-4">
                        <div className="min-w-0 flex-1">
                          {/* Typewriter time & yield line */}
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

                        {/* Clipped Polaroid/Snapshot Dish Photo */}
                        {(recipe.heroImageUrl || recipe.heroMediaId) && (
                          <div className="card-photo-frame w-28 shrink-0 rotate-1 transition duration-200 group-hover:rotate-0 sm:w-32">
                            <div className="aspect-[4/3] overflow-hidden bg-paper-warm">
                              <MediaImage
                                mediaId={recipe.heroMediaId || undefined}
                                imageUrl={recipe.heroImageUrl || undefined}
                                alt={recipe.title}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Bottom ruled line: Tags & Open cue */}
                      <div className="mt-3 flex items-center justify-between gap-2 pt-1 font-mono text-[11px] text-ink-subtle">
                        <div className="flex flex-wrap gap-x-2 gap-y-0.5 truncate">
                          {recipe.tags.slice(0, 3).map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </div>
                        <span className="shrink-0 font-bold uppercase tracking-wider text-terracotta opacity-80 transition group-hover:opacity-100">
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

      {/* Modals */}
      {editorState.open && (
        <RecipeEditorModal
          mode={editorState.mode}
          existingRecipe={editorState.recipe}
          collections={collections}
          user={user}
          currentMember={currentMember}
          onClose={() => setEditorState({ open: false, mode: 'manual', recipe: null })}
          onSaved={(savedId) => {
            setEditorState({ open: false, mode: 'manual', recipe: null });
            setSelectedRecipeId(savedId);
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          user={user}
          status={familyStatus}
          members={members}
          recipes={recipes}
          collections={collections}
          cookNotes={cookNotes}
          onUpdatedStatus={(partial) =>
            setFamilyStatus((prev) => (prev ? { ...prev, ...partial } : prev))
          }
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
