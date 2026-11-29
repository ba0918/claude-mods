// The Reports tab and report details, drawn from a resumed session's stored reports.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { serialize } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { applyBatch } from '../hooks/model/tasks'
import type { Patch, Tree } from '../hooks/model/tasks'
import { cellWidth } from '../hooks/view/cells'
import { dictionary } from '../hooks/view/look'
import { PANE_ID, sessionFile } from '../hooks/model/places'
import { childrenOf, findNode, runsOf, textOf } from './drawing'
import { CONFIG_DIR, PROJECT_DIR, installWorld } from './world'
import type { World } from './world'
import type { TimelinePeriod, TimelineReport, TimelineSummary } from '../types'

const EN = dictionary('en')
const JA = dictionary('ja')
const at = (hours: number, minutes: number) => new Date(2026, 10, 29, hours, minutes).getTime()
const MINUTE = 60_000
/** The cells a row of the pane spans: the body's 60 columns less the pane's padding. */
const ROW = 58

function summary(progress: readonly string[], more: Partial<TimelineSummary> = {}): TimelineSummary {
  return { progress, uncertainties: [], userActions: [], ...more }
}

/** A 15-minute report; `headline` undefined is one stored before headlines existed. */
function quarter(h: number, m: number, headline: string | undefined, more: Partial<TimelineReport> = {}, progress: readonly string[] = [`Progress of ${h}:${m}`]): TimelineReport {
  const start = at(h, m)
  const made = summary(progress, headline === undefined ? {} : { headline })
  return { level: 'quarter', start, end: start + 15 * MINUTE, summary: made, changes: 1, parts: [], madeAt: start + 16 * MINUTE, ...more }
}

function hour(h: number, headline: string | undefined, parts: readonly number[], progress: readonly string[] = [`Progress of the hour ${h}`]): TimelineReport {
  const start = at(h, 0)
  const made = summary(progress, headline === undefined ? {} : { headline })
  return { level: 'hour', start, end: start + 60 * MINUTE, summary: made, changes: 2, parts, madeAt: start + 61 * MINUTE }
}

function treeWith(batches: readonly { at: number; patches: readonly Patch[] }[]): Tree {
  let tree: Tree = { id: 'tree-1', title: 'Auth overhaul', description: 'D', createdAt: at(0, 0), tasks: [] }
  for (const batch of batches) {
    const result = applyBatch(tree, batch.patches, batch.at)
    if (result.tree === undefined) throw new Error(result.error)
    tree = result.tree
  }
  return tree
}

type Seed = { trees?: readonly Tree[]; reports?: readonly TimelineReport[]; failed?: readonly TimelinePeriod[]; lastPromptAt?: number | null }

/** A resumed session holding these reports; its trees change only inside reported periods, so nothing is due. */
async function resumed($: Engine, world: World, seed: Seed): Promise<void> {
  const stored: StoredFile = {
    sessionId: 'session-a',
    trees: seed.trees ?? [],
    reports: seed.reports ?? [],
    failed: seed.failed ?? [],
    selected: seed.trees?.[0]?.id ?? null,
    transcriptPath: null,
    transcriptSeen: false,
    cwd: PROJECT_DIR,
    lastPromptAt: seed.lastPromptAt === undefined ? at(23, 0) : seed.lastPromptAt,
    state: 'awaiting-input',
    lastWriteAt: world.clock.now() - MINUTE,
    isEnded: true,
  }
  world.seed(sessionFile(CONFIG_DIR, 'session-a'), serialize(stored).text ?? '')
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
}

async function reportsTab($: Engine, placement: 'dock' | 'inline' = 'dock', surface: 'terminal' | 'desktop' = 'terminal') {
  const ui = await $.ui.mount({
    plugin: 'timeline',
    surface,
    component: 'Pane',
    requestId: PANE_ID,
    props: { title: 'Timeline', isFocused: true, bodyColumns: 60, placement, scroll: { offset: 0, bodyRows: 60 }, view: {} },
  })
  await ui.press({ key: 'tab-reports' })
  return ui
}

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown }

