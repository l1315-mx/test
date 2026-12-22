'use client';

import { useState } from 'react';
import { addDoc, collection, deleteDoc, doc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  KeyRound,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { exportCookbookJson, exportCookbookMarkdown } from '@/lib/export-cookbook';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase-client';
import type {
  CookNote,
  FamilyMember,
  FamilyStatus,
  Recipe,
  RecipeCollection,
} from '@/lib/types';

interface SettingsModalProps {
  user: User;
  status: FamilyStatus;
  members: FamilyMember[];
  recipes: Recipe[];
  collections: RecipeCollection[];
  cookNotes: CookNote[];
  onUpdatedStatus: (partial: Partial<FamilyStatus>) => void;
  onClose: () => void;
}

export function SettingsModal({
  user,
  status,
  members,
  recipes,
  collections,
  cookNotes,
  onUpdatedStatus,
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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    setSettingsSaved(false);
    setSavingSettings(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/family/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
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

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newColName.trim().slice(0, 60);
    if (!cleanName || !status.member) return;
    setSavingCol(true);
    try {
      await addDoc(collection(db, 'collections'), {
        name: cleanName,
        description: newColDesc.trim().slice(0, 200),
        createdBy: status.member.uid,
        createdByName: status.member.displayName,
        createdAt: new Date().toISOString(),
      });
      setNewColName('');
      setNewColDesc('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'collections');
      } catch {
        setSettingsError('Could not create collection.');
      }
    } finally {
      setSavingCol(false);
    }
  };

  const handleDeleteCollection = async (col: RecipeCollection) => {
    if (!window.confirm(`Remove the "${col.name}" collection? Recipes themselves will be kept.`)) {
      return;
    }
    try {
      await deleteDoc(doc(db, 'collections', col.id));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `collections/${col.id}`);
      } catch {
        setSettingsError('Could not remove collection.');
      }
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
              Family Settings &amp; Export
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
          {/* Cookbook Title & Join Code */}
          <section>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-herb">
              <KeyRound className="h-4 w-4" />
              Cookbook &amp; Family Join Code
            </div>

            <form onSubmit={handleSaveSettings} className="mt-3 space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink">Cookbook Name</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={cookbookName}
                  onChange={(e) => setCookbookName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink"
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
                    className="flex-1 rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 font-mono text-sm text-ink"
                  />
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-xs font-medium text-ink hover:border-ink"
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
                  Share this code with relatives so they can join after signing in with Google.
                </p>
              </div>

              {settingsError && (
                <p role="alert" className="text-sm text-terracotta">
                  {settingsError}
                </p>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="rounded-lg bg-ink px-4 py-2 text-xs font-medium text-paper transition hover:bg-terracotta disabled:opacity-60"
                >
                  {savingSettings ? 'Saving…' : 'Save Settings'}
                </button>
                {settingsSaved && (
                  <span className="text-xs font-medium text-herb">Saved!</span>
                )}
              </div>
            </form>
          </section>

          {/* Custom Collections */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-herb">
              <FolderPlus className="h-4 w-4" />
              Collections &amp; Mini-Cookbooks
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
                placeholder="Collection name (e.g., Thanksgiving)"
                className="flex-1 rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <input
                type="text"
                maxLength={200}
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="flex-1 rounded-lg border border-paper-border bg-paper-card px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={savingCol || !newColName.trim()}
                className="rounded-lg bg-terracotta px-4 py-2 text-xs font-medium text-white transition hover:bg-terracotta-hover disabled:opacity-50"
              >
                Add
              </button>
            </form>

            <ul className="mt-3 space-y-2">
              {collections.map((col) => (
                <li
                  key={col.id}
                  className="flex items-center justify-between rounded-xl border border-paper-border bg-paper-card px-3.5 py-2.5"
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
                    className="rounded p-1.5 text-ink-subtle hover:bg-paper-warm hover:text-terracotta"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {collections.length === 0 && (
                <li className="text-xs italic text-ink-subtle">No collections yet.</li>
              )}
            </ul>
          </section>

          {/* Export / Backup */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-herb">
              <Download className="h-4 w-4" />
              Download &amp; Backup Your Cookbook
            </div>
            <p className="mt-1.5 text-sm text-ink-muted">
              Keep an offline copy of all {recipes.length} recipes, collections, and cook notes
              anytime.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  exportCookbookMarkdown(status.cookbookName, recipes, collections, cookNotes)
                }
                className="inline-flex items-center gap-2 rounded-lg border border-paper-border bg-paper-card px-4 py-2.5 text-sm font-medium text-ink transition hover:border-ink"
              >
                <Download className="h-4 w-4 text-terracotta" />
                Export Markdown Cookbook (.md)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCookbookJson(status.cookbookName, recipes, collections, cookNotes)
                }
                className="inline-flex items-center gap-2 rounded-lg border border-paper-border bg-paper-card px-4 py-2.5 text-sm font-medium text-ink transition hover:border-ink"
              >
                <Download className="h-4 w-4 text-herb" />
                Export Full Backup (.json)
              </button>
            </div>
          </section>

          {/* Family Members */}
          <section className="border-t border-paper-border pt-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-herb">
              <Users className="h-4 w-4" />
              Family Members ({members.length})
            </div>
            <ul className="mt-3 divide-y divide-paper-border rounded-xl border border-paper-border bg-paper-card">
              {members.map((m) => (
                <li key={m.uid} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-ink">{m.displayName}</p>
                    <p className="text-xs text-ink-muted">
                      Joined {new Date(m.joinedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-paper-warm px-2.5 py-0.5 text-xs font-medium capitalize text-ink-muted">
                    {m.role}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
