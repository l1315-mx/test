'use client';

import { useEffect, useRef, useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import {
  Check,
  CloudDownload,
  Copy,
  Download,
  Fingerprint,
  FolderPlus,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { exportCookbookJson, exportCookbookMarkdown } from '@/lib/export-cookbook';
import {
  countOfflineMedia,
  prefetchAllMediaForOffline,
} from '@/lib/offline-store';
import type {
  CookNote,
  FamilyMember,
  FamilyStatus,
  PasskeyInfo,
  Recipe,
  RecipeCollection,
} from '@/lib/types';

interface SettingsModalProps {
  status: FamilyStatus;
  members: FamilyMember[];
  recipes: Recipe[];
  collections: RecipeCollection[];
  cookNotes: CookNote[];
  isOffline: boolean;
  lastSyncedAt: string | null;
  pendingSyncCount: number;
  onSyncNow: () => Promise<void>;
  onUpdatedStatus: (partial: Partial<FamilyStatus>) => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  status,
  members,
  recipes,
  collections,
  cookNotes,
  isOffline,
  lastSyncedAt,
  pendingSyncCount,
  onSyncNow,
  onUpdatedStatus,
  onRefresh,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useModalBehavior(dialogRef, onClose);

  const [cookbookName, setCookbookName] = useState(status.cookbookName);
  const [joinCode, setJoinCode] = useState(status.joinCode || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  // Collections manager state
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [savingCol, setSavingCol] = useState(false);
  const [autoTagging, setAutoTagging] = useState(false);
  const [createCategoryTabs, setCreateCategoryTabs] = useState(false);
  const [autoTagMessage, setAutoTagMessage] = useState('');

  // Passkey device management
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>(status.passkeys || []);
  const [deviceLabel, setDeviceLabel] = useState('');
  const [addingPasskey, setAddingPasskey] = useState(false);
  const [passkeyMessage, setPasskeyMessage] = useState('');

  // Offline prefetch state
  const [cachedMediaCount, setCachedMediaCount] = useState<number>(0);
  const [prefetching, setPrefetching] = useState(false);
  const [prefetchProgress, setPrefetchProgress] = useState('');
  const [syncingNow, setSyncingNow] = useState(false);

  // Gemini AI Recipe Card Reader settings
  const [aiApiKey, setAiApiKey] = useState('');
  const [savingAi, setSavingAi] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    let cancelled = false;
    countOfflineMedia()
      .then((count) => {
        if (!cancelled) setCachedMediaCount(count);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handlePrefetchMedia = async () => {
    setPrefetching(true);
    setPrefetchProgress('Checking photos & scans…');
    try {
      const result = await prefetchAllMediaForOffline(
        recipes,
        cookNotes,
        (done, total) => {
          setPrefetchProgress(
            total === 0
              ? 'All starter photos & recipe cards are already cached offline!'
              : `Saving ${done} of ${total} photos & scans…`
          );
        }
      );
      const count = await countOfflineMedia();
      setCachedMediaCount(count);
      setPrefetchProgress(
        result.total === 0
          ? 'All starter photos & recipe cards are ready offline!'
          : `Saved all ${result.total} uploaded photos & scans for offline use.`
      );
    } catch {
      setPrefetchProgress('Could not download some images while offline.');
    } finally {
      setPrefetching(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    setSettingsSaved(false);
    setSavingSettings(true);
    try {
      const res = await fetch('/api/family/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cookbookName: cookbookName.trim(),
          joinCode: joinCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSettingsError(data.error || 'Could not update settings.');
        return;
      }
      onUpdatedStatus({
        cookbookName: data.cookbookName,
        joinCode: data.joinCode,
      });
      setSettingsSaved(true);
    } catch {
      setSettingsError('Network error while saving settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiError('');
    setAiMessage('');
    if (!aiApiKey.trim()) {
      setAiError('Paste an API key to connect Cloud Vision AI.');
      return;
    }
    setSavingAi(true);
    try {
      const res = await fetch('/api/family/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiProvider: 'gemini',
          aiApiKey: aiApiKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Could not save Gemini settings.');
        return;
      }
      onUpdatedStatus({
        aiProvider: data.aiProvider,
        aiConfigured: data.aiConfigured,
        aiKeyHint: data.aiKeyHint,
      });
      setAiApiKey('');
      setAiMessage('Google Gemini AI connected for the whole family!');
    } catch {
      setAiError('Network error while saving AI settings.');
    } finally {
      setSavingAi(false);
    }
  };

  const handleClearAiConfig = async () => {
    setAiError('');
    setAiMessage('');
    setSavingAi(true);
    try {
      const res = await fetch('/api/family/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearAiKey: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Could not remove AI key.');
        return;
      }
      onUpdatedStatus({
        aiProvider: '',
        aiConfigured: false,
        aiKeyHint: '',
      });
      setAiMessage('Cloud AI key removed. On-device ML OCR remains active.');
    } catch {
      setAiError('Network error while removing AI key.');
    } finally {
      setSavingAi(false);
    }
  };

  const handleCopyCode = async () => {
    if (!joinCode) return;
    try {
      await navigator.clipboard.writeText(joinCode);
      setCopiedCode(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleAddPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    setPasskeyMessage('');
    setAddingPasskey(true);
    try {
      const optRes = await fetch('/api/auth/passkey/register/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'add',
          label: deviceLabel.trim() || 'Additional Device',
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setSettingsError(optData.error || 'Could not start passkey registration.');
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
        setSettingsError(verifyData.error || 'Could not save new passkey.');
        return;
      }

      const updated = (verifyData.passkeys || []) as PasskeyInfo[];
      setPasskeys(updated);
      onUpdatedStatus({ passkeys: updated });
      setDeviceLabel('');
      setPasskeyMessage('New passkey added to your profile.');
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setSettingsError('Passkey creation was cancelled.');
      } else {
        setSettingsError(err instanceof Error ? err.message : 'Could not add passkey.');
      }
    } finally {
      setAddingPasskey(false);
    }
  };

  const handleRemovePasskey = async (pk: PasskeyInfo) => {
    if (!window.confirm(`Remove passkey "${pk.label}"?`)) return;
    setSettingsError('');
    setPasskeyMessage('');
    try {
      const res = await fetch(`/api/auth/passkey/${encodeURIComponent(pk.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setSettingsError(data.error || 'Could not remove passkey.');
        return;
      }
      const updated = (data.passkeys || []) as PasskeyInfo[];
      setPasskeys(updated);
      onUpdatedStatus({ passkeys: updated });
    } catch {
      setSettingsError('Network error while removing passkey.');
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newColName.trim().slice(0, 60);
    if (!cleanName) return;
    setSavingCol(true);
    try {
      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          description: newColDesc.trim().slice(0, 200),
        }),
      });
      if (!res.ok) {
        setSettingsError('Could not create divider tab.');
        return;
      }
      setNewColName('');
      setNewColDesc('');
      await onRefresh();
    } catch {
      setSettingsError('Could not create divider tab.');
    } finally {
      setSavingCol(false);
    }
  };

  const handleDeleteCollection = async (col: RecipeCollection) => {
    if (!window.confirm(`Remove the "${col.name}" divider tab? Recipes themselves will be kept.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/collections/${encodeURIComponent(col.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setSettingsError('Could not remove divider tab.');
        return;
      }
      await onRefresh();
    } catch {
      setSettingsError('Could not remove divider tab.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Family cookbook settings"
      className="no-print animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 sm:backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        className="index-card animate-modal-enter flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden !rounded-[32px] shadow-2xl"
      >
        <header className="index-card-header flex items-center justify-between px-6 py-4">
          <div>
            <span className="block text-xs font-bold text-m3-primary">
              Recipe box administration
            </span>
            <h2 className="m3-display text-xl text-ink sm:text-2xl">
              Family Settings, Passkeys &amp; Export
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="m3-btn rounded-full p-2 text-ink-muted hover:bg-m3-surface-container-high hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          {settingsError && (
            <p
              role="alert"
              className="rounded-2xl border border-m3-error/25 bg-m3-error-container px-4 py-3 text-sm font-medium text-m3-on-error-container"
            >
              {settingsError}
            </p>
          )}

          {/* Cookbook Title & Join Code */}
          <section>
            <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
              <KeyRound className="h-4 w-4" />
              Recipe Box &amp; Family Join Code
            </div>

            <form onSubmit={handleSaveSettings} className="mt-3 space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-muted">Recipe Box Name</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={cookbookName}
                  onChange={(e) => setCookbookName(e.target.value)}
                  className="m3-input mt-1 w-full px-3.5 py-2.5 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Shared Family Join Code
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    required
                    minLength={4}
                    maxLength={40}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    className="m3-input flex-1 px-3.5 py-2.5 font-mono text-sm text-ink"
                  />
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-secondary-container px-4 py-2 text-xs font-semibold text-m3-on-secondary-container"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-herb" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Share this code with relatives so they can register a passkey and join.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="m3-btn rounded-full bg-m3-primary px-5 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-60"
                >
                  {savingSettings ? 'Saving…' : 'Save Settings'}
                </button>
                {settingsSaved && (
                  <span className="text-xs font-semibold text-herb">Saved!</span>
                )}
              </div>
            </form>
          </section>

          {/* AI & ML Recipe Card Reader */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
                <Sparkles className="h-4 w-4" />
                Gemini AI &amp; On-Device ML Reader
              </div>
              {status.aiConfigured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2.5 py-0.5 text-[11px] font-semibold text-herb">
                  <Check className="h-3 w-3" />
                  Google Gemini Connected
                  {status.aiKeyHint ? ` (${status.aiKeyHint})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-m3-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-m3-on-secondary-container">
                  On-Device ML Active (Offline)
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Built-in <strong>On-Device ML</strong> reads printed recipe cards and cookbook pages
              right on your device with no API key. Connect a free{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-m3-primary underline"
              >
                Google Gemini API key
              </a>{' '}
              below for high-accuracy reading of <strong>cursive handwritten 3×5 cards</strong>,
              faded ink, and voice/pasted notes (stored securely on the server for your family).
            </p>

            <form onSubmit={handleSaveAiConfig} className="mt-3 space-y-2.5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="password"
                  autoComplete="off"
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  placeholder={
                    status.aiConfigured
                      ? 'Paste a new Google Gemini API key to replace current key…'
                      : 'Paste Google Gemini API key (AIza…)'
                  }
                  className="m3-input flex-1 px-3.5 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-subtle"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={savingAi || isOffline || !aiApiKey.trim()}
                  className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-primary px-5 py-2 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
                >
                  {savingAi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {status.aiConfigured ? 'Update Gemini Key' : 'Connect Google Gemini'}
                </button>
                {status.aiConfigured && (
                  <button
                    type="button"
                    disabled={savingAi || isOffline}
                    onClick={handleClearAiConfig}
                    className="m3-btn rounded-full border border-paper-border bg-white px-4 py-2 text-xs font-semibold text-ink-muted hover:bg-m3-error-container hover:text-m3-error disabled:opacity-50"
                  >
                    Remove Key
                  </button>
                )}
              </div>

              {aiMessage && <p className="text-xs font-semibold text-herb">{aiMessage}</p>}
              {aiError && (
                <p role="alert" className="text-xs font-semibold text-m3-error">
                  {aiError}
                </p>
              )}
            </form>
          </section>

          {/* Passkeys & Devices */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
              <Fingerprint className="h-4 w-4" />
              Your Passkeys ({passkeys.length})
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Add a backup passkey on another device or password manager so you can sign in anywhere.
            </p>

            <form onSubmit={handleAddPasskey} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={60}
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="Device label (e.g., Kitchen iPad, iPhone)"
                className="m3-input flex-1 px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={addingPasskey}
                className="m3-btn inline-flex items-center justify-center gap-1.5 rounded-full bg-m3-primary px-5 py-2 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
              >
                {addingPasskey ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Adding…
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    Add Passkey
                  </>
                )}
              </button>
            </form>

            {passkeyMessage && (
              <p className="mt-2 text-xs font-semibold text-herb">{passkeyMessage}</p>
            )}

            <ul className="mt-3 divide-y divide-paper-border overflow-hidden rounded-2xl border border-paper-border bg-white">
              {passkeys.map((pk) => (
                <li key={pk.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-ink">
                      {pk.label}{' '}
                      {pk.backedUp && (
                        <span className="ml-1.5 rounded-full bg-herb-soft px-2 py-0.5 text-[11px] font-medium text-herb">
                          Synced
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-ink-subtle">
                      Added {new Date(pk.createdAt).toLocaleDateString()} · Last used{' '}
                      {new Date(pk.lastUsedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={passkeys.length <= 1}
                    onClick={() => handleRemovePasskey(pk)}
                    title={
                      passkeys.length <= 1
                        ? 'Add another passkey before removing your last one'
                        : `Remove ${pk.label}`
                    }
                    aria-label={`Remove passkey ${pk.label}`}
                    className="m3-btn rounded-full p-2 text-ink-subtle hover:bg-m3-error-container hover:text-m3-error disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Offline Access (iPad & iPhone) */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
                <Smartphone className="h-4 w-4" />
                Offline Access (iPad &amp; iPhone)
              </div>
              {isOffline && (
                <span className="inline-flex items-center gap-1 rounded-full bg-m3-error-container px-2.5 py-0.5 text-[11px] font-medium text-m3-on-error-container">
                  <WifiOff className="h-3 w-3" />
                  Currently Offline
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-ink-muted">
              Your {recipes.length} recipe cards are automatically cached on this device
              {lastSyncedAt ? ` (synced ${new Date(lastSyncedAt).toLocaleTimeString()})` : ''}.
              {cachedMediaCount > 0 ? ` ${cachedMediaCount} uploaded photos/scans saved locally.` : ''}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={prefetching || isOffline}
                onClick={handlePrefetchMedia}
                className="m3-btn inline-flex items-center gap-2 rounded-full border border-m3-outline-variant bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-m3-surface-container-high disabled:opacity-50"
              >
                {prefetching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-m3-primary" />
                ) : (
                  <CloudDownload className="h-3.5 w-3.5 text-m3-primary" />
                )}
                Save All Photos &amp; Scans Offline
              </button>

              {pendingSyncCount > 0 && (
                <button
                  type="button"
                  disabled={syncingNow || isOffline}
                  onClick={async () => {
                    setSyncingNow(true);
                    try {
                      await onSyncNow();
                    } finally {
                      setSyncingNow(false);
                    }
                  }}
                  className="m3-btn inline-flex items-center gap-1.5 rounded-full bg-m3-primary px-4 py-2 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                  Sync {pendingSyncCount} Pending
                </button>
              )}
            </div>

            {prefetchProgress && (
              <p className="mt-2 text-xs font-semibold text-herb">{prefetchProgress}</p>
            )}

            <p className="mt-3 rounded-2xl bg-m3-surface-container px-4 py-3 text-xs leading-relaxed text-ink-muted">
              <strong className="font-semibold text-ink">iPad / iPhone Tip:</strong> In Safari, tap
              the <strong>Share</strong> icon and choose <strong>Add to Home Screen</strong> to
              install this recipe box as a full-screen offline kitchen app.
            </p>
          </section>

          {/* Intelligent Auto-Tagging & Category Organization */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
              <Sparkles className="h-4 w-4" />
              Intelligent Tagging &amp; Grouping
            </div>
            <p className="mt-1.5 text-sm text-ink-muted">
              Scan all {recipes.length} recipe cards to automatically add culinary tags (like{' '}
              <code className="font-mono text-xs">#dinner</code>,{' '}
              <code className="font-mono text-xs">#baking</code>,{' '}
              <code className="font-mono text-xs">#quick</code>,{' '}
              <code className="font-mono text-xs">#air-fryer</code>) without removing any tags you
              already wrote.
            </p>

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={createCategoryTabs}
                onChange={(e) => setCreateCategoryTabs(e.target.checked)}
                className="h-4 w-4 rounded border-m3-outline-variant text-m3-primary focus:ring-m3-primary"
              />
              <span>
                Also create custom divider tabs for each detected category (Dinner, Baking,
                Breakfast, etc.)
              </span>
            </label>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isOffline || autoTagging || recipes.length === 0}
                onClick={async () => {
                  setAutoTagging(true);
                  setAutoTagMessage('');
                  setSettingsError('');
                  try {
                    const res = await fetch('/api/recipes/auto-tag', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        createCategoryCollections: createCategoryTabs,
                      }),
                    });
                    const data = (await res.json()) as {
                      updatedCount?: number;
                      totalScanned?: number;
                      createdCollections?: string[];
                      error?: string;
                    };
                    if (!res.ok) {
                      setSettingsError(data.error || 'Could not auto-tag recipes.');
                      return;
                    }
                    await onRefresh();
                    const createdSuffix =
                      data.createdCollections && data.createdCollections.length > 0
                        ? ` Created tabs: ${data.createdCollections.join(', ')}.`
                        : '';
                    setAutoTagMessage(
                      `Scanned ${data.totalScanned ?? recipes.length} cards and updated ${data.updatedCount ?? 0}.${createdSuffix}`
                    );
                  } catch {
                    setSettingsError('Network error while auto-tagging recipes.');
                  } finally {
                    setAutoTagging(false);
                  }
                }}
                className="m3-btn inline-flex items-center gap-2 rounded-full bg-m3-primary px-5 py-2.5 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
              >
                {autoTagging ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Organizing Recipes…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto-Tag All Recipes
                  </>
                )}
              </button>

              {autoTagMessage && (
                <span className="text-xs font-semibold text-herb">{autoTagMessage}</span>
              )}
            </div>
          </section>

          {/* Custom Collections */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
              <FolderPlus className="h-4 w-4" />
              Collections &amp; Tabs
            </div>

            <form
              onSubmit={handleCreateCollection}
              className="mt-3 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                maxLength={60}
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="Tab name (e.g., Thanksgiving)"
                className="m3-input flex-1 px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <input
                type="text"
                maxLength={200}
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                placeholder="Short note (optional)"
                className="m3-input flex-1 px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={savingCol || !newColName.trim()}
                className="m3-btn rounded-full bg-m3-primary px-5 py-2 text-xs font-semibold text-white shadow-card hover:bg-m3-primary-hover disabled:opacity-50"
              >
                Add Tab
              </button>
            </form>

            <ul className="mt-3 space-y-2">
              {collections.map((col) => (
                <li
                  key={col.id}
                  className="flex items-center justify-between rounded-2xl border border-paper-border bg-white px-4 py-2.5"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{col.name}</p>
                    {col.description && (
                      <p className="text-xs text-ink-muted">{col.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCollection(col)}
                    aria-label={`Delete collection ${col.name}`}
                    className="m3-btn rounded-full p-2 text-ink-subtle hover:bg-m3-error-container hover:text-m3-error"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {collections.length === 0 && (
                <li className="text-xs text-ink-subtle">No collections yet.</li>
              )}
            </ul>
          </section>

          {/* Export / Backup */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
              <Download className="h-4 w-4" />
              Download &amp; Backup Your Recipe Box
            </div>
            <p className="mt-1.5 text-sm text-ink-muted">
              Keep an offline copy of all {recipes.length} recipe cards, collections, and cook notes
              anytime.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  exportCookbookMarkdown(status.cookbookName, recipes, collections, cookNotes)
                }
                className="m3-btn inline-flex items-center gap-2 rounded-full border border-m3-outline-variant bg-white px-4 py-2.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <Download className="h-4 w-4 text-m3-primary" />
                Export Markdown (.md)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCookbookJson(status.cookbookName, recipes, collections, cookNotes)
                }
                className="m3-btn inline-flex items-center gap-2 rounded-full border border-m3-outline-variant bg-white px-4 py-2.5 text-xs font-semibold text-ink hover:bg-m3-surface-container-high"
              >
                <Download className="h-4 w-4 text-herb" />
                Export Full Backup (.json)
              </button>
            </div>
          </section>

          {/* Family Members */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-m3-primary">
              <Users className="h-4 w-4" />
              Family Members ({members.length})
            </div>
            <ul className="mt-3 divide-y divide-paper-border overflow-hidden rounded-2xl border border-paper-border bg-white">
              {members.map((m) => (
                <li key={m.uid} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-ink">{m.displayName}</p>
                    <p className="text-xs text-ink-muted">
                      Joined {new Date(m.joinedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-m3-surface-container px-3 py-0.5 text-xs font-medium capitalize text-ink-muted">
                    {m.role}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Sign Out */}
          <section className="flex items-center justify-between border-t border-paper-border pt-6">
            <div>
              <p className="text-sm font-medium text-ink">
                Signed in as {status.member?.displayName || 'Family Member'}
              </p>
              <p className="text-xs text-ink-muted">
                Signing out clears cached offline recipe cards from this device.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="m3-btn inline-flex items-center gap-1.5 rounded-full border border-m3-outline-variant bg-white px-4 py-2 text-xs font-semibold text-m3-error hover:border-transparent hover:bg-m3-error-container"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
