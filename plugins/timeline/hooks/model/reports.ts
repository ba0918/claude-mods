// Timed reports: their periods, which are due, what the model is asked, how its
// answer is read, and the rows the Reports tab draws from them. Pure.
import { groupIdsOf } from './sessions'
import type { Revision, Task, Tree } from './tasks'
import type { TimelinePeriod, TimelineReport, TimelineReportLevel, TimelineSummary } from '../../types'

export type Period = TimelinePeriod
export type Report = TimelineReport
export type Summary = TimelineSummary

const MINUTE = 60_000
export const QUARTER_MS = 15 * MINUTE
export const HOUR_MS = 60 * MINUTE

/** At most this many 15-minute periods are reported when catching up. */
export const CATCH_UP = 8

/** The limits of a summary: sentences per list, characters per sentence, and characters of the headline. */
export const summaryLimits = { progress: 4, uncertainties: 5, userActions: 5, sentence: 600, headline: 120 } as const

/** The headline a report shows: its own, or for one stored before headlines existed, its first progress sentence. */
export function headlineOf(summary: Summary): string {
  return summary.headline ?? summary.progress[0] ?? ''
}

/** The reports, failed marks and trees a session's reports are made from. */
export type ReportSource = { trees: readonly Tree[]; reports: readonly Report[]; failed: readonly Period[] }

/** The period of `level` that holds `at`, aligned to the local clock as the pane's times show it. */
export function periodOf(at: number, level: TimelineReportLevel): Period {
  const date = new Date(at)
  const minutes = level === 'hour' ? 0 : Math.floor(date.getMinutes() / 15) * 15
  date.setMinutes(minutes, 0, 0)
  const start = date.getTime()
  return { level, start, end: start + (level === 'hour' ? HOUR_MS : QUARTER_MS) }
}

/** A time as the local clock shows it: `HH:MM`. */
export function clockOf(at: number): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** A period as `HH:MM–HH:MM`. */
export function rangeOf(period: Pick<Period, 'start' | 'end'>): string {
  return `${clockOf(period.start)}–${clockOf(period.end)}`
}

export type TaskChange = { tree: Tree; task: Task; revision: Revision }

/**
 * The task changes in [start, end), oldest first: every revision of a leaf,
 * the one that created it included. A group's revisions are not task changes.
 */
export function taskChangesIn(trees: readonly Tree[], start: number, end: number): TaskChange[] {
  const changes: TaskChange[] = []
  for (const tree of trees) {
    const groups = groupIdsOf(tree)
    for (const task of tree.tasks) {
      if (groups.has(task.id)) continue
      for (const revision of task.history) {
        if (!revision.isDerived && revision.at >= start && revision.at < end) changes.push({ tree, task, revision })
      }
    }
  }
  return changes.sort((a, b) => a.revision.at - b.revision.at)
}

const sameperiod = (a: Period, b: Period) => a.level === b.level && a.start === b.start
const isTaken = (record: Pick<ReportSource, 'reports' | 'failed'>, period: Period) =>
  record.reports.some(report => sameperiod(report, period)) || record.failed.some(item => sameperiod(item, period))

/**
 * The newest `CATCH_UP` 15-minute periods that have ended and have task
 * changes, newest first, reported or not. Only these are ever reported, so a
 * period older than them stays without a report however many checks follow.
 */
function reportableQuarters(trees: readonly Tree[], now: number): Period[] {
  const starts = new Set<number>()
  for (const tree of trees) {
    const groups = groupIdsOf(tree)
    for (const task of tree.tasks) {
      if (groups.has(task.id)) continue
      for (const revision of task.history) if (!revision.isDerived) starts.add(periodOf(revision.at, 'quarter').start)
    }
  }
  return [...starts]
    .map(start => periodOf(start, 'quarter'))
    .filter(period => period.end <= now)
    .sort((a, b) => b.start - a.start)
    .slice(0, CATCH_UP)
}

