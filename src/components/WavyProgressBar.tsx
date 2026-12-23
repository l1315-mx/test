'use client';

import { useId } from 'react';

export interface WavyProgressBarProps {
  /** Completion percentage from 0 to 100 */
  progressPct: number;
  /** Visual theme: 'dark' for Cook Mode, 'light' for TimerBar on white cards */
  variant?: 'dark' | 'light';
  /** Pause horizontal wave motion (e.g., when a timer is paused) */
  paused?: boolean;
  /** Progress fill transition duration in milliseconds */
  transitionMs?: number;
  className?: string;
}

/**
 * Material 3 Expressive Wavy Linear Progress Indicator.
 * - Active portion grows left-to-right with an animated GPU-composited SVG sine wave
 *   (`translate3d(-32px, 0, 0)`), clipped reliably across Safari/iOS WebKit, Chrome, and Firefox
 *   via an isolated `overflow-hidden` flex item.
 * - Inactive portion displays a clean flat M3 track with a 4px gap and subtle end-stop dot
 *   so elapsed vs. remaining progress is unmistakable at any percentage.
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

  const isDark = variant === 'dark';
  const heightPx = isDark ? 10 : 8;
  const strokeColor = isDark ? '#A8C7FA' : '#0B57D0';
  const strokeWidth = isDark ? 3.2 : 2.6;
  const wavePath = isDark
    ? 'M 0 5 Q 4 1, 8 5 T 16 5 T 24 5 T 32 5'
    : 'M 0 4 Q 4 1, 8 4 T 16 4 T 24 4 T 32 4';
  const trackBgClass = isDark ? 'bg-[#363B47]' : 'bg-m3-primary-container';
  const stopDotClass = isDark ? 'bg-[#A8C7FA]/85' : 'bg-m3-primary/75';
  const heightClass = isDark ? 'h-2.5' : 'h-2';
  const easing = transitionMs >= 800 ? 'linear' : 'var(--m3-spring-default)';

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative flex w-full items-center ${heightClass} ${className}`}
    >
      {/* Active Wavy Progress Fill (grows smoothly from 0% to 100%) */}
      <div
        className="relative h-full shrink-0 overflow-hidden"
        style={{
          width: `${clamped}%`,
          isolation: 'isolate',
          transition: `width ${transitionMs}ms ${easing}`,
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

      {/* Remaining Flat M3 Expressive Track (starts cleanly after active wave) */}
      {clamped < 100 && (
        <div
          className={`relative h-1 min-w-0 flex-1 rounded-full ${trackBgClass} ${
            clamped > 0.5 ? 'ml-1' : ''
          }`}
        >
          {clamped < 97 && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute right-0.5 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full ${stopDotClass}`}
            />
          )}
        </div>
      )}
    </div>
  );
}
