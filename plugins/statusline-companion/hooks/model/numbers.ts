// How numbers are written, as the claude-statusline command writes them, and the cache
// countdown, which adds seconds below five minutes.

/** Whole seconds from `nowMs` to the epoch second `epoch`, truncated toward zero. */
export function secondsTo(epoch: number, nowMs: number): number {
  // Adding zero turns the -0 that truncating -0.4 leaves into 0.
  return Math.trunc((epoch * 1000 - nowMs) / 1000) + 0
}

const two = (n: number) => String(n).padStart(2, '0')

/** The command's time to an epoch second, from the whole seconds left: `now`, `42s`, `46m`, `1h05m`, `3d09h`. */
export function timeTo(seconds: number): string {
  if (seconds <= 0) return 'now'
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h${two(m % 60)}m`
  return `${Math.floor(h / 24)}d${two(h % 24)}h`
}

/** Below this many seconds the countdown shows seconds. */
export const SECONDS_BELOW = 300

/** The cache countdown: the command's form from 300 seconds, `4m12s` and `42s` below. */
export function countdown(seconds: number): string {
  if (seconds >= SECONDS_BELOW || seconds < 60) return timeTo(seconds)
  return `${Math.floor(seconds / 60)}m${two(seconds % 60)}s`
}

/** Rounded to an integer, a tie to the even neighbour, as Python's `format` does. */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value)
  const rest = value - floor
  if (rest > 0.5) return floor + 1
  if (rest < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

/** `57.5` is `58%`, and so is `58.5`. */
export function percentage(value: number): string {
  return `${roundHalfEven(value) + 0}%`
}
