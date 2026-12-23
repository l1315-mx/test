'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { clearOfflineVault } from '@/lib/offline-store';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    console.error('KLM Recipes runtime error:', error);
  }, [error]);

  const handleClearAndReload = async () => {
    setClearing(true);
    try {
      await clearOfflineVault();
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
    } catch {
      // Ignore cleanup errors before reload
    } finally {
      window.location.reload();
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-12">
      <div className="index-card w-full overflow-hidden !rounded-[32px] shadow-stack">
        <header className="index-card-header px-6 pb-4 pt-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-m3-error">
            <AlertTriangle className="h-3.5 w-3.5" />
            Recipe Box Recovery
          </span>
          <h1 className="m3-display mt-1 text-2xl text-ink">Something went wrong</h1>
        </header>

        <div className="index-card-ruled space-y-5 px-6 py-6">
          <p className="text-sm leading-[32px] text-ink-muted">
            Your saved family recipes are safe. An unexpected error interrupted this screen—try
            reloading or clearing the local offline cache if the problem persists.
          </p>

          {error.message && (
            <p className="rounded-2xl border border-m3-error/20 bg-m3-error-container/70 px-4 py-2.5 font-mono text-xs text-m3-on-error-container">
              {error.message.slice(0, 240)}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={reset}
              className="m3-btn inline-flex items-center gap-2 rounded-full bg-m3-primary px-5 py-2.5 text-sm font-semibold text-white shadow-card hover:bg-m3-primary-hover"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={handleClearAndReload}
              className="m3-btn inline-flex items-center gap-2 rounded-full border border-m3-outline-variant bg-white px-5 py-2.5 text-sm font-semibold text-ink hover:bg-m3-surface-container-high disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4 text-m3-error" />
              {clearing ? 'Clearing Cache…' : 'Clear Local Cache & Reload'}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
