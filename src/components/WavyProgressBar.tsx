'use client';

import { useId } from 'react';

export interface WavyProgressBarProps {
  /** Completion percentage from 0 to 100 */
  progressPct: number;
  /** Visual theme: 'dark' for Cook Mode, 'light' for TimerBar on white cards */
  variant?: 'dark' | 'light';
  /** Pause horizontal wave motion (e.g., when a timer is paused) */
  paused?: boolean;
  /** Clip-path transition duration in milliseconds */
  transitionMs?: number;
  className?: string;
}

/**
 * Pure GPU-composited Material 3 Expressive Wavy Progress Indicator.
 * Uses `translate3d(-32px, 0, 0)` on an overscanned SVG sine-wave pattern
 * clipped via `clip-path: inset(...)` — zero layout reflow, zero main-thread repaint.
 */
export function WavyProgressBar({
  progressPct,
  variant = 'dark',
  paused = false,
  transitionMs = 420,
  className = '',
}: WavyProgressBarProps) {
  const rawId = useId();
  const patternId = `m3-wave-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const clamped = Math.max(0, Math.min(100, Number.isFinite(progressPct) ? progressPct : 0));
  const rightInset = Math.max(0, 100 - clamped);

  const isDark = variant === 'dark';
  const heightPx = isDark ? 10 : 8;
  const strokeColor = isDark ? '#A8C7FA' : '#0B57D0';
  const strokeWidth = isDark ? 3.2 : 2.6;
  const wavePath = isDark
    ? 'M 0 5 Q 4 1, 8 5 T 16 5 T 24 5 T 32 5'
    : 'M 0 4 Q 4 1, 8 4 T 16 4 T 24 4 T 32 4';
  const trackBgClass = isDark ? 'bg-[#282C35]' : 'bg-m3-primary-container/60';
  const heightClass = isDark ? 'h-2.5' : 'h-2';
  const easing = transitionMs >= 800 ? 'linear' : 'var(--m3-spring-default)';

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative w-full overflow-hidden rounded-full ${heightClass} ${trackBgClass} ${className}`}
    >
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          clipPath: `inset(0 ${rightInset}% 0 0 round 9999px)`,
          transition: `clip-path ${transitionMs}ms ${easing}`,
        }}
      >
        <svg
          aria-hidden="true"
          data-paused={paused ? 'true' : undefined}
          className={`m3-wave-svg block h-full ${isDark ? 'm3-wave-svg-dark' : 'm3-wave-svg-light'}`}
          style={{ width: 'calc(100% + 32px)' }}
          preserveAspectRatio="none"
        >
          <defs>
            <pattern
              id={patternId}
              width="32"
              height={heightPx}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={wavePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
              />
            </pattern>
          </defs>
          <rect width="100%" height={heightPx} fill={`url(#${patternId})`} />
        </svg>
      </div>
    </div>
  );
}
