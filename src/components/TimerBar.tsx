'use client';

import { BellRing, Pause, Play, Plus, RotateCcw, Timer, X } from 'lucide-react';
import { formatCountdown } from '@/lib/timers';
import type { ActiveTimer } from '@/lib/types';
import { WavyProgressBar } from './WavyProgressBar';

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
      className="no-print fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] left-4 right-4 z-40 flex flex-col gap-2.5 md:bottom-24 md:left-auto md:right-6 md:w-80"
    >
      {timers.map((timer) => {
        const elapsedSeconds = Math.max(0, timer.totalSeconds - timer.remainingSeconds);
        const pct =
          timer.totalSeconds > 0
            ? Math.max(0, Math.min(100, (elapsedSeconds / timer.totalSeconds) * 100))
            : 0;
        return (
          <div
            key={timer.id}
            className={`animate-slide-up rounded-[24px] ${timer.finished ? 'm3-timer-halo' : ''}`}
          >
            <div
              className={`overflow-hidden rounded-[24px] border shadow-toolbar transition-colors duration-200 ease-m3 ${
                timer.finished
                  ? 'border-transparent bg-m3-error text-white'
                  : 'border-paper-border bg-white text-ink'
              }`}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold opacity-85">
                    {timer.finished ? (
                      <BellRing className="m3-bell-ring h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Timer className="h-3.5 w-3.5 shrink-0 text-m3-primary" />
                    )}
                    <span className="truncate">{timer.recipeTitle}</span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold tracking-tight tabular-nums">
                      {timer.finished ? 'Done!' : formatCountdown(timer.remainingSeconds)}
                    </span>
                    <span className="truncate text-xs opacity-75">{timer.label}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {!timer.finished && (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggle(timer.id)}
                        aria-label={timer.running ? 'Pause timer' : 'Resume timer'}
                        className={`m3-btn p-2.5 ${
                          timer.running
                            ? 'rounded-[12px] bg-m3-primary text-white'
                            : 'rounded-full bg-m3-primary-container text-m3-on-primary-container'
                        }`}
                      >
                        {timer.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddMinute(timer.id)}
                        title="Add 1 minute"
                        aria-label="Add 1 minute"
                        className="m3-btn rounded-full bg-m3-surface-container px-2.5 py-1.5 font-mono text-xs font-bold text-ink hover:bg-m3-surface-container-high"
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
                        ? 'text-white/95 hover:bg-white/20'
                        : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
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
                        ? 'text-white/95 hover:bg-white/20'
                        : 'text-ink-muted hover:bg-m3-surface-container-high hover:text-ink'
                    }`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Pure-GPU M3 Expressive Wavy Progress Indicator */}
              {!timer.finished && (
                <div className="bg-m3-surface-container px-4 pb-2.5 pt-1">
                  <WavyProgressBar
                    progressPct={pct}
                    variant="light"
                    paused={!timer.running}
                    transitionMs={1000}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
