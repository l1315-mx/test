'use client';

import { useEffect, useState } from 'react';
import { getOfflineMedia, saveOfflineMedia } from '@/lib/offline-store';

const MAX_CACHE_ENTRIES = 30;
const mediaCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string | null>>();

function getCachedMedia(mediaId: string): string | undefined {
  const value = mediaCache.get(mediaId);
  if (value !== undefined) {
    // Refresh LRU recency
    mediaCache.delete(mediaId);
    mediaCache.set(mediaId, value);
  }
  return value;
}

function setCachedMedia(mediaId: string, dataUrl: string) {
  if (mediaCache.has(mediaId)) {
    mediaCache.delete(mediaId);
  } else if (mediaCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = mediaCache.keys().next().value;
    if (oldestKey !== undefined) {
      mediaCache.delete(oldestKey);
    }
  }
  mediaCache.set(mediaId, dataUrl);
}

export function primeMediaCache(mediaId: string, dataUrl: string) {
  setCachedMedia(mediaId, dataUrl);
  saveOfflineMedia(mediaId, dataUrl).catch(() => {});
}

export function clearMediaCache() {
  mediaCache.clear();
  inFlightRequests.clear();
}

function fetchMediaDeduplicated(mediaId: string): Promise<string | null> {
  const existing = inFlightRequests.get(mediaId);
  if (existing) return existing;

  const promise = (async (): Promise<string | null> => {
    // 1. Check IndexedDB offline cache first (instant & works completely offline)
    const cached = await getOfflineMedia(mediaId);
    if (cached) {
      setCachedMedia(mediaId, cached);
      return cached;
    }

    // 2. Otherwise fetch from network and save to IndexedDB for offline use
    if (mediaId.startsWith('offline-media-')) {
      return null;
    }

    try {
      const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as { dataUrl?: string };
      if (data?.dataUrl) {
        setCachedMedia(mediaId, data.dataUrl);
        saveOfflineMedia(mediaId, data.dataUrl).catch(() => {});
        return data.dataUrl;
      }
    } catch {
      // Offline fallback
    }
    return null;
  })().finally(() => {
    inFlightRequests.delete(mediaId);
  });

  inFlightRequests.set(mediaId, promise);
  return promise;
}

interface MediaImageProps {
  mediaId?: string;
  imageUrl?: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
  priority?: boolean;
}

export function MediaImage({
  mediaId,
  imageUrl,
  alt,
  className = '',
  fallback = null,
  priority = false,
}: MediaImageProps) {
  const [src, setSrc] = useState<string>(() => {
    if (mediaId) {
      const hit = getCachedMedia(mediaId);
      if (hit) return hit;
    }
    return imageUrl || '';
  });
  const [loading, setLoading] = useState<boolean>(() => {
    return Boolean(mediaId && !getCachedMedia(mediaId) && !imageUrl);
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!mediaId) {
      setSrc(imageUrl || '');
      setLoading(false);
      return;
    }

    const hit = getCachedMedia(mediaId);
    if (hit) {
      setSrc(hit);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchMediaDeduplicated(mediaId).then((resolved) => {
      if (cancelled) return;
      setSrc(resolved || imageUrl || '');
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [mediaId, imageUrl]);

  if (loading && !src) {
    return (
      <div
        aria-hidden="true"
        className={`bg-m3-surface-container animate-pulse ${className}`}
      />
    );
  }

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      onError={() => setFailed(true)}
    />
  );
}
