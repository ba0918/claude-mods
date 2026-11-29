import { describe, expect, test } from 'claude-code/testing'
import {
  CATCH_UP,
  addFailed,
  addReport,
  dueHours,
  dueQuarters,
  hourFromOne,
  headlineOf,
  hourRequest,
  isGivenUp,
  parseSummary,
  periodOf,
  quarterRequest,
  reportRows,
  taskChangesIn,
  tasksOfReport,
} from '../hooks/model/reports'
import type { ReportSource } from '../hooks/model/reports'
import { applyBatch } from '../hooks/model/tasks'
import type { Patch, Tree } from '../hooks/model/tasks'
import type { TimelinePeriod, TimelineReport, TimelineSummary } from '../types'

/** A local time on the day the tests use, as the pane's clock shows it. */
const at = (hours: number, minutes: number, seconds = 0) => new Date(2026, 10, 29, hours, minutes, seconds).getTime()
const MINUTE = 60_000

const summary = (first: string, more: Partial<TimelineSummary> = {}): TimelineSummary => ({ progress: [first], uncertainties: [], userActions: [], ...more })

function quarter(startH: number, startM: number, first = `Work at ${startH}:${startM}`, madeAt = 0): TimelineReport {
  const start = at(startH, startM)
  return { level: 'quarter', start, end: start + 15 * MINUTE, summary: summary(first), changes: 1, parts: [], madeAt }
}

function hour(startH: number, first: string, parts: readonly number[]): TimelineReport {
  const start = at(startH, 0)
  return { level: 'hour', start, end: start + 60 * MINUTE, summary: summary(first), changes: 1, parts, madeAt: 0 }
}

/** A tree whose batches are applied in order, each at its time. */
function treeWith(title: string, batches: readonly { at: number; patches: readonly Patch[] }[], id = 'tree-1'): Tree {
  let tree: Tree = { id, title, description: 'A description that is never sent.', createdAt: 0, tasks: [] }
  for (const batch of batches) {
    const result = applyBatch(tree, batch.patches, batch.at)
    if (result.tree === undefined) throw new Error(result.error)
    tree = result.tree
  }
  return tree
}

function source(trees: readonly Tree[], reports: readonly TimelineReport[] = [], failed: readonly TimelinePeriod[] = []): ReportSource {
  return { trees, reports, failed }
}

describe('periods', () => {
  test('a 15-minute period starts at :00, :15, :30 or :45 of the local clock and lasts 15 minutes', () => {
    expect(periodOf(at(10, 5), 'quarter')).toEqual({ level: 'quarter', start: at(10, 0), end: at(10, 15) })
    expect(periodOf(at(10, 15), 'quarter')).toEqual({ level: 'quarter', start: at(10, 15), end: at(10, 30) })
    expect(periodOf(at(10, 59, 59), 'quarter')).toEqual({ level: 'quarter', start: at(10, 45), end: at(11, 0) })
  })

  test('a 1-hour period starts on the hour of the local clock', () => {
    expect(periodOf(at(10, 40), 'hour')).toEqual({ level: 'hour', start: at(10, 0), end: at(11, 0) })
  })
})

describe('task changes', () => {
  test('every revision of a leaf in the period counts, creation and a note-only change included; a group does not', () => {
    const tree = treeWith('Auth', [
      { at: at(9, 50), patches: [{ id: 'g', title: 'Group' }, { id: 'a', title: 'A', parent: 'g' }] },
      { at: at(10, 1), patches: [{ id: 'b', title: 'B', parent: 'g' }] },
      { at: at(10, 5), patches: [{ id: 'a', status: 'active', note: 'Begun' }] },
      { at: at(10, 7), patches: [{ id: 'a', note: 'Still going' }] },
      { at: at(10, 15), patches: [{ id: 'a', status: 'done', note: 'Finished' }] },
    ])
    const changes = taskChangesIn([tree], at(10, 0), at(10, 15))
    expect(changes.map(change => [change.task.id, change.revision.at])).toEqual([
      ['b', at(10, 1)],
      ['a', at(10, 5)],
      ['a', at(10, 7)],
    ])
  })
})