/** The 15-minute periods to report now, oldest first: ended, with task changes, among the newest eight, neither reported nor failed. */
export function dueQuarters(record: ReportSource, now: number): Period[] {
  return reportableQuarters(record.trees, now)
    .filter(period => !isTaken(record, period))
    .reverse()
}

/**
 * The 1-hour periods to report now, oldest first: ended, holding at least one
 * 15-minute report and no 15-minute period still due, neither reported nor failed.
 */
export function dueHours(record: ReportSource, now: number): Period[] {
  const pending = dueQuarters(record, now)
  const starts = new Set(record.reports.filter(report => report.level === 'quarter').map(report => periodOf(report.start, 'hour').start))
  return [...starts]
    .map(start => periodOf(start, 'hour'))
    .filter(period => period.end <= now && !isTaken(record, period))
    .filter(period => !pending.some(quarter => quarter.start >= period.start && quarter.start < period.end))
    .sort((a, b) => a.start - b.start)
}

/** The 15-minute reports inside an hour, oldest first. */
export function quartersIn(reports: readonly Report[], period: Pick<Period, 'start' | 'end'>): Report[] {
  return reports.filter(report => report.level === 'quarter' && report.start >= period.start && report.start < period.end).sort((a, b) => a.start - b.start)
}

export const SYSTEM = 'You summarise the task record of a coding session.'

/** The reply's token cap: the measured answers took up to 1,150 tokens. */
export const MAX_TOKENS = 2048

/** How long one call may take before it counts as failed. */
export const TIMEOUT_MS = 120_000

/** The answer's form, in the language of what the model was given: the notes, or the reports made from them. */
const answer = (source: 'notes' | 'reports') =>
  `Answer in the language the ${source} are written in, with JSON only, no code fence: {"headline": "...", "progress": [...], "uncertainties": [...], "userActions": [...]}.`

const headlineRule = (span: 'period' | 'hour') =>
  `- headline: ONE short sentence, at most 40 characters in Japanese or 12 words in English, naming the main result of the ${span} in plain words, the way a person would tell a colleague. No task titles in quotes, no clock times, no counts like 2/3, no ids or hashes.`

const QUARTER_INSTRUCTIONS = [
  'Write a report of this 15-minute period of a coding session for the person who comes back to it later and wants to know, at a glance, what got done. The record lists the changes of tasks in that period: "status" is the task\'s state after the change, "done" is [units completed, units in total], "note" is what the agent wrote about the change.',
  'Rules:',
  headlineRule('period'),
  '- progress: 1 to 4 short sentences on what was accomplished or decided, most important first. Say the result, not the status transition: write "merged the fix into main", not "the task X became done". Do not quote task titles, do not write clock times or counts like 2/3. Keep ids and hashes only when the person needs them to act. Report only what the changes and notes say. Do not restate the goal, and do not report anything as done or not done unless a change in this period says so.',
  '- uncertainties: open questions and unverified points that the notes themselves state. Empty when the notes state none.',
  '- userActions: things the notes say are waiting for the person (an approval, a decision, an action). Empty when the notes state none.',
  '- Never comment on the record itself or on what it lacks. Never guess.',
  answer('notes'),
].join('\n')

const HOUR_INSTRUCTIONS = [
  'Write a report of this 1-hour period of a coding session for the person who comes back to it later and wants to know, at a glance, what got done. The record lists the reports of its 15-minute periods, oldest first; each report was written from the notes of the task changes in its period.',
  'Rules:',
  headlineRule('hour'),
  '- progress: 1 to 4 short sentences on what was accomplished or decided in this hour, most important first. Say the result, not the status transition. Do not write clock times or counts like 2/3. Keep ids and hashes only when the person needs them to act. Report only what the reports say. Do not restate the goal, and do not report anything as done or not done unless a report says so.',
  '- uncertainties: open questions and unverified points that the reports state and a later report in the hour does not resolve. Empty when there are none.',
  '- userActions: things the reports say are waiting for the person (an approval, a decision, an action) and a later report in the hour does not resolve. Empty when there are none.',
  '- Never comment on the record itself or on what it lacks. Never guess.',
  answer('reports'),
].join('\n')

