// Serving the four tools' calls: the bound session's model in, its file out.
import type { EngineInterface } from 'claude-code'

import type { Settings } from '../model/settings'
import type { ToolName } from '../model/specs'
import { serialize } from '../model/stored'
import { runPull, runRead, runTasks, runTree } from '../model/tools'
import type { SessionModel, ToolOutcome } from '../model/tools'
import { changeActivity, changeReceipts, changeView, getRecord, latestReceipts, latestRecord } from '../state'
import { bind, openPane } from './bind'
import { inRecordTurn, persist, replaceRecord } from './storage'
import type { TimelineRecord } from '../../types'

export const STORAGE_UNAVAILABLE =
  'Timeline storage is unavailable for this session. Continue the ordinary work without creating a replacement tree.'

/** How many applied `tree` and `tasks` results are remembered by tool-use id. */
const RECEIPTS = 200

const reserved = new Set(['tool', 'tool_use_id', 'agentId', 'requestMeta', 'consent'])

function inputOf(e: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(e).filter(([key]) => !reserved.has(key)))
}

function run(name: ToolName, model: SessionModel, input: unknown, now: number): ToolOutcome {
  if (name === 'tree') return runTree(model, input, now, () => crypto.randomUUID())
  if (name === 'tasks') return runTasks(model, input, now)
  if (name === 'pull') return runPull(model, input)
  return runRead(model, input)
}

/**
 * Answers one call of a tool of the mod, as `tool.run` does: `{ result }`, or
 * `{ deny }` as the call's error. A `tree` or `tasks` call already applied
 * answers its first result again.
 */
export async function serveTool(
  $: EngineInterface,
  name: ToolName,
  e: Record<string, unknown> & { tool_use_id: string; agentId?: string },
  settings: Settings,
): Promise<{ result: string } | { deny: string }> {
  const binding = await bind($, settings)
  if (!binding.isWorking) return { deny: 'timeline does not work in this session.' }
  if (e.agentId !== undefined) return { deny: 'timeline tools are for the main conversation; report your progress to it instead.' }
  if (binding.storage !== 'ok') return { deny: STORAGE_UNAVAILABLE }
  if (name === 'pull' || name === 'read') {
    const record = await getRecord($)
    if (record === null) return { deny: STORAGE_UNAVAILABLE }
    const outcome = run(name, { trees: record.trees, selected: record.selected }, inputOf(e), await $.clock.now())
    return outcome.error !== undefined ? { deny: outcome.error } : { result: outcome.text }
  }
  const answer = await inRecordTurn(() => applyWrite($, name, e))
  if (answer.isFirstTree && settings.openPaneAutomatically) await openPane($).catch(() => undefined)
  return answer.reply
}

/**
 * A `tree` or `tasks` call in the record's turn: applied to the record as it
 * stands, written, and only then kept, so a refused or failed call changes nothing.
 */
async function applyWrite(
  $: EngineInterface,
  name: 'tree' | 'tasks',
  e: Record<string, unknown> & { tool_use_id: string },
): Promise<{ reply: { result: string } | { deny: string }; isFirstTree: boolean }> {
  const refused = (deny: string) => ({ reply: { deny }, isFirstTree: false })
  const seen = (await latestReceipts($)).find(receipt => receipt.id === e.tool_use_id)
  if (seen !== undefined) return { reply: { result: seen.text }, isFirstTree: false }
  const record = await latestRecord($)
  if (record === null) return refused(STORAGE_UNAVAILABLE)
  const outcome = run(name, { trees: record.trees, selected: record.selected }, inputOf(e), await $.clock.now())
  if (outcome.error !== undefined) return refused(outcome.error)
  if (outcome.model === undefined) return { reply: { result: outcome.text }, isFirstTree: false }
  const next: TimelineRecord = { ...record, trees: outcome.model.trees, selected: outcome.model.selected }
  const sizeError = serialize({ ...next, lastWriteAt: 0 }).error
  if (sizeError !== undefined) return refused(sizeError)
  const writeError = await persist($, next)
  if (writeError !== undefined) return refused(writeError)
  if (!(await replaceRecord($, record, next))) return refused(STORAGE_UNAVAILABLE)
  await changeReceipts($, list => [...list, { id: e.tool_use_id, text: outcome.text }].slice(-RECEIPTS))
  if (name === 'tasks') await changeActivity($, activity => ({ ...activity, requestsSinceUpdate: 0 }))
  // The model selected or started a tree: the pane shows the selected tree again.
  // Details shown of another session's task are left open: they are not of this tree.
  if (name === 'tree' || next.selected !== record.selected)
    await changeView($, view => {
      const details = view.tab === 'all' ? view.details : null
      return view.viewedTree === null && !view.isTreeListOpen && view.details === details ? view : { ...view, viewedTree: null, isTreeListOpen: false, details }
    })
  return { reply: { result: outcome.text }, isFirstTree: record.trees.length === 0 && next.trees.length > 0 }
}