describe('which periods are due', () => {
  const busy = treeWith('Auth', [
    { at: at(10, 5), patches: [{ id: 'a', title: 'A' }] },
    { at: at(10, 6), patches: [{ id: 'a', status: 'active', note: 'Begun' }] },
    { at: at(10, 7), patches: [{ id: 'a', status: 'done', note: 'Done' }] },
  ])

  test('a 15-minute period with changes is due once it has ended, and one without changes never is', () => {
    expect(dueQuarters(source([busy]), at(10, 14))).toEqual([])
    expect(dueQuarters(source([busy]), at(10, 16))).toEqual([{ level: 'quarter', start: at(10, 0), end: at(10, 15) }])
    expect(dueQuarters(source([busy]), at(10, 40))).toEqual([{ level: 'quarter', start: at(10, 0), end: at(10, 15) }])
  })

  test('a period with a report or marked failed is not due', () => {
    expect(dueQuarters(source([busy], [quarter(10, 0)]), at(10, 16))).toEqual([])
    expect(dueQuarters(source([busy], [], [{ level: 'quarter', start: at(10, 0), end: at(10, 15) }]), at(10, 16))).toEqual([])
  })

  test('catching up reports only the newest eight 15-minute periods with changes, oldest first, and leaves the older ones for good', () => {
    const batches = Array.from({ length: 10 }, (_, index) => ({ at: at(8, 0) + index * 15 * MINUTE + MINUTE, patches: [{ id: `t${index}`, title: `T${index}` }] }))
    const tree = treeWith('Long', batches)
    const due = dueQuarters(source([tree]), at(20, 0))
    expect(due).toHaveLength(CATCH_UP)
    expect(due.map(period => period.start)).toEqual(Array.from({ length: 8 }, (_, index) => at(8, 30) + index * 15 * MINUTE))
    // Once those are reported, the two older periods are still not due.
    const reports = due.map(period => ({ ...quarter(0, 0), start: period.start, end: period.end }))
    expect(dueQuarters(source([tree], reports), at(20, 0))).toEqual([])
  })

  test('an hour is due after it ends and its 15-minute reports are made, when it has at least one', () => {
    const reported = source([busy], [quarter(10, 0)])
    expect(dueHours(reported, at(10, 59))).toEqual([])
    expect(dueHours(reported, at(11, 1))).toEqual([{ level: 'hour', start: at(10, 0), end: at(11, 0) }])
    expect(dueHours(source([busy]), at(11, 1))).toEqual([])
  })

  test('an hour waits while one of its 15-minute periods is still due, but not for one marked failed', () => {
    const later = treeWith('Auth', [
      { at: at(10, 5), patches: [{ id: 'a', title: 'A' }] },
      { at: at(10, 50), patches: [{ id: 'a', status: 'active', note: 'Begun' }] },
    ])
    expect(dueHours(source([later], [quarter(10, 0)]), at(11, 1))).toEqual([])
    expect(dueHours(source([later], [quarter(10, 0)], [{ level: 'quarter', start: at(10, 45), end: at(11, 0) }]), at(11, 1))).toEqual([
      { level: 'hour', start: at(10, 0), end: at(11, 0) },
    ])
  })

  test('an hour with its report, or marked failed, is not due', () => {
    expect(dueHours(source([busy], [quarter(10, 0), hour(10, 'Hour', [at(10, 0)])]), at(11, 1))).toEqual([])
    expect(dueHours(source([busy], [quarter(10, 0)], [{ level: 'hour', start: at(10, 0), end: at(11, 0) }]), at(11, 1))).toEqual([])
  })
})

