'use client';

import { useEffect, useState } from 'react';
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
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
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

  useEffect(() => {
    countOfflineMedia().then(setCachedMediaCount).catch(() => {});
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

  const handleCopyCode = async () => {
    if (!joinCode) return;
    try {
      await navigator.clipboard.writeText(joinCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
    >
      <div className="index-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl">
        <header className="index-card-header flex items-center justify-between px-6 py-4">
          <div>
            <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-herb">
              RECIPE BOX ADMINISTRATION
            </span>
            <h2 className="font-serif text-2xl font-medium text-ink">
              Family Settings, Passkeys &amp; Export
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded p-1.5 text-ink-muted hover:bg-card-manila hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          {settingsError && (
            <p
              role="alert"
              className="rounded-[4px] border border-terracotta/40 bg-terracotta-soft px-3.5 py-2.5 text-sm text-terracotta"
            >
              {settingsError}
            </p>
          )}

          {/* Cookbook Title & Join Code */}
          <section>
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
              <KeyRound className="h-4 w-4" />
              Recipe Box &amp; Family Join Code
            </div>

            <form onSubmit={handleSaveSettings} className="mt-3 space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink">Recipe Box Name</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={cookbookName}
                  onChange={(e) => setCookbookName(e.target.value)}
                  className="mt-1 w-full rounded-[4px] border border-paper-border bg-white px-3.5 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-ink">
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
                    className="flex-1 rounded-[4px] border border-paper-border bg-white px-3.5 py-2 font-mono text-sm text-ink"
                  />
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-[4px] border border-paper-border bg-card-manila/70 px-3.5 py-2 font-mono text-xs font-bold text-ink hover:border-ink"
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
                  className="rounded-[4px] bg-ink px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-card-ivory transition hover:bg-terracotta disabled:opacity-60"
                >
                  {savingSettings ? 'Saving…' : 'Save Settings'}
                </button>
                {settingsSaved && (
                  <span className="font-mono text-xs font-bold text-herb">Saved!</span>
                )}
              </div>
            </form>
          </section>

          {/* Passkeys & Devices */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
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
                className="flex-1 rounded-[4px] border border-paper-border bg-white px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={addingPasskey}
                className="inline-flex items-center justify-center gap-1.5 rounded-[4px] bg-herb px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-white transition hover:bg-herb-hover disabled:opacity-50"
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
              <p className="mt-2 font-mono text-xs font-bold text-herb">{passkeyMessage}</p>
            )}

            <ul className="mt-3 divide-y divide-paper-border rounded-[4px] border border-paper-border bg-white">
              {passkeys.map((pk) => (
                <li key={pk.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-ink">
                      {pk.label}{' '}
                      {pk.backedUp && (
                        <span className="ml-1.5 rounded bg-herb-soft px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-herb">
                          Synced
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-ink-subtle">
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
                    className="rounded p-1.5 text-ink-subtle hover:bg-card-manila hover:text-terracotta disabled:opacity-30"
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
              <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
                <Smartphone className="h-4 w-4" />
                Offline Access (iPad &amp; iPhone)
              </div>
              {isOffline && (
                <span className="inline-flex items-center gap-1 rounded bg-terracotta-soft px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-terracotta">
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
                className="inline-flex items-center gap-2 rounded-[4px] border border-paper-border bg-white px-4 py-2 font-mono text-xs font-bold text-ink transition hover:border-ink disabled:opacity-50"
              >
                {prefetching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-herb" />
                ) : (
                  <CloudDownload className="h-3.5 w-3.5 text-herb" />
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-terracotta px-3.5 py-2 font-mono text-xs font-bold text-white transition hover:bg-terracotta-hover disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                  Sync {pendingSyncCount} Pending
                </button>
              )}
            </div>

            {prefetchProgress && (
              <p className="mt-2 font-mono text-xs font-bold text-herb">{prefetchProgress}</p>
            )}

            <p className="mt-3 rounded-[4px] border border-paper-border bg-card-manila px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
              <strong className="font-mono uppercase text-ink">iPad / iPhone Tip:</strong> In
              Safari, tap the <strong>Share</strong> icon and choose{' '}
              <strong>Add to Home Screen</strong> to install this recipe box as a full-screen
              offline kitchen app.
            </p>
          </section>

          {/* Custom Collections */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
              <FolderPlus className="h-4 w-4" />
              Divider Tabs &amp; Collections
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
                className="flex-1 rounded-[4px] border border-paper-border bg-white px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <input
                type="text"
                maxLength={200}
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                placeholder="Short note (optional)"
                className="flex-1 rounded-[4px] border border-paper-border bg-white px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={savingCol || !newColName.trim()}
                className="rounded-[4px] bg-terracotta px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-white transition hover:bg-terracotta-hover disabled:opacity-50"
              >
                Add Tab
              </button>
            </form>

            <ul className="mt-3 space-y-2">
              {collections.map((col) => (
                <li
                  key={col.id}
                  className="flex items-center justify-between rounded-[4px] border border-paper-border bg-white px-3.5 py-2.5"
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
                    className="rounded p-1.5 text-ink-subtle hover:bg-card-manila hover:text-terracotta"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {collections.length === 0 && (
                <li className="text-xs italic text-ink-subtle">No divider tabs yet.</li>
              )}
            </ul>
          </section>

          {/* Export / Backup */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
              <Download className="h-4 w-4" />
              Download &amp; Backup Your Recipe Box
            </div>
            <p className="mt-1.5 text-sm text-ink-muted">
              Keep an offline copy of all {recipes.length} recipe cards, divider tabs, and cook
              notes anytime.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  exportCookbookMarkdown(status.cookbookName, recipes, collections, cookNotes)
                }
                className="inline-flex items-center gap-2 rounded-[4px] border border-paper-border bg-white px-4 py-2.5 font-mono text-xs font-bold text-ink transition hover:border-ink"
              >
                <Download className="h-4 w-4 text-terracotta" />
                Export Markdown (.md)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCookbookJson(status.cookbookName, recipes, collections, cookNotes)
                }
                className="inline-flex items-center gap-2 rounded-[4px] border border-paper-border bg-white px-4 py-2.5 font-mono text-xs font-bold text-ink transition hover:border-ink"
              >
                <Download className="h-4 w-4 text-herb" />
                Export Full Backup (.json)
              </button>
            </div>
          </section>

          {/* Family Members */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-herb">
              <Users className="h-4 w-4" />
              Family Members ({members.length})
            </div>
            <ul className="mt-3 divide-y divide-paper-border rounded-[4px] border border-paper-border bg-white">
              {members.map((m) => (
                <li key={m.uid} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-ink">{m.displayName}</p>
                    <p className="font-mono text-[11px] text-ink-muted">
                      Joined {new Date(m.joinedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="rounded bg-card-manila px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-ink-muted">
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
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-paper-border bg-white px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider text-terracotta transition hover:border-terracotta hover:bg-terracotta-soft"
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
