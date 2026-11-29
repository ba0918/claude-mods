// Styled text as SGR codes, each style ended by the code that undoes it alone,
// so that the emphasis Claude Code puts on a selected row is not cancelled by a
// full reset.

export type Style = {
  isDim?: boolean
  isBold?: boolean
  /** Foreground, as SGR parameters (`38;2;r;g;b`). */
  fg?: string
  /** Background, as SGR parameters (`48;2;r;g;b`). */
  bg?: string
}

export type Span = { text: string; style?: Style }

function codes(style: Style): { open: string[]; close: string[] } {
  const open: string[] = []
  const close: string[] = []
  if (style.isBold) open.push('1')
  if (style.isDim) open.push('2')
  if (style.isBold || style.isDim) close.push('22')
  if (style.bg !== undefined) {
    open.push(style.bg)
    close.push('49')
  }
  if (style.fg !== undefined) {
    open.push(style.fg)
    close.push('39')
  }
  return { open, close }
}

/** The spans without the whitespace at their end, styled or not. */
function trimEnd(spans: readonly Span[]): Span[] {
  const kept = [...spans]
  while (kept.length > 0) {
    const last = kept[kept.length - 1]!
    const text = last.text.trimEnd()
    if (text !== '') {
      kept[kept.length - 1] = { ...last, text }
      break
    }
    kept.pop()
  }
  return kept
}

/** The spans as one line of text with SGR codes, with no trailing whitespace. */
export function toSgr(spans: readonly Span[]): string {
  return trimEnd(spans)
    .map(({ text, style }) => {
      if (style === undefined || text === '') return text
      const { open, close } = codes(style)
      return open.length === 0 ? text : `\x1b[${open.join(';')}m${text}\x1b[${close.join(';')}m`
    })
    .join('')
}