describe('the model input', () => {
  test('a 15-minute request lists the changes in time order grouped by tree title, with time, title, status, done and note only', () => {
    const auth = treeWith('Auth', [
      { at: at(10, 2), patches: [{ id: 'a', title: 'Refresh API', done: [0, 3] }] },
      { at: at(10, 9), patches: [{ id: 'a', done: [1, 3], note: 'First retry works' }] },
    ])
    const docs = treeWith('Docs', [{ at: at(10, 4), patches: [{ id: 'r', title: 'README', status: 'active', note: 'Writing' }] }], 'tree-2')
    const request = quarterRequest([auth, docs], { level: 'quarter', start: at(10, 0), end: at(10, 15) }, 'haiku')
    expect(request.model).toBe('haiku')
    expect(request.system).toBe('You summarise the task record of a coding session.')
    expect(request.prompt.startsWith(`${request.instructions}\n\n${request.content}\n\n`)).toBe(true)
    const [head, json] = [request.content.slice(0, request.content.indexOf('\n')), request.content.slice(request.content.indexOf('\n') + 1)]
    expect(head).toBe('Task changes from 10:00 to 10:15, as JSON:')
    expect(JSON.parse(json)).toEqual([
      {
        tree: 'Auth',
        changes: [
          { time: '10:02', task: 'Refresh API', status: 'pending', done: [0, 3], note: '' },
          { time: '10:09', task: 'Refresh API', status: 'active', done: [1, 3], note: 'First retry works' },
        ],
      },
      { tree: 'Docs', changes: [{ time: '10:04', task: 'README', status: 'active', done: [0, 1], note: 'Writing' }] },
    ])
    expect(request.prompt).not.toContain('never sent')
  })

  test('the instructions ask for the headline and the three lists in JSON, in the language of the notes, and the cap fits the measured answers', () => {
    const request = quarterRequest([], { level: 'quarter', start: at(10, 0), end: at(10, 15) }, 'haiku')
    for (const key of ['headline', 'progress', 'uncertainties', 'userActions']) expect(request.instructions).toContain(key)
    expect(request.instructions).toContain('{"headline": "...", "progress": [...], "uncertainties": [...], "userActions": [...]}')
    expect(request.instructions).toContain('in the language the notes are written in')
    expect(request.maxTokens).toBeGreaterThanOrEqual(2048)
    expect(request.timeoutMs).toBeGreaterThan(0)
  })

  test('each request ends, after the record, with a reminder of the language to answer in', () => {
    const quarterly = quarterRequest([], { level: 'quarter', start: at(10, 0), end: at(10, 15) }, 'haiku')
    const hourly = hourRequest([], { level: 'hour', start: at(10, 0), end: at(11, 0) }, 'haiku')
    expect(quarterly.prompt.endsWith('Write every sentence of the answer in the same language as the "note" texts above: Japanese notes get a Japanese report. The words of this instruction and the field names are English only because the format is.')).toBe(true)
    expect(hourly.prompt.endsWith('Write every sentence of the answer in the same language as the reports above: Japanese reports get a Japanese report. The words of this instruction and the field names are English only because the format is.')).toBe(true)
    expect(quarterly.prompt.indexOf(quarterly.content)).toBeGreaterThan(quarterly.prompt.indexOf(quarterly.instructions))
  })

  test('both instructions ask for the result rather than the status transition, and keep to what the record says', () => {
    const quarterly = quarterRequest([], { level: 'quarter', start: at(10, 0), end: at(10, 15) }, 'haiku').instructions
    const hourly = hourRequest([], { level: 'hour', start: at(10, 0), end: at(11, 0) }, 'haiku').instructions
    for (const instructions of [quarterly, hourly]) {
      expect(instructions).toContain('ONE short sentence, at most 40 characters in Japanese or 12 words in English')
      expect(instructions).toContain('Say the result, not the status transition')
      expect(instructions).toContain('Do not restate the goal')
      expect(instructions).toContain('Never comment on the record itself or on what it lacks. Never guess.')
    }
    expect(quarterly).toContain('write "merged the fix into main", not "the task X became done"')
    expect(hourly).toContain('in the language the reports are written in')
  })

  test('a 1-hour request lists its 15-minute reports with their periods, oldest first, with a headline where the report has one', () => {
    const children = [{ ...quarter(10, 15, 'Second'), summary: { headline: 'Shipped the docs', ...summary('Second') } }, quarter(10, 0, 'First')]
    const request = hourRequest(children, { level: 'hour', start: at(10, 0), end: at(11, 0) }, 'haiku')
    const json = request.content.slice(request.content.indexOf('\n') + 1)
    expect(request.content.startsWith('15-minute reports from 10:00 to 11:00, as JSON:\n')).toBe(true)
    expect(request.instructions).toContain('in the language the reports are written in')
    expect(JSON.parse(json)).toEqual([
      { period: '10:00–10:15', progress: ['First'], uncertainties: [], userActions: [] },
      { period: '10:15–10:30', headline: 'Shipped the docs', progress: ['Second'], uncertainties: [], userActions: [] },
    ])
  })
})

