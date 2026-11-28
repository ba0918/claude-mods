// Binding the mod to the session `$.session.id()` names, at every entry point.
import type { EngineInterface } from 'claude-code'

import type { Settings } from '../model/settings'
import { parse } from '../model/stored'
import type { StoredFile } from '../model/stored'
import { measureAll } from '../model/tasks'
import { toolSpecs } from '../model/specs'
import { changeActivity, changeBinding, changeReceipts, changeView, getBinding, idleActivity, initialView, latestRecord, PANE_ID, setRecord, setStorageNoticePending } from '../state'
import { dictionary } from '../view/look'
import { resumeMotion, stopMotion } from './motion'
import { checkReports, CHECK_MS } from './reports'
import { refreshOthers } from './others'
import { changeRecord, deleteOldFiles, fileName, inRecordTurn, persist, sessionsDir } from './storage'
import type { TimelineBinding, TimelineRecord } from '../../types'

/** What this module environment has already set up; a reload starts afresh. */
const environment = { hasRegistered: false, hasTimers: false }
let pending: { sessionId: string; done: Promise<TimelineBinding> } | undefined

export const COMMAND = 'timeline'

export async function openPane($: EngineInterface): Promise<void> {
  await $.ui.open({ id: PANE_ID, title: 'Timeline' })
}

/** The state a session is in when no turn runs: every task done, or awaiting input. */
export function idleState(record: Pick<TimelineRecord, 'trees' | 'selected'>): TimelineRecord['state'] {
  const tree = record.trees.find(item => item.id === record.selected)
  return tree !== undefined && measureAll(tree.tasks).get(null)?.status === 'done' ? 'all-done' : 'awaiting-input'
}

async function register($: EngineInterface, settings: Settings): Promise<void> {
  if (environment.hasRegistered) return
  try {
    for (const spec of toolSpecs) await $.tool.register({ ...spec, isDeferred: false })
    await $.command.register({ name: COMMAND, description: dictionary(settings.language).commandDescription })
    environment.hasRegistered = true
  } catch {
    // Registration rejects before the session is ready; the next entry point tries again.
  }
}

async function heartbeat($: EngineInterface): Promise<void> {
  await inRecordTurn(async () => {
    const binding = await getBinding($)
    const record = await latestRecord($)
    if (binding === null || record === null || !binding.hasFile || record.isEnded) return
    await persist($, record)
  })
}

function arm($: EngineInterface, settings: Settings): void {
  if (environment.hasTimers) return
  environment.hasTimers = true
  $.clock.every(60_000, () => void heartbeat($).catch(() => undefined))
  $.clock.every(10_000, () => void refreshOthers($).catch(() => undefined))
  // Also the first check after a session starts or is resumed, which catches up on periods that ended while it was away.
  $.clock.every(CHECK_MS, () => void checkReports($, settings).catch(() => undefined))
}

/** Writes the ended mark to the bound session's file, when it has one. */
export async function endBinding($: EngineInterface): Promise<void> {
  const binding = await getBinding($)
  if (binding === null || !binding.isWorking || !binding.hasFile) return
  await changeRecord($, record => (record.isEnded ? record : { ...record, isEnded: true }))
}

/** A stored session as it is bound again: not ended, and no turn running. */
function restored(stored: StoredFile, cwd: string): TimelineRecord {
  const { lastWriteAt: _written, ...kept } = stored
  return { ...kept, cwd, isEnded: false, state: idleState(kept) }
}

async function loadSession($: EngineInterface, sessionId: string, settings: Settings): Promise<TimelineBinding> {
  const previous = await getBinding($)
  if (previous !== null && previous.sessionId !== sessionId) await endBinding($)
  await changeReceipts($, () => [])
  await changeActivity($, () => idleActivity)
  await stopMotion($)
  await changeView($, () => initialView)
  await setStorageNoticePending($, false)
  const child = await $.env.get('CLAUDE_CODE_CHILD_SESSION')
  if (child !== undefined && child !== '') {
    const binding: TimelineBinding = { sessionId, isWorking: false, storage: 'ok', hasFile: false }
    await setRecord($, null)
    await changeBinding($, () => binding)
    return binding
  }
  const cwd = await $.session.cwd()
  const fresh: TimelineRecord = {
    sessionId,
    trees: [],
    reports: [],
    failed: [],
    selected: null,
    transcriptPath: null,
    transcriptSeen: false,
    cwd,
    lastPromptAt: null,
    state: 'awaiting-input',
    isEnded: false,
  }
  const dir = await sessionsDir($)
  const path = dir === undefined ? undefined : `${dir}/${fileName(sessionId)}`
  // A check that failed is not an answer: the file may be there, so it is not replaced.
  const exists = path === undefined ? undefined : await $.fs.exists(path).catch(() => undefined)
  const text = path !== undefined && exists === true ? await $.fs.read(path).catch(() => undefined) : undefined
  const stored = text === undefined ? undefined : parse(text)
  const isUnavailable = exists === undefined || (exists && stored === undefined)
  const binding: TimelineBinding = { sessionId, isWorking: true, storage: isUnavailable ? 'unavailable' : 'ok', hasFile: stored !== undefined }
  const record = stored === undefined ? fresh : restored(stored, cwd)
  await setRecord($, record)
  await changeBinding($, () => binding)
  if (isUnavailable) await setStorageNoticePending($, true)
  if (stored !== undefined)
    await inRecordTurn(async () => {
      const current = await latestRecord($)
      if (current !== null) await persist($, current)
    })
  if (dir !== undefined) await deleteOldFiles($, dir, sessionId).catch(() => undefined)
  await refreshOthers($).catch(() => undefined)
  if (record.trees.length > 0 && settings.openPaneAutomatically) await openPane($).catch(() => undefined)
  return binding
}

/**
 * Binds the session `$.session.id()` names: when it differs from the one
 * bound, ends the old binding and loads the new session; then makes sure the
 * tools, the command and the timers exist in this module environment.
 * Never called while drawing, which may not write state.
 */
export async function bind($: EngineInterface, settings: Settings): Promise<TimelineBinding> {
  const sessionId = await $.session.id()
  const current = await getBinding($)
  let binding: TimelineBinding
  if (current !== null && current.sessionId === sessionId) binding = current
  else if (pending !== undefined && pending.sessionId === sessionId) binding = await pending.done
  else {
    const done = loadSession($, sessionId, settings)
    pending = { sessionId, done }
    try {
      binding = await done
    } finally {
      if (pending?.done === done) pending = undefined
    }
  }
  if (binding.isWorking) {
    await register($, settings)
    arm($, settings)
    await resumeMotion($)
  }
  return binding
}
