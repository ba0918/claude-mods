// One agent's row: what it shows, the column widths every row on screen
// shares, and the row drawn in those columns.

import type { AgentInfo } from 'claude-code'
import { cellWidth, cutToCells, padEnd, padStart } from './cells'
import { effortOf, elapsedText, levelOf, modelName, percentOf, tokenText } from './figures'
import type { Level } from './figures'
import type { Span, Style } from './sgr'

export type RowAgent = Pick<
  AgentInfo,
  'type' | 'label' | 'model' | 'effort' | 'lastRequest' | 'taskStatus' | 'tokenCount' | 'contextWindowSize'
>

/** What one row shows, as plain text. */
export type Parts = {
  type: string
  task: string
  /** The model's name; empty when the agent has none. */
  model: string
  effort?: string
  outcome?: 'failed' | 'stopped'
  /** The share of the context window, 0 to 1, for the bar; undefined without a window. */
  share?: number
  percent?: number
  tokens: string
  elapsed: string
}

// C0 and C1 control characters, escape included: the label is a model's text,
// and the body is the one prop whose escape sequences are drawn.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g
const printable = (text: string) => text.replace(CONTROL, '')

export function partsOf(agent: RowAgent, elapsedMs: number): Parts {
  const percent = percentOf(agent.tokenCount, agent.contextWindowSize)
  const hasModel = agent.model !== undefined && agent.model !== ''
  return {
    type: printable(agent.type),
    task: printable(agent.label.split('\n')[0] ?? ''),
    model: hasModel ? modelName(agent.model ?? '') : '',
    effort: hasModel ? effortOf(agent) : undefined,
    outcome: !hasModel ? undefined : agent.taskStatus === 'failed' ? 'failed' : agent.taskStatus === 'killed' ? 'stopped' : undefined,
    share: percent === undefined ? undefined : Math.min(1, Math.max(0, agent.tokenCount / (agent.contextWindowSize ?? 1))),
    percent,
    tokens: tokenText(agent.tokenCount),
    elapsed: elapsedText(elapsedMs),
  }
}

const BAR = 6
const PERCENT = 4
const EFFORT_SEPARATOR = ' · '
const SEPARATOR = ' │ '
/** Cells between the type and the task. */
const GAP = 2
/** Below this many cells of task, groups are dropped. */
const MIN_TASK = 20

function modelText(parts: Parts): string {
  if (parts.model === '') return ''
  const effort = parts.effort === undefined ? '' : `${EFFORT_SEPARATOR}${parts.effort}`
  const outcome = parts.outcome === undefined ? '' : ` ${parts.outcome}`
  return `${parts.model}${effort}${outcome}`
}

export type Group = 'model' | 'gauge' | 'elapsed'

/** The widths every row on screen shares, and the groups they show. */
export type Layout = {
  columns: number
  type: number
  task: number
  model: number
  /** Whether any row has a window, so that the gauge holds the bar and the percentage. */
  hasBar: boolean
  tokens: number
  elapsed: number
  groups: readonly Group[]
}

const widest = (texts: readonly string[]) => texts.reduce((most, text) => Math.max(most, cellWidth(text)), 0)

function gaugeWidth(layout: Pick<Layout, 'hasBar' | 'tokens'>): number {
  const bar = layout.hasBar ? BAR + 1 + PERCENT : 0
  if (layout.tokens === 0) return bar
  return bar + (layout.hasBar ? 1 : 0) + layout.tokens
}

/** The groups before the type and the task, in drawing order. */
const ORDER: readonly Group[] = ['gauge', 'model', 'elapsed']
/** The order in which groups are dropped when the task gets too few cells. */
const DROP: readonly Group[] = ['elapsed', 'gauge', 'model']

/**
 * The widths of the rows of these agents in `columns` cells: each column as
 * wide as its widest value, the task, last, what is left. A group that is
 * empty in every row is left out; while the task would get fewer than 20 cells
 * the elapsed time, then the gauge, then the model are dropped.
 */
