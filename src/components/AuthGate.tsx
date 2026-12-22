'use client';

import { useEffect, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { BookOpen, ChefHat, ExternalLink, KeyRound, LogOut, Sparkles } from 'lucide-react';
import { auth } from '@/lib/firebase-client';
import type { FamilyStatus } from '@/lib/types';

interface AuthGateProps {
  user: User | null;
  status: FamilyStatus | null;
  loadingStatus: boolean;
  onAuthenticatedStatus: (nextStatus: FamilyStatus) => void;
}

export function AuthGate({
  user,
  status,
  loadingStatus,
  onAuthenticatedStatus,
}: AuthGateProps) {
  const [authError, setAuthError] = useState<string>('');
  const [signingIn, setSigningIn] = useState(false);
  const [showOpenInBrowser, setShowOpenInBrowser] = useState(false);
  const [standaloneHref, setStandaloneHref] = useState('');

  const [cookbookName, setCookbookName] = useState('Family Table');
  const [newJoinCode, setNewJoinCode] = useState('');
  const [seedStarters, setSeedStarters] = useState(true);
  const [submittingSetup, setSubmittingSetup] = useState(false);

  const [enteredJoinCode, setEnteredJoinCode] = useState('');
  const [submittingJoin, setSubmittingJoin] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.hostname === '127.0.0.1') {
      url.hostname = 'localhost';
      window.location.replace(url.toString());
      return;
    }
    setStandaloneHref(url.toString());
    if (window.self !== window.top) {
      setShowOpenInBrowser(true);
    }
  }, []);

  const handleGoogleSignIn = async () => {
    if (typeof window !== 'undefined') {
      const standaloneUrl = new URL(window.location.href);
      if (standaloneUrl.hostname === '127.0.0.1') {
        standaloneUrl.hostname = 'localhost';
        window.location.replace(standaloneUrl.toString());
        return;
      }
      setStandaloneHref(standaloneUrl.toString());
    }

    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowOpenInBrowser(true);
      }
      setAuthError(
        code === 'auth/popup-closed-by-user'
          ? 'Sign-in window was closed before completing.'
          : 'Could not open Google sign-in here. Try opening the cookbook in a full browser tab.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleInitializeCookbook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError('');
    setSubmittingSetup(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/family/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cookbookName: cookbookName.trim() || 'Family Table',
          joinCode: newJoinCode.trim(),
          seedStarterRecipes: seedStarters,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not initialize cookbook.');
        return;
      }
      onAuthenticatedStatus(data as FamilyStatus);
    } catch {
      setFormError('Network error while setting up your family cookbook.');
    } finally {
      setSubmittingSetup(false);
    }
  };

  const handleJoinCookbook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError('');
    setSubmittingJoin(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/family/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ joinCode: enteredJoinCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Invalid join code.');
        return;
      }
      onAuthenticatedStatus(data as FamilyStatus);
    } catch {
      setFormError('Network error while checking your join code.');
    } finally {
      setSubmittingJoin(false);
    }
  };

  // Signed-out traditional 3x5 recipe box welcome
  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-6xl items-center px-5 py-12 sm:px-8">
        <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <div className="mb-4 inline-flex items-center gap-2 rounded-sm border border-paper-border bg-card-manila px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.16em] text-ink-muted shadow-sm">
              <BookOpen className="h-3.5 w-3.5 text-terracotta" />
              3×5 Family Recipe Box
            </div>

            <h1 className="font-serif text-4xl font-medium tracking-tight text-ink sm:text-5xl sm:leading-[1.1]">
              Every family recipe card, neat, searchable, and ready to cook.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
              Keep your family&apos;s classics in a private digital 3×5 recipe box—scale servings
              instantly, transcribe handwritten cards side-by-side, and cook with inline timers and
              Cook Mode.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                id="google-signin-btn"
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-3 rounded-[4px] bg-ink px-6 py-3.5 text-sm font-medium text-card-ivory shadow-card transition hover:bg-terracotta disabled:opacity-60"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.73 4.34-5.27 4.34-3.17 0-5.76-2.62-5.76-5.85s2.59-5.85 5.76-5.85c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.21 14.69 3.3 12.17 3.3 7.1 3.3 3 7.4 3 12.57s4.1 9.27 9.17 9.27c5.29 0 8.8-3.72 8.8-8.95 0-.6-.07-1.06-.15-1.79z"
                  />
                </svg>
                {signingIn ? 'Signing in…' : 'Sign in with Google'}
              </button>

              {showOpenInBrowser && standaloneHref && (
                <a
                  href={standaloneHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-[4px] border border-paper-border bg-card-ivory px-5 py-3.5 text-sm font-medium text-ink shadow-card transition hover:border-ink"
                >
                  Open in Browser to Sign In
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </div>

            {authError && (
              <p role="alert" className="mt-4 text-sm text-terracotta">
                {authError}
              </p>
            )}

            <dl className="mt-9 grid grid-cols-3 gap-4 border-t border-paper-border pt-5 text-sm">
              <div>
                <dt className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  Smart Scaling
                </dt>
                <dd className="mt-1 text-xs text-ink-muted">½×, 2×, or custom yield</dd>
              </div>
              <div>
                <dt className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  Card Scans
                </dt>
                <dd className="mt-1 text-xs text-ink-muted">Side-by-side transcription</dd>
              </div>
              <div>
                <dt className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  Cook Mode
                </dt>
                <dd className="mt-1 text-xs text-ink-muted">Wake lock &amp; step timers</dd>
              </div>
            </dl>
          </div>

          {/* Authentic 3x5 Sample Recipe Card Preview */}
          <div className="lg:col-span-6">
            <div className="index-card overflow-hidden shadow-stack">
              {/* Top blank header above crimson double rule */}
              <div className="index-card-header px-5 pb-3 pt-4">
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em] text-ink-subtle">
                  <span>FROM: GRANDMA ROSE</span>
                  <span>CARD NO. 001</span>
                </div>
                <p className="mt-1 font-serif text-2xl font-medium text-ink">
                  Cast-Iron Skillet Chicken Pot Pie
                </p>
              </div>

              {/* Pale-blue ruled card body */}
              <div className="index-card-ruled-compact grid gap-4 px-5 py-4 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <div className="card-photo-frame -rotate-1">
                    <div className="aspect-[4/3] overflow-hidden bg-paper-warm">
                      <img
                        src="/recipes/pot-pie.jpg"
                        alt="Homemade cast-iron skillet chicken pot pie"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-col justify-between text-sm leading-[28px] text-ink sm:col-span-7">
                  <div>
                    <p className="font-mono text-xs text-herb">
                      PREP: 25m · COOK: 40m · SERVES: 6
                    </p>
                    <p className="mt-1 text-ink-muted">
                      Flaky butter pastry baked straight over a velvety herb-and-chicken filling in
                      one cast-iron skillet.
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px] text-ink-subtle">
                    <span>#dinner</span>
                    <span>#comfort</span>
                    <span>#one-pan</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (loadingStatus || !status) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5">
        <div className="index-card px-8 py-6 text-center shadow-stack">
          <ChefHat className="mx-auto h-7 w-7 animate-bounce text-terracotta" />
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
            Opening recipe box…
          </p>
        </div>
      </main>
    );
  }

  // First-time family setup index card
  if (!status.initialized) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-12">
        <div className="index-card w-full overflow-hidden shadow-stack">
          <div className="index-card-header px-6 pb-4 pt-5 sm:px-8">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
                <Sparkles className="h-3.5 w-3.5" />
                First-Time Box Setup
              </span>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted hover:text-ink"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
            <h1 className="mt-2 font-serif text-3xl font-medium text-ink">
              Create your family recipe box
            </h1>
          </div>

          <div className="index-card-ruled px-6 py-6 sm:px-8">
            <p className="text-sm leading-relaxed text-ink-muted">
              Signed in as <span className="font-medium text-ink">{user.email}</span>. Pick a title
              and a shared family join code—anyone in your family with this code can sign in and add
              recipe cards.
            </p>

            <form onSubmit={handleInitializeCookbook} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="setup-cookbook-name"
                  className="block font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink-muted"
                >
                  Recipe Box Title
                </label>
                <input
                  id="setup-cookbook-name"
                  type="text"
                  required
                  maxLength={80}
                  value={cookbookName}
                  onChange={(e) => setCookbookName(e.target.value)}
                  placeholder="e.g., The Miller Family Table"
                  className="mt-1.5 w-full rounded-[4px] border border-paper-border bg-white/90 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-join-code"
                  className="block font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink-muted"
                >
                  Shared Family Join Code
                </label>
                <input
                  id="setup-join-code"
                  type="text"
                  required
                  minLength={4}
                  maxLength={40}
                  value={newJoinCode}
                  onChange={(e) => setNewJoinCode(e.target.value)}
                  placeholder="e.g., SUNDAY-DINNER-2026"
                  className="mt-1.5 w-full rounded-[4px] border border-paper-border bg-white/90 px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  Share this code with family members so they can join. Change it anytime in
                  Settings.
                </p>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-[4px] border border-paper-border bg-card-manila/60 p-3.5">
                <input
                  type="checkbox"
                  checked={seedStarters}
                  onChange={(e) => setSeedStarters(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-terracotta"
                />
                <span className="text-sm text-ink">
                  <span className="font-medium">Start with 4 sample recipe cards</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">
                    Try scaling, Cook Mode, timers, and divider tabs right away (easy to delete).
                  </span>
                </span>
              </label>

              {formError && (
                <p role="alert" className="text-sm text-terracotta">
                  {formError}
                </p>
              )}

              <button
                id="create-cookbook-submit"
                type="submit"
                disabled={submittingSetup}
                className="w-full rounded-[4px] bg-terracotta px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-white transition hover:bg-terracotta-hover disabled:opacity-60"
              >
                {submittingSetup ? 'Setting up recipe box…' : 'Open Our Recipe Box'}
              </button>
            </form>
          </div>
        </div>
      </main>
    );
  }

  // Existing cookbook — join card
  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
      <div className="index-card w-full overflow-hidden shadow-stack">
        <div className="index-card-header px-6 pb-4 pt-5 sm:px-8">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
              <KeyRound className="h-3.5 w-3.5" />
              Private Family Box
            </span>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted hover:text-ink"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-medium text-ink">
            Join {status.cookbookName}
          </h1>
        </div>

        <div className="index-card-ruled px-6 py-6 sm:px-8">
          <p className="text-sm leading-relaxed text-ink-muted">
            Signed in as <span className="font-medium text-ink">{user.email}</span>. Enter your
            family join code to open the recipe cards.
          </p>

          <form onSubmit={handleJoinCookbook} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="enter-join-code"
                className="block font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink-muted"
              >
                Family Join Code
              </label>
              <input
                id="enter-join-code"
                type="text"
                required
                value={enteredJoinCode}
                onChange={(e) => setEnteredJoinCode(e.target.value)}
                placeholder="Enter family code"
                className="mt-1.5 w-full rounded-[4px] border border-paper-border bg-white/90 px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle"
              />
            </div>

            {formError && (
              <p role="alert" className="text-sm text-terracotta">
                {formError}
              </p>
            )}

            <button
              id="join-cookbook-submit"
              type="submit"
              disabled={submittingJoin}
              className="w-full rounded-[4px] bg-terracotta px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-white transition hover:bg-terracotta-hover disabled:opacity-60"
            >
              {submittingJoin ? 'Checking code…' : 'Unlock Recipe Box'}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
