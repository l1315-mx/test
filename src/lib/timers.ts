import type { TimerSegment } from './types';

// Matches durations like "25 minutes", "15–20 min", "1 hour 15 minutes", "45 seconds", "1.5 hrs"
const DURATION_REGEX =
  /\b(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\s*(?:and\s*)?(?:(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m))?|(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?))\b/gi;

function unitToSeconds(unit: string): number {
  const u = unit.toLowerCase();
  if (u.startsWith('h')) return 3600;
  if (u.startsWith('m')) return 60;
  return 1;
}

export function parseStepTimers(stepText: string): TimerSegment[] {
  const segments: TimerSegment[] = [];
  let lastIndex = 0;

  for (const match of stepText.matchAll(DURATION_REGEX)) {
    const fullMatch = match[0];
    const startIndex = match.index ?? 0;

    if (startIndex > lastIndex) {
      segments.push({
        type: 'text',
        text: stepText.slice(lastIndex, startIndex),
      });
    }

    let seconds = 0;
    if (match[1]) {
      const hours = parseFloat(match[1]);
      const mins = match[2] ? parseFloat(match[2]) : 0;
      seconds = Math.round(hours * 3600 + mins * 60);
    } else if (match[3] && match[5]) {
      // For ranges like "15–20 minutes", use the lower bound so you don't overcook
      const val = parseFloat(match[3]);
      seconds = Math.round(val * unitToSeconds(match[5]));
    }

    if (seconds >= 5 && seconds <= 86400) {
      segments.push({
        type: 'timer',
        text: fullMatch,
        seconds,
        label: fullMatch,
      });
    } else {
      segments.push({ type: 'text', text: fullMatch });
    }

    lastIndex = startIndex + fullMatch.length;
  }

  if (lastIndex < stepText.length) {
    segments.push({
      type: 'text',
      text: stepText.slice(lastIndex),
    });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text: stepText }];
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  sharedAudioCtx = new AudioCtx();
  return sharedAudioCtx;
}

/**
 * Call inside a synchronous user gesture (e.g. starting a timer) to unlock
 * Web Audio playback on iOS Safari / mobile browsers before a timer finishes.
 */
export function unlockTimerAudio(): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore if audio is unavailable
  }
}

export function playTimerChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    const triggerChime = () => {
      const notes = [587.33, 880, 1174.66]; // Warm D5-A5-D6 kitchen bell chord
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.14;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.75);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.8);
      });
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(triggerChime).catch(() => {});
    } else {
      triggerChime();
    }
  } catch {
    // Audio playback blocked by browser autoplay policy
  }
}