/** One call of `$.model.complete`: the request, and its two parts for reading. */
export type SummaryRequest = {
  model: string
  system: string
  prompt: string
  maxTokens: number
  timeoutMs: number
  instructions: string
  content: string
}

/**
 * The last line of a request, after the record. Asked for in the instructions alone, the language
 * was missed for a record whose task titles begin with English words: measured, 19 of 20 periods
 * were answered in the language of the notes without this line, 20 of 20 with it.
 */
const languageReminder = (source: string) =>
  `Write every sentence of the answer in the same language as the ${source} above: Japanese ${source === 'reports' ? 'reports' : 'notes'} get a Japanese report. The words of this instruction and the field names are English only because the format is.`

function request(model: string, instructions: string, content: string, source: string): SummaryRequest {
  return { model, system: SYSTEM, prompt: `${instructions}\n\n${content}\n\n${languageReminder(source)}`, maxTokens: MAX_TOKENS, timeoutMs: TIMEOUT_MS, instructions, content }
}

/** The request for a 15-minute report: the period's task changes in time order, grouped by tree title; nothing else. */
export function quarterRequest(trees: readonly Tree[], period: Period, model: string): SummaryRequest {
  const groups: { tree: string; changes: { time: string; task: string; status: string; done: readonly number[]; note: string }[] }[] = []
  for (const { tree, revision } of taskChangesIn(trees, period.start, period.end)) {
    let group = groups.find(item => item.tree === tree.title)
    if (group === undefined) {
      group = { tree: tree.title, changes: [] }
      groups.push(group)
    }
    group.changes.push({ time: clockOf(revision.at), task: revision.title, status: revision.status, done: [...revision.done], note: revision.note })
  }
  return request(model, QUARTER_INSTRUCTIONS, `Task changes from ${clockOf(period.start)} to ${clockOf(period.end)}, as JSON:\n${JSON.stringify(groups)}`, '"note" texts')
}

/** The request for a 1-hour report: its 15-minute reports' summaries with their periods, oldest first; a report stored before headlines existed is sent without one. */
export function hourRequest(children: readonly Report[], period: Period, model: string): SummaryRequest {
  const listed = [...children]
    .sort((a, b) => a.start - b.start)
    .map(child => ({ period: rangeOf(child), ...child.summary }))
  return request(model, HOUR_INSTRUCTIONS, `15-minute reports from ${clockOf(period.start)} to ${clockOf(period.end)}, as JSON:\n${JSON.stringify(listed)}`, 'reports')
}

/**
 * Reads the model's answer: JSON, possibly wrapped in whitespace, holding a
 * headline and the three lists of strings of at most 600 characters. Items past
 * a list's limit are dropped and a headline past 120 characters is cut to them;
 * a missing or blank headline, an empty `progress`, or anything else, is undefined.
 */
