'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useState } from 'react';
import { playTimerChime, unlockTimerAudio } from '@/lib/timers';
import type { ActiveTimer } from '@/lib/types';
import { TimerBar } from './TimerBar';

interface InternalTimer extends ActiveTimer {
  endsAt: number | null;
}

export interface TimerDockHandle {
  startTimer: (seconds: number, label: string, recipeTitle: string) => void;
}

/**
 * Self-contained kitchen timer state & wall-clock countdown controller.
 * Isolates per-second ticks from CookbookApp and RecipeDetail so active timers
 * never re-render the rest of the application tree.
 */
export const TimerDock = forwardRef<TimerDockHandle>(function TimerDock(_props, ref) {
  const [timers, setTimers] = useState<InternalTimer[]>([]);

  const startTimer = useCallback((seconds: number, label: string, recipeTitle: string) => {
    unlockTimerAudio();
    const safeSeconds = Math.max(1, Math.round(seconds));
    setTimers((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        recipeTitle,
        totalSeconds: safeSeconds,
        remainingSeconds: safeSeconds,
        running: true,
        finished: false,
        endsAt: Date.now() + safeSeconds * 1000,
      },
    ]);
  }, []);

  useImperativeHandle(ref, () => ({ startTimer }), [startTimer]);

  const hasRunning = timers.some((t) => t.running && !t.finished);

  useEffect(() => {
    if (!hasRunning) return;

    const interval = setInterval(() => {
      const now = Date.now();
      let shouldChime = false;

      setTimers((prev) => {
        let changed = false;
        const next = prev.map((t) => {
          if (!t.running || t.finished || t.endsAt === null) return t;
          const remaining = Math.max(0, Math.ceil((t.endsAt - now) / 1000));
          if (remaining <= 0) {
            changed = true;
            shouldChime = true;
            return { ...t, remainingSeconds: 0, running: false, finished: true, endsAt: null };
          }
          if (remaining !== t.remainingSeconds) {
            changed = true;
            return { ...t, remainingSeconds: remaining };
          }
          return t;
        });
        return changed ? next : prev;
      });

      if (shouldChime) {
        playTimerChime();
      }
    }, 500);

    return () => clearInterval(interval);
  }, [hasRunning]);

  const handleToggle = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id || t.finished) return t;
        if (t.running) {
          const remaining =
            t.endsAt !== null
              ? Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000))
              : t.remainingSeconds;
          return { ...t, running: false, remainingSeconds: remaining, endsAt: null };
        }
        unlockTimerAudio();
        return {
          ...t,
          running: true,
          endsAt: Date.now() + t.remainingSeconds * 1000,
        };
      })
    );
  }, []);

  const handleReset = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              remainingSeconds: t.totalSeconds,
              running: false,
              finished: false,
              endsAt: null,
            }
          : t
      )
    );
  }, []);

  const handleAddMinute = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        if (t.finished) {
          unlockTimerAudio();
          return {
            ...t,
            remainingSeconds: 60,
            totalSeconds: t.totalSeconds + 60,
            running: true,
            finished: false,
            endsAt: Date.now() + 60_000,
          };
        }
        return {
          ...t,
          remainingSeconds: t.remainingSeconds + 60,
          totalSeconds: t.totalSeconds + 60,
          endsAt: t.running && t.endsAt !== null ? t.endsAt + 60_000 : t.endsAt,
        };
      })
    );
  }, []);

  const handleDismiss = useCallback((id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <TimerBar
      timers={timers}
      onToggle={handleToggle}
      onReset={handleReset}
      onAddMinute={handleAddMinute}
      onDismiss={handleDismiss}
    />
  );
});