describe('reading the answer', () => {
  const valid = (headline: unknown) => JSON.stringify({ headline, progress: ['A'], uncertainties: [], userActions: [] })

  test('JSON with the headline and the three lists, wrapped in whitespace, is a summary', () => {
    expect(parseSummary('\n {"headline": "Did A", "progress": ["Did A."], "uncertainties": [], "userActions": ["Approve B."]} \n')).toEqual({
      headline: 'Did A',
      progress: ['Did A.'],
      uncertainties: [],
      userActions: ['Approve B.'],
    })
  })

  test('items past a list limit are dropped', () => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => `S${index}`)
    const parsed = parseSummary(JSON.stringify({ headline: 'H', progress: many(6), uncertainties: many(7), userActions: many(6) }))
    expect(parsed?.progress).toEqual(many(4))
    expect(parsed?.uncertainties).toEqual(many(5))
    expect(parsed?.userActions).toEqual(many(5))
  })

  test('a headline of 120 characters is kept whole; a longer one is cut to 120 characters, never inside a character', () => {
    expect(parseSummary(valid('x'.repeat(120)))?.headline).toBe('x'.repeat(120))
    expect(parseSummary(valid('x'.repeat(121)))?.headline).toBe('x'.repeat(120))
    expect(parseSummary(valid('😀'.repeat(121)))?.headline).toBe('😀'.repeat(120))
  })

  test('a missing, empty, blank or non-string headline is a failure', () => {
    expect(parseSummary('{"progress": ["A"], "uncertainties": [], "userActions": []}')).toBeUndefined()
    expect(parseSummary(valid(''))).toBeUndefined()
    expect(parseSummary(valid('   '))).toBeUndefined()
    expect(parseSummary(valid(3))).toBeUndefined()
    expect(parseSummary(valid('H'))?.headline).toBe('H')
  })

  test('an empty progress, a missing list, a non-string item, a sentence over 600 characters, or text that is not JSON is a failure', () => {
    expect(parseSummary('{"headline": "H", "progress": [], "uncertainties": [], "userActions": []}')).toBeUndefined()
    expect(parseSummary('{"headline": "H", "progress": ["A"], "uncertainties": []}')).toBeUndefined()
    expect(parseSummary('{"headline": "H", "progress": ["A", 3], "uncertainties": [], "userActions": []}')).toBeUndefined()
    expect(parseSummary(JSON.stringify({ headline: 'H', progress: ['x'.repeat(601)], uncertainties: [], userActions: [] }))).toBeUndefined()
    expect(parseSummary(JSON.stringify({ headline: 'H', progress: ['x'.repeat(600)], uncertainties: [], userActions: [] }))?.progress).toHaveLength(1)
    expect(parseSummary('```json\n{"headline": "H", "progress": ["A"], "uncertainties": [], "userActions": []}\n```')).toBeUndefined()
    expect(parseSummary('Here is the report.')).toBeUndefined()
  })
})

describe('retrying', () => {
  test('a first failure is tried again; a second marks the period failed', () => {
    expect(isGivenUp(1)).toBe(false)
    expect(isGivenUp(2)).toBe(true)
  })
})

describe('a 1-hour report from one 15-minute report', () => {
  test('takes that report summary, headline included, and names it as its part', () => {
    const child = { ...quarter(10, 15, 'Only work'), summary: { headline: 'Did the only work', ...summary('Only work') } }
    const made = hourFromOne(child, { level: 'hour', start: at(10, 0), end: at(11, 0) }, 3, at(11, 1))
    expect(made).toEqual({ level: 'hour', start: at(10, 0), end: at(11, 0), summary: child.summary, changes: 3, parts: [child.start], madeAt: at(11, 1) })
    expect(made.summary.headline).toBe('Did the only work')
  })
})

