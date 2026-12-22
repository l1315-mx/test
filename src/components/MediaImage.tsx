'use client';

import { useEffect, useState } from 'react';
import { getOfflineMedia, saveOfflineMedia } from '@/lib/offline-store';

const mediaCache = new Map<string, string>();

export function primeMediaCache(mediaId: string, dataUrl: string) {
  mediaCache.set(mediaId, dataUrl);
  saveOfflineMedia(mediaId, dataUrl).catch(() => {});
}

interface MediaImageProps {
  mediaId?: string;
  imageUrl?: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export function MediaImage({
  mediaId,
  imageUrl,
  alt,
  className = '',
  fallback = null,
}: MediaImageProps) {
  const [src, setSrc] = useState<string>(() => {
    if (mediaId && mediaCache.has(mediaId)) {
      return mediaCache.get(mediaId)!;
    }
    return imageUrl || '';
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!mediaId) {
      setSrc(imageUrl || '');
      return;
    }

    if (mediaCache.has(mediaId)) {
      setSrc(mediaCache.get(mediaId)!);
      return;
    }

    let cancelled = false;

    const loadMedia = async () => {
      // 1. Check IndexedDB offline cache first (instant & works completely offline)
      const cached = await getOfflineMedia(mediaId);
      if (cancelled) return;
      if (cached) {
        mediaCache.set(mediaId, cached);
        setSrc(cached);
        return;
      }

      // 2. Otherwise fetch from network and save to IndexedDB for offline use
      if (mediaId.startsWith('offline-media-')) {
        setSrc(imageUrl || '');
        return;
      }

      try {
        const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}`);
        if (!res.ok) {
          if (!cancelled) setSrc(imageUrl || '');
          return;
        }
        const data = (await res.json()) as { dataUrl?: string };
        if (cancelled) return;
        if (data?.dataUrl) {
          mediaCache.set(mediaId, data.dataUrl);
          saveOfflineMedia(mediaId, data.dataUrl).catch(() => {});
          setSrc(data.dataUrl);
          return;
        }
      } catch {
        // Offline fallback
      }
      if (!cancelled) setSrc(imageUrl || '');
    };

    loadMedia();

    return () => {
      cancelled = true;
    };
  }, [mediaId, imageUrl]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
