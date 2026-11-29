// The Fable allowance drawn as the claude-statusline command draws its `7d` segment.
import { percentage, roundHalfEven, secondsTo, timeTo } from './numbers'
import { ALERT, CRITICAL, DIM, ELAPSED_BG, OK, TRACK_BG, TRACK_FG, WARN, paint } from './sgr'
import type { Allowance } from './usage'

const WEEK_SECONDS = 604_800
const CELLS = 6

export type FableLook = {
  nowMs: number
  /** False when the command wrote without colour: no codes and no meter. */
  colour: boolean
  /** The percentage dimmed and followed by `?`. */
  stale: boolean
  /** The time to the reset after the percentage. */
  withTime: boolean
}

const clamp = (pct: number) => Math.min(100, Math.max(0, pct))

/** Cells for a percentage: rounded half to even, at least one above zero. */
function cells(pct: number): number {
  const n = roundHalfEven((clamp(pct) * CELLS) / 100)
  return pct > 0 ? Math.max(1, n) : n
}

/** Ahead of the clock by more than 5 is alert, within 5 warn, behind OK. */
function pace(used: number, elapsed: number): string {
  const diff = clamp(used) - elapsed
  if (diff > 5) return ALERT
  if (diff >= -5) return WARN
  return OK
}

function level(pct: number): string {
  if (pct >= 80) return CRITICAL
  if (pct >= 60) return WARN
  return OK
}

/** Usage in each cell's foreground, the elapsed part of the week in its background. */
function meter(used: number, elapsed: number): string {
  const fg = pace(used, elapsed)
  const usedCells = cells(used)
  const elapsedCells = cells(elapsed)
  let out = ''
  for (let i = 0; i < CELLS; i++) {
    out += `\x1b[${i < usedCells ? fg : TRACK_FG};${i < elapsedCells ? ELAPSED_BG : TRACK_BG}m▀`
  }
  return `${out}\x1b[0m`
}

/** The separator and the segment, to put where the slot marker stands. */
export function fableSegment(fable: Allowance, look: FableLook): string {
  const { colour, nowMs } = look
  const elapsed = clamp((1 - (fable.resetsAt - nowMs) / 1000 / WEEK_SECONDS) * 100)
  const pct = percentage(fable.percent)
  let out = ` ${paint(colour, DIM, '│')} ${paint(colour, DIM, 'Fable')}`
  if (colour) out += ` ${meter(fable.percent, elapsed)}`
  out += ' ' + (look.stale ? paint(colour, DIM, `${pct}?`) : paint(colour, level(fable.percent), pct))
  if (look.withTime) out += ` ${paint(colour, DIM, timeTo(secondsTo(fable.resetsAt / 1000, nowMs)))}`
  return out
}
