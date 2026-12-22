'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase-client';
import type { MediaAsset } from '@/lib/types';

const mediaCache = new Map<string, string>();

export function primeMediaCache(mediaId: string, dataUrl: string) {
  mediaCache.set(mediaId, dataUrl);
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
    if (mediaId) {
      if (mediaCache.has(mediaId)) {
        setSrc(mediaCache.get(mediaId)!);
        return;
      }
      let cancelled = false;
      getDoc(doc(db, 'media', mediaId))
        .then((snap) => {
          if (cancelled) return;
          if (snap.exists()) {
            const data = snap.data() as MediaAsset;
            if (data.dataUrl) {
              mediaCache.set(mediaId, data.dataUrl);
              setSrc(data.dataUrl);
              return;
            }
          }
          setSrc(imageUrl || '');
        })
        .catch((err) => {
          if (!cancelled) {
            try {
              handleFirestoreError(err, OperationType.GET, `media/${mediaId}`);
            } catch {
              setSrc(imageUrl || '');
            }
          }
        });
      return () => {
        cancelled = true;
      };
    }
    setSrc(imageUrl || '');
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
