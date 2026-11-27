// Serving the four tools' calls: the bound session's model in, its file out.
import type { EngineInterface } from 'claude-code'

import type { Settings } from '../model/settings'
import type { ToolName } from '../model/specs'
import { serialize } from '../model/stored'
import { runPull, runRead, runTasks, runTree } from '../model/tools'
import type { SessionModel, ToolOutcome } from '../model/tools'
import { changeActivity, changeReceipts, changeRecordValue, getReceipts, getRecord } from '../state'
import { bind, openPane } from './bind'
import { persist } from './storage'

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
  const isWrite = name === 'tree' || name === 'tasks'
  if (isWrite) {
    const seen = (await getReceipts($)).find(receipt => receipt.id === e.tool_use_id)
    if (seen !== undefined) return { result: seen.text }
  }
  const record = await getRecord($)
  if (record === null) return { deny: STORAGE_UNAVAILABLE }
  const outcome = run(name, { trees: record.trees, selected: record.selected }, inputOf(e), await $.clock.now())
  if (outcome.error !== undefined) return { deny: outcome.error }
  if (!isWrite || outcome.model === undefined) return { result: outcome.text }
  const { trees, selected } = outcome.model
  const sizeError = serialize({ ...record, trees, selected, lastWriteAt: 0 }).error
  if (sizeError !== undefined) return { deny: sizeError }
  const next = await changeRecordValue($, current => ({ ...current, trees, selected }))
  if (next === null) return { deny: STORAGE_UNAVAILABLE }
  const writeError = await persist($, next)
  if (writeError !== undefined) {
    await changeRecordValue($, current => ({ ...current, trees: record.trees, selected: record.selected }))
    return { deny: writeError }
  }
  await changeReceipts($, list => [...list, { id: e.tool_use_id, text: outcome.text }].slice(-RECEIPTS))
  if (name === 'tasks') await changeActivity($, activity => ({ ...activity, requestsSinceUpdate: 0 }))
  if (record.trees.length === 0 && next.trees.length > 0 && settings.openPaneAutomatically) await openPane($).catch(() => undefined)
  return { result: outcome.text }
}