/** What a node shows: a Button's children alone, since a Button carries its children's text as its label too. */
function shown(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(shown).join('')
  if (typeof node !== 'object' || node === null) return ''
  const children = childrenOf(node)
  if ((node as Drawn).type === 'Button' && children.length === 0) return textOf(node)
  return children.map(shown).join('')
}

/** The pane's rows: the text of each direct child of its outermost Box. */
function rowsOf(drawn: unknown): string[] {
  return childrenOf(drawn).map(shown)
}

/** The pane's rows above the tabs, as text. */
async function bodyRows(ui: Awaited<ReturnType<typeof reportsTab>>): Promise<string[]> {
  return rowsOf(await ui.drawn()).slice(0, -1)
}

/** The first table row (a Box spreading its parts) whose text includes `text`. */
function tableRowWith(node: unknown, text: string): Drawn | undefined {
  if (typeof node !== 'object' || node === null) return undefined
  const element = node as Drawn
  if (element.props?.justifyContent === 'space-between' && shown(node).includes(text)) return element
  for (const child of childrenOf(node)) {
    const found = tableRowWith(child, text)
    if (found !== undefined) return found
  }
  return undefined
}

async function keysOf(ui: Awaited<ReturnType<typeof reportsTab>>, pattern: RegExp): Promise<string[]> {
  return (await ui.findAll({ type: 'Button' })).map(button => button.key ?? '').filter(key => pattern.test(key))
}

const SPEC_REPORTS = [
  quarter(0, 0, "Had the reference's screen code read"),
  quarter(0, 15, 'Wrote up the cases of proceeding without evidence'),
  hour(0, "Studied the reference's screens and wrote up the case", [at(0, 0), at(0, 15)]),
  quarter(2, 15, 'Compared the reference and the mod, and published a mock'),
]

/** A blank row between the parts of the list. */
const BLANK = ' '

