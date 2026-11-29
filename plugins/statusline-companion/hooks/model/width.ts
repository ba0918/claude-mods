// The width of a line in terminal cells, counted as the claude-statusline command counts it,
// so that the mod and the command agree on what fits.
import { WIDE } from './wide'

/** An SGR sequence, or a marker of any version: neither takes a cell. */
const INVISIBLE = /\x1b\[[0-9;]*m|\x1b\]7777;[^\x07]*\x07/g

function isWide(cp: number): boolean {
  let lo = 0
  let hi = WIDE.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const [from, to] = WIDE[mid]!
    if (to < cp) lo = mid + 1
    else if (from > cp) hi = mid - 1
    else return true
  }
  return false
}

/** 2 cells for a character of East Asian Width W, F or A, 1 for any other. */
export function displayWidth(text: string): number {
  let cells = 0
  for (const ch of text.replace(INVISIBLE, '')) cells += isWide(ch.codePointAt(0)!) ? 2 : 1
  return cells
}