export function parseSummary(text: string): Summary | undefined {
  let value: unknown
  try {
    value = JSON.parse(text.trim())
  } catch {
    return undefined
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const fields = value as Record<string, unknown>
  const list = (key: 'progress' | 'uncertainties' | 'userActions'): string[] | undefined => {
    const items = fields[key]
    if (!Array.isArray(items) || !items.every(item => typeof item === 'string' && item.length <= summaryLimits.sentence)) return undefined
    return (items as string[]).slice(0, summaryLimits[key])
  }
  const progress = list('progress')
  const uncertainties = list('uncertainties')
  const userActions = list('userActions')
  if (progress === undefined || uncertainties === undefined || userActions === undefined || progress.length === 0) return undefined
  if (typeof fields.headline !== 'string' || fields.headline.trim() === '') return undefined
  // Cut by characters, not UTF-16 units, so that a character outside the BMP is never split.
  const headline = Array.from(fields.headline).slice(0, summaryLimits.headline).join('')
  return { headline, progress, uncertainties, userActions }
}

/** A period is tried this many times; then it is marked failed. */
export const ATTEMPTS = 2

/** Whether a period that failed `attempts` times is marked failed and not tried again. */
export function isGivenUp(attempts: number): boolean {
  return attempts >= ATTEMPTS
}

/** A 1-hour report made from its only 15-minute report, without a call. */
export function hourFromOne(child: Report, period: Period, changes: number, madeAt: number): Report {
  return { ...period, summary: child.summary, changes, parts: [child.start], madeAt }
}

/** Adds a report, unless its period already has a report or a failed mark. */
export function addReport<R extends Pick<ReportSource, 'reports' | 'failed'>>(record: R, report: Report): R {
  return isTaken(record, report) ? record : { ...record, reports: [...record.reports, report] }
}

/** Marks a period failed, unless it already has a report or a failed mark. */
export function addFailed<R extends Pick<ReportSource, 'reports' | 'failed'>>(record: R, period: Period): R {
  return isTaken(record, period) ? record : { ...record, failed: [...record.failed, { level: period.level, start: period.start, end: period.end }] }
}

/** The tasks that changed in a 15-minute report's period, each once, in the order of its first change, as they stand now. */
export function tasksOfReport(trees: readonly Tree[], report: Pick<Period, 'start' | 'end'>): { tree: Tree; task: Task }[] {
  const seen = new Set<string>()
  const found: { tree: Tree; task: Task }[] = []
  for (const { tree, task } of taskChangesIn(trees, report.start, report.end)) {
    const key = `${tree.id}\u0000${task.id}`
    if (seen.has(key)) continue
    seen.add(key)
    found.push({ tree, task })
  }
  return found
}

export type ReportRow =
  | { kind: 'hour'; start: number; end: number; report: Report | undefined; isFailed: boolean }
  | { kind: 'quarter'; start: number; end: number; report: Report }
  | { kind: 'failed'; start: number; end: number }
  | { kind: 'gap'; from: number; to: number }

/**
 * The Reports tab's rows, newest first: an hour row for each clock hour with a
 * 15-minute report or failed 15-minute period, its 15-minute rows under it, and
 * a gap row wherever 15 minutes or more lie between two of them, or between
 * the newest and now.
 */
export function reportRows(reports: readonly Report[], failed: readonly Period[], now: number): ReportRow[] {
  const entries: ({ kind: 'quarter'; start: number; end: number; report: Report } | { kind: 'failed'; start: number; end: number })[] = [
    ...reports.filter(report => report.level === 'quarter').map(report => ({ kind: 'quarter' as const, start: report.start, end: report.end, report })),
    ...failed.filter(period => period.level === 'quarter').map(period => ({ kind: 'failed' as const, start: period.start, end: period.end })),
  ].sort((a, b) => b.start - a.start)
  const rows: ReportRow[] = []
  const newest = entries[0]
  if (newest === undefined) return rows
  if (now - newest.end >= QUARTER_MS) rows.push({ kind: 'gap', from: newest.end, to: now })
  let hourStart: number | undefined
  entries.forEach((entry, index) => {
    const hour = periodOf(entry.start, 'hour')
    if (hour.start !== hourStart) {
      hourStart = hour.start
      rows.push({
        kind: 'hour',
        start: hour.start,
        end: hour.end,
        report: reports.find(report => report.level === 'hour' && report.start === hour.start),
        isFailed: failed.some(period => period.level === 'hour' && period.start === hour.start),
      })
    }
    rows.push(entry)
    const older = entries[index + 1]
    if (older !== undefined && entry.start - older.end >= QUARTER_MS) rows.push({ kind: 'gap', from: older.end, to: entry.start })
  })
  return rows
}