describe('the headline shown', () => {
  test('is the headline, or for a report stored before headlines existed its first progress sentence', () => {
    expect(headlineOf({ headline: 'Shipped it', ...summary('First sentence') })).toBe('Shipped it')
    expect(headlineOf(summary('First sentence'))).toBe('First sentence')
  })
})

describe('keeping reports', () => {
  test('a period is reported once: a second report or failure of it is not added', () => {
    const first = quarter(10, 0, 'First')
    const record = addReport(source([]), first)
    expect(addReport(record, quarter(10, 0, 'Again')).reports).toEqual([first])
    expect(addFailed(record, { level: 'quarter', start: at(10, 0), end: at(10, 15) }).failed).toEqual([])
    const failed = addFailed(source([]), { level: 'quarter', start: at(10, 0), end: at(10, 15) })
    expect(addReport(failed, first).reports).toEqual([])
  })
})

describe('the tasks of a report', () => {
  test('each task that changed in the period, once, in the order of its first change', () => {
    const tree = treeWith('Auth', [
      { at: at(10, 1), patches: [{ id: 'a', title: 'A' }] },
      { at: at(10, 2), patches: [{ id: 'b', title: 'B' }] },
      { at: at(10, 3), patches: [{ id: 'a', status: 'active', note: 'Begun' }] },
    ])
    expect(tasksOfReport([tree], quarter(10, 0)).map(item => [item.tree.id, item.task.id])).toEqual([
      ['tree-1', 'a'],
      ['tree-1', 'b'],
    ])
  })
})

describe('the rows of the Reports tab', () => {
  test('reports ending 00:15, 00:30 and 02:30 at 02:31: the 02:00 hour, its report, one gap, the 00:00 hour and its two reports', () => {
    const reports = [quarter(0, 0), quarter(0, 15), quarter(2, 15)]
    const rows = reportRows(reports, [], at(2, 31))
    expect(rows.map(row => (row.kind === 'gap' ? `gap ${row.from}-${row.to}` : row.kind === 'hour' ? `hour ${row.start}` : `${row.kind} ${row.end}`))).toEqual([
      `hour ${at(2, 0)}`,
      `quarter ${at(2, 30)}`,
      `gap ${at(0, 30)}-${at(2, 15)}`,
      `hour ${at(0, 0)}`,
      `quarter ${at(0, 30)}`,
      `quarter ${at(0, 15)}`,
    ])
  })

  test('15 minutes or more since the newest report is a gap at the top; under 15 is not', () => {
    const reports = [quarter(1, 0)]
    expect(reportRows(reports, [], at(1, 29))[0]?.kind).toBe('hour')
    expect(reportRows(reports, [], at(1, 30))[0]).toEqual({ kind: 'gap', from: at(1, 15), to: at(1, 30) })
  })

  test('an hour row carries its 1-hour report or its failed mark', () => {
    const child = quarter(1, 0)
    const withReport = reportRows([child, hour(1, 'Hour', [child.start])], [], at(1, 16))
    expect(withReport[0]).toMatchObject({ kind: 'hour', report: { level: 'hour' }, isFailed: false })
    const failed = reportRows([child], [{ level: 'hour', start: at(1, 0), end: at(2, 0) }], at(1, 16))
    expect(failed[0]).toMatchObject({ kind: 'hour', report: undefined, isFailed: true })
  })

  test('a failed 15-minute period is a row of its own and counts as time taken for the gaps', () => {
    const rows = reportRows([quarter(1, 0)], [{ level: 'quarter', start: at(1, 15), end: at(1, 30) }], at(1, 31))
    expect(rows.map(row => row.kind)).toEqual(['hour', 'failed', 'quarter'])
  })

  test('nothing reported is no row', () => {
    expect(reportRows([], [], at(1, 0))).toEqual([])
  })
})
