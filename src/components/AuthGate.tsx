'use client';

import { useEffect, useState } from 'react';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import {
  BookOpen,
  Check,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Loader2,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { FamilyStatus } from '@/lib/types';

interface AuthGateProps {
  status: FamilyStatus;
  onAuthenticated: (nextStatus: FamilyStatus) => void;
}

function defaultDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'This Device';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac';
  if (/Android/i.test(ua)) return 'Android Device';
  if (/Windows/i.test(ua)) return 'Windows PC';
  return 'This Device';
}

export function AuthGate({ status, onAuthenticated }: AuthGateProps) {
  const [webAuthnSupported, setWebAuthnSupported] = useState(true);
  const [isEmbedded, setIsEmbedded] = useState(false);
  const [standaloneHref, setStandaloneHref] = useState('');

  // Mode when already initialized: 'signin' vs 'join'
  const [tab, setTab] = useState<'signin' | 'join'>('signin');

  // First-time setup fields
  const [founderName, setFounderName] = useState('');
  const [cookbookName, setCookbookName] = useState(status.cookbookName || 'Family Table');
  const [setupJoinCode, setSetupJoinCode] = useState('');
  const [seedStarters, setSeedStarters] = useState(true);

  // Join existing box fields
  const [memberName, setMemberName] = useState('');
  const [enteredJoinCode, setEnteredJoinCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setWebAuthnSupported(browserSupportsWebAuthn());
    if (typeof window !== 'undefined') {
      setStandaloneHref(window.location.href);
      if (window.self !== window.top) {
        setIsEmbedded(true);
      }
    }
  }, []);

  const formatWebAuthnError = (err: unknown, fallback: string): string => {
    if (err instanceof Error) {
      if (err.name === 'NotAllowedError') {
        return 'Passkey prompt was cancelled or timed out. Tap the button to try again.';
      }
      if (err.name === 'InvalidStateError') {
        return 'A passkey for this device already exists. Try signing in with your passkey instead.';
      }
      if (err.message) return err.message;
    }
    return fallback;
  };

  const handlePasskeySignIn = async () => {
    setError('');
    setBusy(true);
    try {
      const optRes = await fetch('/api/auth/passkey/login/options', { method: 'POST' });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setError(optData.error || 'Could not start passkey sign-in.');
        return;
      }

      const assertion = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: assertion,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(verifyData.error || 'Passkey sign-in failed.');
        return;
      }

      onAuthenticated(verifyData as FamilyStatus);
    } catch (err) {
      setError(formatWebAuthnError(err, 'Could not complete passkey sign-in.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSetupWithPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const optRes = await fetch('/api/auth/passkey/register/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'setup',
          displayName: founderName.trim(),
          cookbookName: cookbookName.trim() || 'Family Table',
          joinCode: setupJoinCode.trim(),
          seedStarterRecipes: seedStarters,
          label: defaultDeviceLabel(),
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setError(optData.error || 'Could not start passkey setup.');
        return;
      }

      const attestation = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: attestation,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(verifyData.error || 'Could not finish setting up recipe box.');
        return;
      }

      onAuthenticated(verifyData as FamilyStatus);
    } catch (err) {
      setError(formatWebAuthnError(err, 'Could not register your passkey.'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinWithPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const optRes = await fetch('/api/auth/passkey/register/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'join',
          displayName: memberName.trim(),
          joinCode: enteredJoinCode.trim(),
          label: defaultDeviceLabel(),
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setError(optData.error || 'Could not verify family join code.');
        return;
      }

      const attestation = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: attestation,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(verifyData.error || 'Could not finish joining the recipe box.');
        return;
      }

      onAuthenticated(verifyData as FamilyStatus);
    } catch (err) {
      setError(formatWebAuthnError(err, 'Could not create your passkey.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="animate-view-enter mx-auto flex min-h-screen max-w-6xl items-center px-5 py-12 sm:px-8">
      <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left: Material 3 × 3x5 Auth Card */}
        <div className="lg:col-span-6">
          <div className="mb-4 inline-flex items-center gap-2.5 rounded-full bg-m3-primary-container px-4 py-1.5 text-xs font-bold text-m3-on-primary-container shadow-sm">
            <span className="m3-shape-scallop flex h-6 w-6 items-center justify-center bg-m3-primary text-white">
              <BookOpen className="h-3.5 w-3.5" />
            </span>
            3×5 Family Recipe Box
          </div>

          <h1 className="m3-display text-4xl text-ink sm:text-5xl">
            {status.initialized
              ? status.cookbookName
              : 'Every family recipe card, neat and ready to cook.'}
          </h1>

          {!webAuthnSupported && (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-m3-error/25 bg-m3-error-container px-4 py-3 text-sm font-medium text-m3-on-error-container"
            >
              This browser does not support Passkeys (WebAuthn). Please open this site in Safari,
              Chrome, Edge, or Firefox on a passkey-capable device.
            </div>
          )}

          {isEmbedded && standaloneHref && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-paper-border bg-white px-4 py-3 text-xs text-ink shadow-card">
              <span>Passkeys work best in a direct browser tab.</span>
              <a
                href={standaloneHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-m3-primary hover:underline"
              >
                Open in Browser <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {/* Setup Card (first-time initialization) */}
          {!status.initialized ? (
            <div className="index-card animate-card-enter mt-6 overflow-hidden !rounded-[32px] shadow-stack">
              <div className="index-card-header px-6 pb-4 pt-5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-m3-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  First-Time Setup · Passkey Protected
                </span>
                <p className="m3-headline mt-1 text-xl text-ink">
                  Start your private family recipe box
                </p>
              </div>

              <form onSubmit={handleSetupWithPasskey} className="index-card-ruled space-y-4 px-6 py-5">
                <div>
                  <label
                    htmlFor="setup-founder-name"
                    className="block text-xs font-medium text-ink-muted"
                  >
                    Your Name
                  </label>
                  <input
                    id="setup-founder-name"
                    type="text"
                    required
                    maxLength={100}
                    value={founderName}
                    onChange={(e) => setFounderName(e.target.value)}
                    placeholder="e.g., Landon, Mom, Grandma Rose"
                    className="m3-input mt-1 w-full px-4 py-2.5 text-sm text-ink placeholder:text-ink-subtle"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="setup-cookbook-name"
                      className="block text-xs font-medium text-ink-muted"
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
                      placeholder="Family Table"
                      className="m3-input mt-1 w-full px-4 py-2.5 text-sm text-ink placeholder:text-ink-subtle"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-join-code"
                      className="block text-xs font-medium text-ink-muted"
                    >
                      Family Join Code
                    </label>
                    <input
                      id="setup-join-code"
                      type="text"
                      required
                      minLength={4}
                      maxLength={40}
                      value={setupJoinCode}
                      onChange={(e) => setSetupJoinCode(e.target.value)}
                      placeholder="SUNDAY-DINNER"
                      className="m3-input mt-1 w-full px-4 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-m3-surface-container p-3.5">
                  <input
                    type="checkbox"
                    checked={seedStarters}
                    onChange={(e) => setSeedStarters(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-m3-primary"
                  />
                  <span className="text-xs text-ink">
                    <strong className="block font-semibold">Include 4 starter recipe cards</strong>
                    <span className="text-ink-muted">
                      Test scaling, timers, and Cook Mode right away (easy to delete later).
                    </span>
                  </span>
                </label>

                {error && (
                  <p role="alert" className="text-sm font-medium text-m3-error">
                    {error}
                  </p>
                )}

                <button
                  id="setup-passkey-btn"
                  type="submit"
                  disabled={busy || !webAuthnSupported}
                  className="m3-btn inline-flex w-full items-center justify-center gap-2 rounded-full bg-m3-primary px-6 py-3.5 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-editorial disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating Passkey…
                    </>
                  ) : (
                    <>
                      <Fingerprint className="h-4 w-4" />
                      Create Passkey &amp; Open Box
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            /* Returning Member Sign-In OR New Family Member Join Card */
            <div className="mt-6">
              {/* Official Material 3 Expressive Connected Button Group */}
              <div className="m3-connected-group mb-3.5" role="tablist" aria-label="Sign in or join">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'signin'}
                  onClick={() => {
                    setTab('signin');
                    setError('');
                  }}
                  className={`m3-connected-btn inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium ${
                    tab === 'signin'
                      ? 'm3-connected-btn-active-tonal m3-pill-select'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  {tab === 'signin' ? (
                    <Check className="h-4 w-4 animate-check-pop" />
                  ) : (
                    <Fingerprint className="h-4 w-4" />
                  )}
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'join'}
                  onClick={() => {
                    setTab('join');
                    setError('');
                  }}
                  className={`m3-connected-btn inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium ${
                    tab === 'join'
                      ? 'm3-connected-btn-active-tonal m3-pill-select'
                      : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                  }`}
                >
                  {tab === 'join' ? (
                    <Check className="h-4 w-4 animate-check-pop" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  Join with Code
                </button>
              </div>

              <div
                key={tab}
                className="index-card animate-card-enter overflow-hidden !rounded-[24px] shadow-stack"
              >
                {tab === 'signin' ? (
                  <>
                    <div className="index-card-header px-6 pb-4 pt-5">
                      <span className="text-xs font-semibold text-m3-primary">
                        Passkey Sign-In · No password needed
                      </span>
                      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">
                        Unlock your family recipe cards
                      </p>
                    </div>
                    <div className="index-card-ruled space-y-5 px-6 py-6">
                      <p className="text-sm leading-relaxed text-ink-muted">
                        Use Touch ID, Face ID, Windows Hello, or your saved passkey to open{' '}
                        <span className="font-semibold text-ink">{status.cookbookName}</span>.
                      </p>

                      {error && (
                        <p role="alert" className="text-sm font-medium text-m3-error">
                          {error}
                        </p>
                      )}

                      <button
                        id="passkey-signin-btn"
                        type="button"
                        onClick={handlePasskeySignIn}
                        disabled={busy || !webAuthnSupported}
                        className="m3-btn inline-flex w-full items-center justify-center gap-2.5 rounded-full bg-m3-primary px-6 py-3.5 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-editorial disabled:opacity-60"
                      >
                        {busy ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Checking Passkey…
                          </>
                        ) : (
                          <>
                            <Fingerprint className="h-5 w-5" />
                            Sign in with Passkey
                          </>
                        )}
                      </button>

                      <p className="text-xs text-ink-muted">
                        First time on this device? Switch to{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setTab('join');
                            setError('');
                          }}
                          className="font-semibold text-m3-primary hover:underline"
                        >
                          Join with Code
                        </button>{' '}
                        to create a passkey using your shared family join code.
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="index-card-header px-6 pb-4 pt-5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-m3-primary">
                        <KeyRound className="h-3.5 w-3.5" />
                        Join {status.cookbookName}
                      </span>
                      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">
                        Register a passkey with your family code
                      </p>
                    </div>
                    <form onSubmit={handleJoinWithPasskey} className="index-card-ruled space-y-4 px-6 py-5">
                      <div>
                        <label
                          htmlFor="join-member-name"
                          className="block text-xs font-medium text-ink-muted"
                        >
                          Your Name
                        </label>
                        <input
                          id="join-member-name"
                          type="text"
                          required
                          maxLength={100}
                          value={memberName}
                          onChange={(e) => setMemberName(e.target.value)}
                          placeholder="e.g., Mom, Uncle Joe, Sarah"
                          className="m3-input mt-1 w-full px-4 py-2.5 text-sm text-ink placeholder:text-ink-subtle"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="join-family-code"
                          className="block text-xs font-medium text-ink-muted"
                        >
                          Family Join Code
                        </label>
                        <input
                          id="join-family-code"
                          type="text"
                          required
                          value={enteredJoinCode}
                          onChange={(e) => setEnteredJoinCode(e.target.value)}
                          placeholder="Enter shared family code"
                          className="m3-input mt-1 w-full px-4 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle"
                        />
                      </div>

                      {error && (
                        <p role="alert" className="text-sm font-medium text-m3-error">
                          {error}
                        </p>
                      )}

                      <button
                        id="join-passkey-btn"
                        type="submit"
                        disabled={busy || !webAuthnSupported}
                        className="m3-btn inline-flex w-full items-center justify-center gap-2 rounded-full bg-m3-primary px-6 py-3.5 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover hover:shadow-editorial disabled:opacity-60"
                      >
                        {busy ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Creating Passkey…
                          </>
                        ) : (
                          <>
                            <Fingerprint className="h-5 w-5" />
                            Create Passkey &amp; Join
                          </>
                        )}
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Sample Material 3 × 3x5 Recipe Card Preview */}
        <div className="lg:col-span-6">
          <div
            style={{ animationDelay: '90ms' }}
            className="index-card m3-card-elevate animate-card-enter overflow-hidden !rounded-[24px] shadow-stack transition-transform duration-300 ease-m3-emphasized hover:-translate-y-1"
          >
            <div className="index-card-header px-6 pb-3.5 pt-5">
              <div className="flex items-center justify-between text-xs text-ink-subtle">
                <span className="font-medium text-m3-primary">From Grandma Rose</span>
                <span className="font-mono text-[11px]">#001</span>
              </div>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight text-ink">
                Cast-Iron Skillet Chicken Pot Pie
              </p>
            </div>

            <div className="index-card-ruled-compact grid gap-4 px-6 py-5 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <div className="card-photo-frame overflow-hidden">
                  <div className="aspect-[4/3] overflow-hidden rounded-[10px] bg-paper-warm">
                    <img
                      src="/recipes/pot-pie.jpg"
                      alt="Homemade cast-iron skillet chicken pot pie"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>
              <div className="flex flex-col justify-between text-sm leading-[28px] text-ink sm:col-span-7">
                <div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[11px] font-medium text-ink">
                    <span className="rounded-lg bg-m3-surface-container px-2 py-0.5">Prep 25m</span>
                    <span className="rounded-lg bg-m3-surface-container px-2 py-0.5">Cook 40m</span>
                    <span className="rounded-lg bg-herb-soft px-2 py-0.5 text-herb">Serves 6</span>
                  </div>
                  <p className="mt-2 text-ink-muted">
                    Flaky butter pastry baked straight over a velvety herb-and-chicken filling in
                    one cast-iron skillet.
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-ink-muted">
                  <span className="rounded-md bg-m3-surface-container-low px-2 py-0.5">#dinner</span>
                  <span className="rounded-md bg-m3-surface-container-low px-2 py-0.5">#comfort</span>
                  <span className="rounded-md bg-m3-surface-container-low px-2 py-0.5">#one-pan</span>
                </div>
              </div>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-3 gap-3 text-sm">
            <div className="rounded-2xl border border-paper-border bg-white p-3.5 shadow-card">
              <dt className="text-xs font-semibold text-m3-primary">Passkey Auth</dt>
              <dd className="mt-1 text-xs text-ink-muted">Touch ID, Face ID, or key</dd>
            </div>
            <div className="rounded-2xl border border-paper-border bg-white p-3.5 shadow-card">
              <dt className="text-xs font-semibold text-m3-primary">4 Ways to Add</dt>
              <dd className="mt-1 text-xs text-ink-muted">Manual, scan, URL, or HTML</dd>
            </div>
            <div className="rounded-2xl border border-paper-border bg-white p-3.5 shadow-card">
              <dt className="text-xs font-semibold text-herb">Offline Ready</dt>
              <dd className="mt-1 text-xs text-ink-muted">Works on iPhone &amp; iPad</dd>
            </div>
          </dl>
        </div>
      </div>
    </main>
  );
}