describe('the Reports tab', () => {
  test('reports ending 00:15, 00:30 and 02:30 at 02:31: the hours, the reports, one gap row, and no row for 01:00–02:00', async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    await resumed($, world, { reports: SPEC_REPORTS, lastPromptAt: at(1, 30) })
    const ui = await reportsTab($)
    expect(await bodyRows(ui)).toEqual([
      'now 02:31',
      BLANK,
      '02:00–03:00',
      ' ▌02:30  Compared the reference and the mod, and publishe…',
      BLANK,
      '   no activity 1h45m (00:30–02:15)',
      BLANK,
      "00:00–01:00  Studied the reference's screens and wrote up…",
      ' ▌00:30  Wrote up the cases of proceeding without evidence',
      " ▌00:15  Had the reference's screen code read",
    ])
    await ui.unmount()
  })

  test('ten 15-minute reports over six hours, with gaps at the top, inside an hour and across hours, old reports and failed periods', async ($, on) => {
    const world = installWorld(on, { now: at(5, 40) })
    const long = 'レポートの一覧を一件一行にし、見出しをモデルに書かせるようにした'
    const reports = [
      quarter(0, 45, 'Set up the repository'),
      quarter(1, 0, 'Wrote the first tests'),
      quarter(1, 15, 'Made the first tests pass'),
      quarter(3, 0, undefined, {}, ['Old report without a headline']),
      quarter(3, 15, 'Fixed the wrapping of wide text'),
      quarter(3, 45, 'Merged the fix into main'),
      hour(3, undefined, [at(3, 0), at(3, 15), at(3, 45)], ['Old hour without a headline']),
      quarter(4, 0, 'Read the spec change'),
      quarter(4, 15, long),
      quarter(4, 45, 'Drew the tab from the new rows'),
      hour(4, 'Rebuilt the Reports tab around headlines', [at(4, 0), at(4, 15), at(4, 45)]),
      quarter(5, 0, 'Checked the tab on a real screen'),
    ]
    const failed: TimelinePeriod[] = [
      { level: 'quarter', start: at(3, 30), end: at(3, 45) },
      { level: 'hour', start: at(1, 0), end: at(2, 0) },
    ]
    await resumed($, world, { reports, failed, lastPromptAt: at(3, 20) })
    const ui = await reportsTab($)
    const rows = await bodyRows(ui)
    expect(rows).toEqual([
      'now 05:40',
      BLANK,
      '   no activity 25m (05:15–05:40)',
      BLANK,
      '05:00–06:00',
      ' ▌05:15  Checked the tab on a real screen',
      BLANK,
      '04:00–05:00  Rebuilt the Reports tab around headlines',
      ' ▌05:00  Drew the tab from the new rows',
      BLANK,
      '   no activity 15m (04:30–04:45)',
      BLANK,
      ' ▌04:30  レポートの一覧を一件一行にし、見出しをモデルに書…',
      ' ▌04:15  Read the spec change',
      BLANK,
      '03:00–04:00  Old hour without a headline',
      ' ▌04:00  Merged the fix into main',
      `  03:45  ${EN.reportFailed}`,
      ' ▌03:30  Fixed the wrapping of wide text',
      ' ▌03:15  Old report without a headline',
      BLANK,
      '   no activity 1h30m (01:30–03:00)',
      BLANK,
      `01:00–02:00  ${EN.reportFailed}`,
      ' ▌01:30  Made the first tests pass',
      ' ▌01:15  Wrote the first tests',
      BLANK,
      '00:00–01:00',
      ' ▌01:00  Set up the repository',
    ])
    for (const row of rows) expect(cellWidth(row)).toBeLessThanOrEqual(ROW)
    expect(rows.some((row, index) => row === BLANK && rows[index + 1] === BLANK)).toBe(false)
    expect(rows.at(-1)).not.toBe(BLANK)
    await ui.unmount()
  })

  test('a long headline is cut on its one row with an ellipsis, and no progress sentence is shown', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    const long = 'word '.repeat(60).trim()
    await resumed($, world, { reports: [quarter(0, 30, long, {}, ['A progress sentence never shown in the tab'])] })
    const ui = await reportsTab($)
    const rows = await bodyRows(ui)
    for (const row of rows) expect(cellWidth(row)).toBeLessThanOrEqual(ROW)
    const sentence = rows.filter(row => row.includes('word'))
    expect(sentence).toHaveLength(1)
    expect(sentence[0]?.startsWith(' ▌00:45  word')).toBe(true)
    expect(sentence[0]?.endsWith('…')).toBe(true)
    expect(rows.join('\n')).not.toContain('A progress sentence')
    await ui.unmount()
  })

  test('every report has the rule: in the new-change colour when made after the last prompt, dimmed otherwise', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { reports: [quarter(0, 0, 'Older work'), quarter(0, 15, 'Newer work')], lastPromptAt: at(0, 20) })
    const ui = await reportsTab($)
    expect((await bodyRows(ui)).filter(row => row.startsWith(' ▌'))).toEqual([' ▌00:30  Newer work', ' ▌00:15  Older work'])
    const rules = runsOf(await ui.drawn()).filter(run => run.text === '▌')
    expect(rules.map(run => [run.props.color, run.props.dimColor])).toEqual([
      ['claude', undefined],
      [undefined, true],
    ])
    await ui.unmount()
  })

  test('the current time and a report end time are dimmed; the hour range is bold and its headline dimmed', async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    await resumed($, world, { reports: SPEC_REPORTS })
    const ui = await reportsTab($)
    const runs = runsOf(await ui.drawn())
    expect(runs.find(run => run.text === 'now 02:31')?.props.dimColor).toBe(true)
    expect(runs.find(run => run.text === '00:30')?.props.dimColor).toBe(true)
    expect(runs.find(run => run.text === '00:00–01:00')?.props.bold).toBe(true)
    expect(runs.find(run => run.text.includes("Studied the reference's"))?.props.dimColor).toBe(true)
    expect(runs.find(run => run.text.includes('Wrote up the cases'))?.props.dimColor).toBeUndefined()
    await ui.unmount()
  })

  test('an hour row carries no rule, even when its 1-hour report is new', async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    await resumed($, world, { reports: SPEC_REPORTS, lastPromptAt: at(0, 50) })
    const ui = await reportsTab($)
    expect((await bodyRows(ui)).find(row => row.includes('00:00–01:00'))).toBe("00:00–01:00  Studied the reference's screens and wrote up…")
    await ui.unmount()
  })

  test('a report stored before headlines existed shows its first progress sentence in place of the headline', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { reports: [quarter(0, 0, undefined, {}, ['Old first sentence', 'Old second sentence'])] })
    const ui = await reportsTab($)
    const rows = await bodyRows(ui)
    expect(rows).toContain(' ▌00:15  Old first sentence')
    expect(rows.join('\n')).not.toContain('Old second sentence')
    await ui.unmount()
  })

  test('an hour whose 1-hour report failed says report failed on its row', async ($, on) => {
    const world = installWorld(on, { now: at(2, 0) })
    await resumed($, world, { reports: [quarter(0, 0, 'A'), quarter(0, 15, 'B')], failed: [{ level: 'hour', start: at(0, 0), end: at(1, 0) }] })
    const ui = await reportsTab($)
    expect(await bodyRows(ui)).toContain(`00:00–01:00  ${EN.reportFailed}`)
    expect(await keysOf(ui, /^report:hour:/)).toEqual([])
    await ui.unmount()
  })

  test('the list, the narrow list, report details and task details from a report are drawn on the desktop too', async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    const tree = treeWith([{ at: at(0, 2), patches: [{ id: 'a', title: 'Refresh API' }] }])
    await resumed($, world, { trees: [tree], reports: SPEC_REPORTS, failed: [{ level: 'quarter', start: at(0, 30), end: at(0, 45) }], lastPromptAt: at(1, 30) })
    const narrow = await reportsTab($, 'inline', 'desktop')
    expect(textOf(await narrow.drawn())).toContain('Compared the reference')
    await narrow.unmount()
    const ui = await reportsTab($, 'dock', 'desktop')
    expect(textOf(await ui.drawn())).toContain(EN.noActivity)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    expect(textOf(await ui.drawn())).toContain(EN.quarterReport)
    await ui.press({ key: 'report-task:tree-1:a' })
    expect(textOf(await ui.drawn())).toContain(EN.history)
    await ui.unmount()
  })

  test('a failed period is one dimmed row with its time and report failed', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { reports: [quarter(0, 0, 'Work')], failed: [{ level: 'quarter', start: at(0, 15), end: at(0, 30) }] })
    const ui = await reportsTab($)
    const rows = await bodyRows(ui)
    expect(rows).toContain(`  00:30  ${EN.reportFailed}`)
    expect(runsOf(await ui.drawn()).some(run => run.props.dimColor === true && run.text.includes(EN.reportFailed))).toBe(true)
    await ui.unmount()
  })

  test('without any report the tab says there is none yet, and when the first comes', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, {})
    const ui = await reportsTab($)
    expect(await bodyRows(ui)).toEqual([EN.noReports])
    expect(EN.noReports).toContain('15-minute')
    await ui.unmount()
  })

  test('with reports off the tab says so, naming the setting, above the stored reports', { options: { reports: false } }, async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { reports: [quarter(0, 0, 'Stored work')] })
    const ui = await reportsTab($)
    const rows = await bodyRows(ui)
    expect(rows[0]).toBe(EN.reportsOff)
    expect(rows).toContain(' ▌00:15  Stored work')
    expect(EN.reportsOff).toContain('reports')
    await ui.unmount()
  })

  test('narrow, the tab shows the newest three 15-minute reports, each drawn as in the list, and the tabs', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    const reports = [0, 15, 30, 45].map(m => quarter(0, m, `Work of ${m}`, {}, ['Second']))
    await resumed($, world, { reports })
    const ui = await reportsTab($, 'inline')
    expect(await bodyRows(ui)).toEqual([' ▌01:00  Work of 45', ' ▌00:45  Work of 30', ' ▌00:30  Work of 15'])
    await ui.unmount()
  })

  test('with the language ja the tab and its rows use the ja dictionary', { options: { language: 'ja' } }, async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    await resumed($, world, { reports: SPEC_REPORTS })
    const ui = await reportsTab($)
    const text = textOf(await ui.drawn(), '\n')
    expect(text).toContain(JA.reports)
    expect(text).toContain(`${JA.noActivity} 1時間45分 (00:30–02:15)`)
    await ui.unmount()
  })
})

