// The working icon's frames and the bar's travelling cell: one counter in state,
// advanced only while a turn of the main conversation runs, so an idle session
// is never redrawn for it.
import type { EngineInterface, Timer } from 'claude-code'

import { hasActiveLeaf } from '../view/derive'
import { changeMotion, getMotion, getRecord } from '../state'

/** Milliseconds between two frames. */
export const FRAME_MS = 200

/** The frame timer of this module environment; a reload stops it and starts afresh. */
let timer: Timer | undefined

/** One frame: advanced only while a tree of the session has an active leaf, the only thing that moves. */
async function tick($: EngineInterface): Promise<void> {
  const record = await getRecord($)
  if (record === null || !record.trees.some(hasActiveLeaf)) return
  await changeMotion($, frame => (frame === null ? null : frame + 1))
}

function run($: EngineInterface): void {
  if (timer !== undefined) return
  timer = $.clock.every(FRAME_MS, () => void tick($).catch(() => undefined))
}

/** Starts the motion at its first frame: a main turn has started. */
export async function startMotion($: EngineInterface): Promise<void> {
  await changeMotion($, () => 0)
  run($)
}

/** Stops the motion: the main turn has ended, or another session is bound. */
export async function stopMotion($: EngineInterface): Promise<void> {
  // The frame is cleared before the handle, so an entry point in between finds a handle and starts no second timer.
  await changeMotion($, () => null)
  timer?.cancel()
  timer = undefined
}

/**
 * Starts the timer again after a reload stopped it, while the motion is still
 * on. A plain read: this runs at every entry point, and must write nothing.
 */
export async function resumeMotion($: EngineInterface): Promise<void> {
  if (timer === undefined && (await getMotion($)) !== null) run($)
}
