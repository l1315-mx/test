'use client';

import type {
  CookNote,
  FamilyMember,
  FamilyStatus,
  Recipe,
  RecipeCollection,
} from './types';

const DB_NAME = 'klm-recipes-offline-v1';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_MEDIA = 'media';
const STORE_OUTBOX = 'outbox';

export interface OfflineSnapshot {
  status: FamilyStatus;
  recipes: Recipe[];
  collections: RecipeCollection[];
  cookNotes: CookNote[];
  members: FamilyMember[];
  savedAt: string;
}

export interface PendingMediaUpload {
  kind: 'hero' | 'scan' | 'note';
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  caption: string;
}

export type OfflineMutation =
  | {
      id: string;
      type: 'create-recipe';
      tempRecipeId: string;
      payload: Record<string, unknown>;
      pendingHero?: PendingMediaUpload | null;
      pendingScans?: PendingMediaUpload[];
      createdAt: string;
    }
  | {
      id: string;
      type: 'update-recipe';
      recipeId: string;
      payload: Record<string, unknown>;
      pendingHero?: PendingMediaUpload | null;
      pendingScans?: PendingMediaUpload[];
      createdAt: string;
    }
  | {
      id: string;
      type: 'create-cook-note';
      tempNoteId: string;
      recipeId: string;
      text: string;
      rating?: number;
      wouldMakeAgain?: boolean;
      cookedAt?: string;
      photoMediaId?: string;
      pendingPhoto?: PendingMediaUpload | null;
      createdAt: string;
    };

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });

  return cachedDbPromise;
}

export async function saveOfflineSnapshot(snapshot: OfflineSnapshot): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(snapshot, 'snapshot');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOfflineSnapshot(): Promise<OfflineSnapshot | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get('snapshot');
      req.onsuccess = () => resolve((req.result as OfflineSnapshot) || null);
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineMedia(id: string, dataUrl: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).put({
        id,
        dataUrl,
        savedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOfflineMedia(id: string): Promise<string | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(id);
      req.onsuccess = () => {
        const record = req.result as { dataUrl?: string } | undefined;
        resolve(record?.dataUrl || null);
      };
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function countOfflineMedia(): Promise<number> {
  const db = await openOfflineDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
      tx.onabort = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

export async function enqueueOfflineMutation(mutation: OfflineMutation): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).put(mutation);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listOfflineMutations(): Promise<OfflineMutation[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_OUTBOX).getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineMutation[]) || [];
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(items);
      };
      req.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearOfflineVault(): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_KV, STORE_MEDIA, STORE_OUTBOX], 'readwrite');
      tx.objectStore(STORE_KV).clear();
      tx.objectStore(STORE_MEDIA).clear();
      tx.objectStore(STORE_OUTBOX).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function isPermanentClientError(status: number): boolean {
  return status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
}

class MediaUploadError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function uploadMediaOnline(media: PendingMediaUpload): Promise<string> {
  const res = await fetch('/api/media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(media),
  });
  let data: { id?: string; error?: string } = {};
  try {
    data = (await res.json()) as { id?: string; error?: string };
  } catch {
    // Non-JSON response
  }
  if (!res.ok || !data.id) {
    throw new MediaUploadError(data.error || 'Media upload failed', res.status);
  }
  await saveOfflineMedia(data.id, media.dataUrl);
  return data.id;
}

async function rewriteTempRecipeIdInOutbox(
  tempRecipeId: string,
  serverRecipeId: string
): Promise<void> {
  const all = await listOfflineMutations();
  for (const mut of all) {
    if (
      (mut.type === 'update-recipe' || mut.type === 'create-cook-note') &&
      mut.recipeId === tempRecipeId
    ) {
      await enqueueOfflineMutation({ ...mut, recipeId: serverRecipeId });
    }
  }
}

let inFlightSyncPromise: Promise<{ synced: number; remaining: number; dropped?: number }> | null =
  null;