export function layoutOf(rows: readonly Parts[], columns: number): Layout {
  const base = {
    columns,
    type: widest(rows.map(row => row.type)),
    model: widest(rows.map(modelText)),
    hasBar: rows.some(row => row.percent !== undefined),
    tokens: widest(rows.map(row => row.tokens)),
    elapsed: widest(rows.map(row => row.elapsed)),
  }
  const widths: Record<Group, number> = { model: base.model, gauge: gaugeWidth(base), elapsed: base.elapsed }
  let groups = ORDER.filter(group => widths[group] > 0)
  const taskRoom = (shown: readonly Group[]) => {
    const before = shown.reduce((sum, group) => sum + widths[group] + SEPARATOR.length, 0)
    return columns - before - base.type - (base.type > 0 ? GAP : 0)
  }
  for (const dropped of DROP) {
    if (taskRoom(groups) >= MIN_TASK) break
    groups = groups.filter(group => group !== dropped)
  }
  return { ...base, task: Math.max(0, taskRoom(groups)), groups }
}

/** Whether two layouts draw the same columns. */
export function sameLayout(a: Layout, b: Layout): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

const OK = '38;2;140;194;74'
const WARN = '38;2;220;200;60'
const ALERT = '38;2;220;60;60'
const TRACK = '48;2;55;55;55'
const LEVEL: Record<Level, Style> = { ok: { fg: OK }, warn: { fg: WARN }, alert: { fg: ALERT, isBold: true } }
const DIM: Style = { isDim: true }

const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉']

function barText(share: number): string {
  const eighths = Math.floor(share * BAR * 8)
  const full = Math.min(BAR, Math.floor(eighths / 8))
  const part = full < BAR ? (EIGHTHS[eighths % 8] ?? '') : ''
  return padEnd('█'.repeat(full) + part, BAR)
}

function modelSpans(parts: Parts, width: number): Span[] {
  if (parts.model === '') return [{ text: ' '.repeat(width) }]
  const spans: Span[] = [{ text: parts.model }]
  if (parts.effort !== undefined) spans.push({ text: EFFORT_SEPARATOR, style: DIM }, { text: parts.effort })
  if (parts.outcome !== undefined) spans.push({ text: ' ' }, { text: parts.outcome, style: { fg: ALERT } })
  spans.push({ text: ' '.repeat(Math.max(0, width - cellWidth(modelText(parts)))) })
  return spans
}

function gaugeSpans(parts: Parts, layout: Layout): Span[] {
  const spans: Span[] = []
  if (layout.hasBar) {
    if (parts.percent === undefined || parts.share === undefined) spans.push({ text: ' '.repeat(BAR + 1 + PERCENT) })
    else {
      const level = LEVEL[levelOf(parts.percent)]
      spans.push(
        { text: barText(parts.share), style: { bg: TRACK, fg: level.fg } },
        { text: ' ' },
        { text: padStart(`${parts.percent}%`, PERCENT), style: level },
      )
    }
    if (layout.tokens > 0) spans.push({ text: ' ' })
  }
  if (layout.tokens > 0) spans.push({ text: padEnd(parts.tokens, layout.tokens), style: DIM })
  return spans
}

/** The row in the layout's columns, as styled spans. */
export function rowSpans(parts: Parts, layout: Layout): Span[] {
  const spans: Span[] = []
  for (const group of layout.groups) {
    if (group === 'gauge') spans.push(...gaugeSpans(parts, layout))
    if (group === 'model') spans.push(...modelSpans(parts, layout.model))
    if (group === 'elapsed') spans.push({ text: padStart(parts.elapsed, layout.elapsed), style: DIM })
    spans.push({ text: SEPARATOR, style: DIM })
  }
  if (layout.type > 0) spans.push({ text: padEnd(parts.type, layout.type), style: DIM }, { text: ' '.repeat(GAP) })
  spans.push({ text: cutToCells(parts.task, layout.task) })
  return spans
}
