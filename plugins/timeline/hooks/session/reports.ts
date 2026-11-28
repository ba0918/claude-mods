// Making the bound session's reports: a check, run by a timer, that reports
// every period due, one model call at a time, and keeps each in the record.
import type { EngineInterface } from 'claude-code'

import { addFailed, addReport, dueHours, dueQuarters, hourFromOne, hourRequest, isGivenUp, parseSummary, quarterRequest, quartersIn, taskChangesIn } from '../model/reports'
import type { Period, Report, Summary, SummaryRequest } from '../model/reports'
import type { Settings } from '../model/settings'
import { getBinding, latestRecord } from '../state'
import { changeRecord } from './storage'
import type { TimelineRecord } from '../../types'

/** How often the mod checks whether a period has ended: a report follows its period within about this long. */
export const CHECK_MS = 30_000

/** Failed calls by session and period, until a second marks the period failed. A reload forgets them: a period is then tried afresh. */
const attempts = new Map<string, number>()

/** Set while a check runs, so that two checks never call the model for one period at once. */
let isChecking = false

/** One call; a call the engine rejects, one not answered and an answer that is not a summary are each a failure (undefined). */
async function ask($: EngineInterface, request: SummaryRequest): Promise<Summary | undefined> {
  try {
    const result = await $.model.complete({
      model: request.model,
      system: request.system,
      prompt: request.prompt,
      maxTokens: request.maxTokens,
      timeoutMs: request.timeoutMs,
    })
    return result.isAnswered ? parseSummary(result.text) : undefined
  } catch {
    return undefined
  }
}

/** Makes one period's report from the record as it was read, and keeps it, or counts the failure. */
async function makeOne($: EngineInterface, settings: Settings, record: TimelineRecord, period: Period): Promise<void> {
  const key = `${record.sessionId}:${period.level}:${period.start}`
  const changes = taskChangesIn(record.trees, period.start, period.end).length
  let report: Report | undefined
  const children = period.level === 'hour' ? quartersIn(record.reports, period) : []
  const only = children.length === 1 ? children[0] : undefined
  if (only !== undefined) report = hourFromOne(only, period, changes, await $.clock.now())
  else {
    const request = period.level === 'hour' ? hourRequest(children, period, settings.reportModel) : quarterRequest(record.trees, period, settings.reportModel)
    const summary = await ask($, request)
    if (summary !== undefined) report = { ...period, summary, changes, parts: children.map(child => child.start), madeAt: await $.clock.now() }
  }
  // The session bound may have changed during the call: the report belongs to the one it was made for.
  const isSameSession = (value: TimelineRecord) => value.sessionId === record.sessionId
  if (report !== undefined) {
    const made = report
    attempts.delete(key)
    await changeRecord($, value => (isSameSession(value) ? addReport(value, made) : value))
    return
  }
  const count = (attempts.get(key) ?? 0) + 1
  attempts.set(key, count)
  if (isGivenUp(count)) {
    attempts.delete(key)
    await changeRecord($, value => (isSameSession(value) ? addFailed(value, period) : value))
  }
}

/** Reports every 15-minute period due, then every 1-hour period due once those are made. */
async function makeDue($: EngineInterface, settings: Settings): Promise<void> {
  for (const level of ['quarter', 'hour'] as const) {
    const binding = await getBinding($)
    if (binding === null || !binding.isWorking || binding.storage !== 'ok') return
    const record = await latestRecord($)
    if (record === null || record.sessionId !== binding.sessionId) return
    const now = await $.clock.now()
    for (const period of level === 'quarter' ? dueQuarters(record, now) : dueHours(record, now)) await makeOne($, settings, record, period)
  }
}

/**
 * One check: with reports on, in a session where the mod works, reports what
 * is due. A check while another runs does nothing; the next one picks up.
 */
export async function checkReports($: EngineInterface, settings: Settings): Promise<void> {
  if (!settings.reports || isChecking) return
  isChecking = true
  try {
    await makeDue($, settings)
  } finally {
    isChecking = false
  }
}
