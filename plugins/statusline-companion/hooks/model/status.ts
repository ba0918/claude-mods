// The status line the claude-statusline command printed, rewritten at the places its markers
// mark: the cache countdown, the Fable allowance and the warning.
import { fableSegment } from './fable'
import { SECONDS_BELOW, countdown, secondsTo, timeTo } from './numbers'
import { YELLOW, hasColour, paint } from './sgr'
import { isStale } from './usage'
import type { Kept } from './usage'
import { displayWidth } from './width'

const PREFIX = '\x1b]7777;claude-statusline/1;'
const SLOT = `${PREFIX}slot=fable\x07`
const WARN_ROW = `${PREFIX}row=warn\x07`
/** An opening half of 1 to 12 digits, then text with no escape, then the closing half. */
const CACHE = /\x1b\]7777;claude-statusline\/1;cache-exp=(\d{1,12})\x07[^\x1b]*?\x1b\]7777;claude-statusline\/1;end\x07/g

const WORDS = 'usage.limits.Fable'

export type View = {
  nowMs: number
  /** The width of the status line's row. */
  columns: number
  /** The result of the last request that succeeded, if any. */
  kept: Kept | undefined
}

export type Rewrite = {
  text: string
  /** The text holds a slot marker the mod accepts. */
  hasSlot: boolean
  /** The epoch millisecond at which a countdown may first read differently, if one is on screen. */
  nextChangeAt: number | undefined
}

/** When the countdown to `expires` next changes, or `undefined` once it reads `now`. */
function nextChange(expires: number, nowMs: number): number | undefined {
  const left = secondsTo(expires, nowMs)
  if (left <= 0) return undefined
  const next = left >= SECONDS_BELOW ? Math.max(SECONDS_BELOW - 1, 60 * Math.floor(left / 60) - 1) : left - 1
  // The first millisecond at which the whole seconds left are `next`.
  return (expires - (next + 1)) * 1000 + 1
}

function countdowns(line: string, nowMs: number, form: (seconds: number) => string): string {
  return line.replace(CACHE, (_, digits: string) => {
    const expires = Number(digits)
    return `${PREFIX}cache-exp=${digits}\x07${form(secondsTo(expires, nowMs))}${PREFIX}end\x07`
  })
}

/** The command's line with its accepted markers worked on; any other text as it came. */
export function rewrite(text: string, view: View): Rewrite {
  const ending = text.endsWith('\n') ? '\n' : ''
  const lines = text.slice(0, text.length - ending.length).split('\n')
  const expiries = lines.flatMap(line => [...line.matchAll(CACHE)].map(m => Number(m[1])))
  const slotLine = lines.findIndex(line => line.endsWith(SLOT))
  const hasWarnRow = lines.at(-1)!.startsWith(WARN_ROW)
  if (expiries.length === 0 && slotLine < 0 && !hasWarnRow) {
    return { text, hasSlot: false, nextChangeAt: undefined }
  }

  const { nowMs, columns, kept } = view
  const colour = hasColour(text)
  const out = lines.map(line => {
    if (line.search(CACHE) < 0) return line
    const withSeconds = countdowns(line, nowMs, countdown)
    return displayWidth(withSeconds) <= columns ? withSeconds : countdowns(line, nowMs, timeTo)
  })

  if (slotLine >= 0 && kept?.fable) {
    const head = out[slotLine]!.slice(0, -SLOT.length)
    const look = { nowMs, colour, stale: isStale(kept, nowMs) }
    const fits = [true, false]
      .map(withTime => head + fableSegment(kept.fable!, { ...look, withTime }))
      .find(line => displayWidth(line) <= columns)
    if (fits !== undefined) out[slotLine] = fits
  }

  if (kept !== undefined && kept.fable === null) {
    if (hasWarnRow) out[out.length - 1] += ` ${paint(colour, YELLOW, WORDS)}`
    else out.push(paint(colour, YELLOW, `❗ ${WORDS}`))
  }

  const changes = expiries.map(expires => nextChange(expires, nowMs)).filter(at => at !== undefined)
  return {
    text: out.join('\n') + ending,
    hasSlot: slotLine >= 0,
    nextChangeAt: changes.length === 0 ? undefined : Math.min(...changes),
  }
}
