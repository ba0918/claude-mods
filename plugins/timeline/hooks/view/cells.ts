// Widths of text in terminal cells, for rows whose columns must line up.

/** Code point ranges drawn in no cell: combining marks, zero-width spaces and joiners, variation selectors. */
const ZERO: readonly (readonly [number, number])[] = [
  [0x0300, 0x036f],
  [0x200b, 0x200f],
  [0x3099, 0x309a],
  [0xfe00, 0xfe0f],
  [0xe0100, 0xe01ef],
]

/**
 * Code point ranges drawn in two cells: East Asian wide and fullwidth. Ambiguous-width
 * glyphs (`●`, `━`, `…`) are left at one cell, as terminals draw them by default.
 */
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xa960, 0xa97f],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f900, 0x1f9ff],
  [0x20000, 0x3fffd],
]

const within = (ranges: readonly (readonly [number, number])[], code: number) => ranges.some(([low, high]) => code >= low && code <= high)

function charWidth(char: string): number {
  const code = char.codePointAt(0) ?? 0
  if (within(ZERO, code)) return 0
  return within(WIDE, code) ? 2 : 1
}

/** How many terminal cells the text takes. */
export function cellWidth(text: string): number {
  let width = 0
  for (const char of text) width += charWidth(char)
  return width
}

/** The text cut to at most `width` cells, ending with `…` when it was cut. */
export function cutToCells(text: string, width: number): string {
  if (cellWidth(text) <= width) return text
  if (width <= 0) return ''
  let kept = ''
  let used = 0
  for (const char of text) {
    const next = charWidth(char)
    if (used + next > width - 1) break
    kept += char
    used += next
  }
  return `${kept}…`
}

/**
 * Parts of one line cut to at most `width` cells as one text: the part where
 * the width ends is cut with `…`, and every part after it is empty.
 */
export function cutSegments(parts: readonly string[], width: number): string[] {
  if (cellWidth(parts.join('')) <= width) return [...parts]
  let room = Math.max(0, width - 1)
  let isCut = false
  return parts.map(part => {
    if (isCut) return ''
    if (cellWidth(part) <= room) {
      room -= cellWidth(part)
      return part
    }
    isCut = true
    let kept = ''
    for (const char of part) {
      if (charWidth(char) > room) break
      kept += char
      room -= charWidth(char)
    }
    return `${kept}…`
  })
}

/** The text right-aligned in a column of `width` cells: spaces before it, none after. */
export function alignRight(text: string, width: number): string {
  return ' '.repeat(Math.max(0, width - cellWidth(text))) + text
}

/** Cells between a row's left part and its right column. */
export const GAP = 2

/** Cells left for a row's cut text in `width`, once its fixed cells and a right column of `right` cells are taken. */
export function roomLeft(width: number, fixed: number, right: number): number {
  return Math.max(1, width - fixed - (right > 0 ? GAP + right : 0))
}