describe('report details', () => {
  const tasks = treeWith([
    { at: at(0, 2), patches: [{ id: 'a', title: 'Refresh API' }, { id: 'b', title: 'Write docs' }] },
    { at: at(0, 5), patches: [{ id: 'b', status: 'active', note: 'Writing' }] },
    { at: at(0, 9), patches: [{ id: 'a', status: 'done', note: '224 tests pass' }] },
  ])
  const detailed = quarter(0, 0, 'Finished the refresh API', {
    changes: 4,
    summary: summary(['Finished the refresh API; 224 tests pass.', 'Started the docs.'], { headline: 'Finished the refresh API', userActions: ['Approve the merge.'] }),
  })

  test('a 15-minute report with two progress sentences, no uncertainty and one user action over two tasks', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { trees: [tasks], reports: [detailed] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const text = textOf(await ui.drawn(), '\n')
    expect(text).toContain(EN.quarterReport)
    expect(text).toContain('00:00–00:15')
    expect(text).toContain(EN.changeCount(4))
    expect(text).toContain(EN.progress)
    expect(text).not.toContain(EN.openQuestions)
    expect(text).toContain(EN.thingsYouCanDo)
    const rows = rowsOf(await ui.drawn())
    expect(rows.filter(row => row.startsWith('- '))).toEqual(['- Finished the refresh API; 224 tests pass.', '- Started the docs.', '- Approve the merge.'])
    expect(await keysOf(ui, /^report-task:/)).toEqual(['report-task:tree-1:a', 'report-task:tree-1:b'])
    await ui.unmount()
  })

  test('under the title row, the headline in bold, then the number of changes dimmed', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { trees: [tasks], reports: [detailed] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const rows = rowsOf(await ui.drawn())
    const title = rows.findIndex(row => row.includes(EN.quarterReport))
    expect(rows.slice(title + 1, title + 3)).toEqual(['Finished the refresh API', EN.changeCount(4)])
    const runs = runsOf(await ui.drawn())
    expect(runs.find(run => run.text === 'Finished the refresh API')?.props.bold).toBe(true)
    expect(runs.find(run => run.text === EN.changeCount(4))?.props.dimColor).toBe(true)
    await ui.unmount()
  })

  test('a long headline is whole in the details, wrapped', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    const long = `${'headline '.repeat(12)}END`
    await resumed($, world, { reports: [quarter(0, 0, long)] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const rows = rowsOf(await ui.drawn())
    const title = rows.findIndex(row => row.includes(EN.quarterReport))
    const count = rows.indexOf(EN.changeCount(1))
    expect(count - title).toBeGreaterThan(2)
    expect(rows.slice(title + 1, count).join(' ')).toBe(long)
    for (const row of rows) expect(cellWidth(row)).toBeLessThanOrEqual(ROW)
    await ui.unmount()
  })

  test('a report stored before headlines existed shows its first progress sentence as the headline', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { reports: [quarter(0, 0, undefined, {}, ['Old first sentence'])] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const rows = rowsOf(await ui.drawn())
    const title = rows.findIndex(row => row.includes(EN.quarterReport))
    expect(rows[title + 1]).toBe('Old first sentence')
    await ui.unmount()
  })

  test('the heading names the level at the left and the period at the right of one row', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { trees: [tasks], reports: [detailed] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const row = tableRowWith(await ui.drawn(), EN.quarterReport)
    expect(row?.props?.width).toBe(ROW)
    expect(shown(childrenOf(row).at(-1))).toBe('00:00–00:15')
    await ui.unmount()
  })

  test('a task row shows the task as it stands now, opens its details, and back returns to the report, then to the tab', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { trees: [tasks], reports: [detailed] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const row = shown(tableRowWith(await ui.drawn(), 'Refresh API'))
    expect(row).toContain('✓')
    expect(row).toContain(EN.status.done)
    await ui.press({ key: 'report-task:tree-1:a' })
    let text = textOf(await ui.drawn(), '\n')
    expect(text).toContain(EN.history)
    expect(text).toContain('224 tests pass')
    expect(await keysOf(ui, /back$/)).toHaveLength(1)
    await ui.press({ key: (await keysOf(ui, /back$/))[0] ?? '' })
    text = textOf(await ui.drawn(), '\n')
    expect(text).toContain(EN.quarterReport)
    await ui.press({ key: (await keysOf(ui, /back$/))[0] ?? '' })
    expect(await keysOf(ui, /^report:quarter:/)).toEqual([`report:quarter:${at(0, 0)}`])
    await ui.unmount()
  })

  test('every sentence is whole in the details, wrapped, one list item each', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    const long = `${'word '.repeat(40)}END`
    await resumed($, world, { reports: [quarter(0, 0, 'Headline', {}, [long])] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    const rows = rowsOf(await ui.drawn())
    const start = rows.findIndex(row => row.startsWith('- word'))
    const item = rows.slice(start, start + 5).filter(row => row.includes('word') || row.includes('END'))
    expect(item.join(' ').replace(/^- /, '').replace(/\s+/g, ' ').trim()).toBe(long)
    expect(item.slice(1).every(row => row.startsWith('  '))).toBe(true)
    for (const row of rows) expect(cellWidth(row)).toBeLessThanOrEqual(ROW)
    await ui.unmount()
  })

  test('an hour row opens its 1-hour report; its included reports open newest first, and back goes one step at a time', async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    await resumed($, world, { reports: SPEC_REPORTS })
    const ui = await reportsTab($)
    await ui.press({ key: `report:hour:${at(0, 0)}` })
    let text = textOf(await ui.drawn(), '\n')
    expect(text).toContain(EN.hourReport)
    expect(text).toContain('00:00–01:00')
    expect(text).toContain(EN.includedReports)
    expect(await keysOf(ui, /^report-part:/)).toEqual([`report-part:${at(0, 15)}`, `report-part:${at(0, 0)}`])
    const included = rowsOf(await ui.drawn())
    expect(included).toContain('00:30  Wrote up the cases of proceeding without evidence')
    expect(included).toContain("00:15  Had the reference's screen code read")
    await ui.press({ key: `report-part:${at(0, 15)}` })
    text = textOf(await ui.drawn(), '\n')
    expect(text).toContain(EN.quarterReport)
    expect(text).toContain('00:15–00:30')
    await ui.press({ key: (await keysOf(ui, /back$/))[0] ?? '' })
    expect(textOf(await ui.drawn(), '\n')).toContain(EN.hourReport)
    await ui.press({ key: (await keysOf(ui, /back$/))[0] ?? '' })
    expect(await keysOf(ui, /^report:hour:/)).toEqual([`report:hour:${at(0, 0)}`])
    await ui.unmount()
  })

  test('an hour row without its 1-hour report is not pressable', async ($, on) => {
    const world = installWorld(on, { now: at(2, 31) })
    await resumed($, world, { reports: SPEC_REPORTS })
    const ui = await reportsTab($)
    expect(await keysOf(ui, /^report:hour:/)).toEqual([`report:hour:${at(0, 0)}`])
    await ui.unmount()
  })

  test('switching tabs leaves report details', async ($, on) => {
    const world = installWorld(on, { now: at(1, 0) })
    await resumed($, world, { trees: [tasks], reports: [detailed] })
    const ui = await reportsTab($)
    await ui.press({ key: `report:quarter:${at(0, 0)}` })
    await ui.press({ key: 'tab-this' })
    await ui.press({ key: 'tab-reports' })
    expect(await keysOf(ui, /^report:quarter:/)).toHaveLength(1)
    await ui.unmount()
  })
})
