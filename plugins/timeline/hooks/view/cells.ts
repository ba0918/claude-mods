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
  [0x231a, 0x231b],
  [0x2329, 0x232a],
  [0x23e9, 0x23ec],
  [0x23f0, 0x23f0],
  [0x23f3, 0x23f3],
  [0x25fd, 0x25fe],
  [0x2614, 0x2615],
  [0x2648, 0x2653],
  [0x267f, 0x267f],
  [0x2693, 0x2693],
  [0x26a1, 0x26a1],
  [0x26aa, 0x26ab],
  [0x26bd, 0x26be],
  [0x26c4, 0x26c5],
  [0x26ce, 0x26ce],
  [0x26d4, 0x26d4],
  [0x26ea, 0x26ea],
  [0x26f2, 0x26f3],
  [0x26f5, 0x26f5],
  [0x26fa, 0x26fa],
  [0x26fd, 0x26fd],
  [0x2705, 0x2705],
  [0x270a, 0x270b],
  [0x2728, 0x2728],
  [0x274c, 0x274c],
  [0x274e, 0x274e],
  [0x2753, 0x2755],
  [0x2757, 0x2757],
  [0x2795, 0x2797],
  [0x27b0, 0x27b0],
  [0x27bf, 0x27bf],
  [0x2b1b, 0x2b1c],
  [0x2b50, 0x2b50],
  [0x2b55, 0x2b55],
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
  [0x16fe0, 0x16fe4],
  [0x17000, 0x18cd5],
  [0x1b000, 0x1b2fb],
  [0x1f004, 0x1f004],
  [0x1f0cf, 0x1f0cf],
  [0x1f18e, 0x1f18e],
  [0x1f191, 0x1f19a],
  [0x1f200, 0x1f202],
  [0x1f210, 0x1f23b],
  [0x1f240, 0x1f248],
  [0x1f250, 0x1f251],
  [0x1f260, 0x1f265],
  [0x1f300, 0x1f64f],
  [0x1f680, 0x1f6c5],
  [0x1f6cc, 0x1f6cc],
  [0x1f6d0, 0x1f6d2],
  [0x1f6d5, 0x1f6d7],
  [0x1f6dc, 0x1f6df],
  [0x1f6eb, 0x1f6ec],
  [0x1f6f4, 0x1f6fc],
  [0x1f7e0, 0x1f7eb],
  [0x1f7f0, 0x1f7f0],
  [0x1f90c, 0x1f9ff],
  [0x1fa70, 0x1faff],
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

/** A run of narrow characters stays one piece; every wide character is a piece of its own. */
function wideApart(word: string): string[] {
  const pieces: string[] = []
  let run = ''
  for (const char of word) {
    if (cellWidth(char) < 2) {
      run += char
      continue
    }
    if (run !== '') pieces.push(run)
    run = ''
    pieces.push(char)
  }
  if (run !== '') pieces.push(run)
  return pieces
}

/**
 * The whole text as lines of at most `width` cells, the first of at most
 * `firstWidth`: broken at spaces and between wide characters, a word wider than
 * its line broken between characters, and a new line at every line break. Nothing of the text is
 * dropped but the spaces at a wrap point and at the end of a line.
 */
export function wrapToCells(text: string, width: number, firstWidth = width): string[] {
  const lines: string[] = []
  const room = () => Math.max(1, lines.length === 0 ? firstWidth : width)
  for (const paragraph of text.split('\n')) {
    let line = ''
    // Set at a wrap point, so the spaces there are dropped and a paragraph's own indentation is kept.
    let isWrapped = false
    const flush = (wraps: boolean) => {
      lines.push(line.trimEnd())
      line = ''
      isWrapped = wraps
    }
    // A wide character is a word of its own: text without spaces between words breaks between its characters.
    for (const word of paragraph.split(/(?<= )/).flatMap(wideApart)) {
      if (line.trim() !== '' && cellWidth(line + word.trimEnd()) > room()) flush(true)
      for (const char of word) {
        if (line !== '' && char !== ' ' && cellWidth(line + char) > room()) flush(true)
        if (line === '' && char === ' ' && isWrapped) continue
        line += char
      }
    }
    flush(false)
  }
  return text === '' ? [] : lines
}

/**
 * A line of a title, figures after it and a trailing title, fitted to `width`
 * cells. The figures are kept whole. The title is cut first, down to `floor`
 * cells; then the trailing title, `separator` included, is cut, or dropped when
 * nothing of it would show; then the title is cut below the floor.
 */
export function fitTitles(
  line: { title: string; figures: string; trailing: string; separator: string },
  width: number,
  floor: number,
): { title: string; trailing: string } {
  const trailing = line.trailing === '' ? '' : `${line.separator}${line.trailing}`
  const room = width - cellWidth(line.figures)
  if (cellWidth(line.title) + cellWidth(trailing) <= room) return { title: line.title, trailing }
  const titleRoom = Math.min(room, Math.max(Math.min(floor, cellWidth(line.title)), room - cellWidth(trailing)))
  const title = cutToCells(line.title, Math.max(0, titleRoom))
  const trailingRoom = room - cellWidth(title)
  if (trailing === '' || trailingRoom >= cellWidth(trailing)) return { title, trailing }
  // A separator and an ellipsis alone say nothing: the trailing title is dropped then.
  if (trailingRoom < cellWidth(line.separator) + 2) return { title, trailing: '' }
  return { title, trailing: `${line.separator}${cutToCells(line.trailing, trailingRoom - cellWidth(line.separator))}` }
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