async function runSyncOfflineMutations(): Promise<{
  synced: number;
  remaining: number;
  dropped?: number;
}> {
  const mutations = await listOfflineMutations();
  if (mutations.length === 0) return { synced: 0, remaining: 0, dropped: 0 };

  let synced = 0;
  let dropped = 0;
  const tempRecipeIdMap = new Map<string, string>();

  for (const item of mutations) {
    try {
      if (item.type === 'create-recipe') {
        const payload = { ...item.payload };
        let mediaProgressChanged = false;
        let remainingHero = item.pendingHero ?? null;
        let remainingScans = item.pendingScans ? [...item.pendingScans] : [];

        if (remainingHero) {
          payload.heroMediaId = await uploadMediaOnline(remainingHero);
          payload.heroImageUrl = '';
          remainingHero = null;
          mediaProgressChanged = true;
        }
        if (remainingScans.length > 0) {
          const existing = Array.isArray(payload.scanMediaIds)
            ? (payload.scanMediaIds as string[]).filter((s) => !s.startsWith('offline-media-'))
            : [];
          const uploaded: string[] = [];
          while (remainingScans.length > 0) {
            const scan = remainingScans[0];
            uploaded.push(await uploadMediaOnline(scan));
            remainingScans = remainingScans.slice(1);
            payload.scanMediaIds = [...existing, ...uploaded];
            mediaProgressChanged = true;
            await enqueueOfflineMutation({
              ...item,
              payload,
              pendingHero: remainingHero,
              pendingScans: remainingScans,
            });
          }
        } else if (mediaProgressChanged) {
          await enqueueOfflineMutation({
            ...item,
            payload,
            pendingHero: remainingHero,
            pendingScans: remainingScans,
          });
        }

        const res = await fetch('/api/recipes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (isPermanentClientError(res.status)) {
            await removeOfflineMutation(item.id);
            dropped += 1;
            continue;
          }
          break;
        }
        const created = (await res.json()) as { id: string };
        tempRecipeIdMap.set(item.tempRecipeId, created.id);
        await rewriteTempRecipeIdInOutbox(item.tempRecipeId, created.id);
        await removeOfflineMutation(item.id);
        synced += 1;
      } else if (item.type === 'update-recipe') {
        const targetId = tempRecipeIdMap.get(item.recipeId) || item.recipeId;
        const payload = { ...item.payload };
        let mediaProgressChanged = false;
        let remainingHero = item.pendingHero ?? null;
        let remainingScans = item.pendingScans ? [...item.pendingScans] : [];

        if (remainingHero) {
          payload.heroMediaId = await uploadMediaOnline(remainingHero);
          payload.heroImageUrl = '';
          remainingHero = null;
          mediaProgressChanged = true;
        }
        if (remainingScans.length > 0) {
          const existing = Array.isArray(payload.scanMediaIds)
            ? (payload.scanMediaIds as string[]).filter((s) => !s.startsWith('offline-media-'))
            : [];
          const uploaded: string[] = [];
          while (remainingScans.length > 0) {
            const scan = remainingScans[0];
            uploaded.push(await uploadMediaOnline(scan));
            remainingScans = remainingScans.slice(1);
            payload.scanMediaIds = [...existing, ...uploaded];
            mediaProgressChanged = true;
            await enqueueOfflineMutation({
              ...item,
              recipeId: targetId,
              payload,
              pendingHero: remainingHero,
              pendingScans: remainingScans,
            });
          }
        } else if (mediaProgressChanged) {
          await enqueueOfflineMutation({
            ...item,
            recipeId: targetId,
            payload,
            pendingHero: remainingHero,
            pendingScans: remainingScans,
          });
        }

        const res = await fetch(`/api/recipes/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (isPermanentClientError(res.status)) {
            await removeOfflineMutation(item.id);
            dropped += 1;
            continue;
          }
          break;
        }
        await removeOfflineMutation(item.id);
        synced += 1;
      } else if (item.type === 'create-cook-note') {
        const targetRecipeId = tempRecipeIdMap.get(item.recipeId) || item.recipeId;
        let photoMediaId = item.photoMediaId || '';
        if (item.pendingPhoto) {
          photoMediaId = await uploadMediaOnline(item.pendingPhoto);
          await enqueueOfflineMutation({
            ...item,
            recipeId: targetRecipeId,
            photoMediaId,
            pendingPhoto: null,
          });
        }
        const res = await fetch('/api/cook-notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipeId: targetRecipeId,
            text: item.text,
            rating: item.rating,
            wouldMakeAgain: item.wouldMakeAgain,
            cookedAt: item.cookedAt,
            photoMediaId,
          }),
        });
        if (!res.ok) {
          if (isPermanentClientError(res.status)) {
            await removeOfflineMutation(item.id);
            dropped += 1;
            continue;
          }
          break;
        }
        await removeOfflineMutation(item.id);
        synced += 1;
      }
    } catch (err) {
      if (err instanceof MediaUploadError && isPermanentClientError(err.status)) {
        await removeOfflineMutation(item.id);
        dropped += 1;
        continue;
      }
      // Stop on network or transient server failure and retry next time online
      break;
    }
  }

  const remaining = (await listOfflineMutations()).length;
  return { synced, remaining, dropped };
}

export async function syncOfflineMutations(): Promise<{
  synced: number;
  remaining: number;
  dropped?: number;
}> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }
  inFlightSyncPromise = runSyncOfflineMutations().finally(() => {
    inFlightSyncPromise = null;
  });
  return inFlightSyncPromise;
}

export async function prefetchAllMediaForOffline(
  recipes: Recipe[],
  cookNotes: CookNote[],
  onProgress?: (completed: number, total: number) => void
): Promise<{ cached: number; total: number }> {
  const mediaIds = new Set<string>();
  for (const r of recipes) {
    if (r.heroMediaId && !r.heroMediaId.startsWith('offline-media-')) {
      mediaIds.add(r.heroMediaId);
    }
    for (const s of r.scanMediaIds || []) {
      if (s && !s.startsWith('offline-media-')) mediaIds.add(s);
    }
  }
  for (const n of cookNotes) {
    if (n.photoMediaId && !n.photoMediaId.startsWith('offline-media-')) {
      mediaIds.add(n.photoMediaId);
    }
  }

  const all = Array.from(mediaIds);
  let completed = 0;
  onProgress?.(0, all.length);

  for (const id of all) {
    const existing = await getOfflineMedia(id);
    if (!existing) {
      try {
        const res = await fetch(`/api/media/${encodeURIComponent(id)}`);
        if (res.ok) {
          const data = (await res.json()) as { dataUrl?: string };
          if (data.dataUrl) {
            await saveOfflineMedia(id, data.dataUrl);
          }
        }
      } catch {
        // Skip failed image and continue
      }
    }
    completed += 1;
    onProgress?.(completed, all.length);
  }

  return { cached: completed, total: all.length };
}
