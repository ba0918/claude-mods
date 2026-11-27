// What the views draw from: the bound session's state, read while drawing so a
// later write redraws them. Nothing here writes.
import type { EngineInterface } from 'claude-code'

import { barCounts } from '../model/sessions'
import type { Settings } from '../model/settings'
import type { StoredFile } from '../model/stored'
import { getBinding, getOthers, getRecord } from '../state'
import { selectedTree, treeView } from '../view/derive'
import type { TreeView } from '../view/derive'
import type { TimelineRecord } from '../../types'

export type SessionView =
  | { kind: 'none' }
  | { kind: 'unavailable'; others: readonly StoredFile[]; now: number }
  | { kind: 'ok'; record: TimelineRecord; view: TreeView | undefined; others: readonly StoredFile[]; now: number; ownFile: StoredFile | null }

/** The bound session as the views see it: nothing in a child session or before a bind. */
export async function sessionView($: EngineInterface, _settings: Settings): Promise<SessionView> {
  const binding = await getBinding($)
  if (binding === null || !binding.isWorking) return { kind: 'none' }
  const others = await getOthers($)
  const now = await $.clock.now()
  if (binding.storage !== 'ok') return { kind: 'unavailable', others, now }
  const record = await getRecord($)
  if (record === null) return { kind: 'none' }
  const tree = selectedTree(record)
  return {
    kind: 'ok',
    record,
    view: tree === undefined ? undefined : treeView(tree, record.lastPromptAt),
    others,
    now,
    ownFile: binding.hasFile ? { ...record, lastWriteAt: now } : null,
  }
}

export function othersCounts(view: SessionView & { kind: 'ok' }) {
  return barCounts(view.ownFile, view.others, view.now)
}
