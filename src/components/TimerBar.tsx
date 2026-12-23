'use client';

import { BellRing, Pause, Play, Plus, RotateCcw, Timer, X } from 'lucide-react';
import { formatCountdown } from '@/lib/timers';
import type { ActiveTimer } from '@/lib/types';

interface TimerBarProps {
  timers: ActiveTimer[];
  onToggle: (id: string) => void;
  onReset: (id: string) => void;
  onAddMinute: (id: string) => void;
  onDismiss: (id: string) => void;
}

export function TimerBar({
  timers,
  onToggle,
  onReset,
  onAddMinute,
  onDismiss,
}: TimerBarProps) {
  if (timers.length === 0) return null;

  return (
    <aside
      aria-label="Active kitchen timers"
      className="no-print fixed bottom-24 left-4 right-4 z-40 flex flex-col gap-2.5 md:bottom-5 md:left-auto md:right-5 md:w-80"
    >
      {timers.map((timer) => (
        <div
          key={timer.id}
          className={`animate-slide-up flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-editorial transition-colors duration-200 ease-m3 ${
            timer.finished
              ? 'animate-pulse border-terracotta bg-terracotta text-white'
              : 'border-paper-border border-t-[3px] border-t-card-red bg-white text-ink'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider opacity-80">
              {timer.finished ? (
                <BellRing className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Timer className="h-3.5 w-3.5 shrink-0 text-herb" />
              )}
              <span className="truncate">{timer.recipeTitle}</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold tracking-tight tabular-nums">
                {timer.finished ? 'DONE!' : formatCountdown(timer.remainingSeconds)}
              </span>
              <span className="truncate font-mono text-xs opacity-75">{timer.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {!timer.finished && (
              <>
                <button
                  type="button"
                  onClick={() => onToggle(timer.id)}
                  aria-label={timer.running ? 'Pause timer' : 'Resume timer'}
                  className="m3-btn rounded-full p-2 text-ink hover:bg-card-manila"
                >
                  {timer.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => onAddMinute(timer.id)}
                  title="Add 1 minute"
                  aria-label="Add 1 minute"
                  className="m3-btn rounded-full px-2 py-1 font-mono text-xs font-bold text-ink-muted hover:bg-card-manila hover:text-ink"
                >
                  <Plus className="inline h-3 w-3" />1m
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onReset(timer.id)}
              title="Reset timer"
              aria-label="Reset timer"
              className={`m3-btn rounded-full p-2 ${
                timer.finished
                  ? 'text-white/90 hover:bg-white/20'
                  : 'text-ink-muted hover:bg-card-manila hover:text-ink'
              }`}
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onDismiss(timer.id)}
              title="Dismiss timer"
              aria-label="Dismiss timer"
              className={`m3-btn rounded-full p-2 ${
                timer.finished
                  ? 'text-white/90 hover:bg-white/20'
                  : 'text-ink-muted hover:bg-card-manila hover:text-ink'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </aside>
  );
}
