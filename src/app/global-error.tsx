'use client';

import { useEffect, useState } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    console.error('KLM Recipes global error:', error);
  }, [error]);

  const handleClearAndReload = async () => {
    setClearing(true);
    try {
      if (typeof window !== 'undefined') {
        if ('indexedDB' in window) {
          window.indexedDB.deleteDatabase('klm-recipes-offline-v1');
        }
        if ('caches' in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
        }
      }
    } catch {
      // Ignore cleanup errors before reload
    } finally {
      window.location.reload();
    }
  };

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          backgroundColor: '#F3F6FC',
          color: '#181C24',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 16px',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '520px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #DAE2EF',
            borderRadius: '28px',
            overflow: 'hidden',
            boxShadow: '0 2px 6px rgba(11, 87, 208, 0.06), 0 8px 24px -4px rgba(15, 23, 42, 0.07)',
          }}
        >
          <header
            style={{
              backgroundColor: '#FFFFFF',
              padding: '20px 24px 16px',
              borderBottom: '2px solid rgba(217, 48, 37, 0.8)',
              boxShadow: '0 3px 0 0 #FFFFFF, 0 4px 0 0 rgba(217, 48, 37, 0.24)',
            }}
          >
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#B3261E' }}>
              KLM Recipes · Recovery
            </span>
            <h1 style={{ margin: '4px 0 0', fontSize: '22px', fontWeight: 800 }}>
              Something went wrong
            </h1>
          </header>

          <div
            style={{
              backgroundColor: '#FFFFFF',
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(66, 133, 244, 0.24) 31px, rgba(66, 133, 244, 0.24) 32px)',
              backgroundPosition: '0 6px',
              padding: '24px',
            }}
          >
            <p style={{ margin: '0 0 20px', fontSize: '14px', lineHeight: '32px', color: '#424753' }}>
              Your family recipe box hit an unexpected error. Try reloading or clearing the local
              offline cache to recover cleanly.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                onClick={reset}
                style={{
                  border: 'none',
                  borderRadius: '9999px',
                  backgroundColor: '#0B57D0',
                  color: '#FFFFFF',
                  padding: '10px 20px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Try Again
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearAndReload}
                style={{
                  border: '1px solid #C5CCD8',
                  borderRadius: '9999px',
                  backgroundColor: '#FFFFFF',
                  color: '#181C24',
                  padding: '10px 20px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: clearing ? 'default' : 'pointer',
                  opacity: clearing ? 0.6 : 1,
                }}
              >
                {clearing ? 'Clearing Cache…' : 'Clear Local Cache & Reload'}
              </button>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
