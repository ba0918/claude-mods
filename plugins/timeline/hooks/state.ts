// The values the mod keeps in `$.state` (declared in types/index.d.ts), and the
// only functions that read and write them. A read while drawing subscribes the
// drawing; a write redraws it.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { TimelineActivity, TimelineBinding, TimelineOtherSession, TimelineReceipt, TimelineRecord, TimelineView } from '../types'

const bindingAtom = atom({ plugin: 'timeline', key: 'binding' } as const, null)
const recordAtom = atom({ plugin: 'timeline', key: 'record' } as const, null)
const receiptsAtom = atom({ plugin: 'timeline', key: 'receipts' } as const, [])
// The shape names the open requests' form, so a value an earlier version kept reads as idle.
const activityAtom = atom(
  { plugin: 'timeline', key: 'activity' } as const,
  { isTurnRunning: false, openRequests: [], requestsSinceUpdate: 0 },
  { shape: 'activity-by-loop' },
)
const storageNoticeAtom = atom({ plugin: 'timeline', key: 'isStorageNoticePending' } as const, false)
const othersAtom = atom({ plugin: 'timeline', key: 'others' } as const, [])
/** What the pane shows before any press, and again once another session id is bound. */
export const initialView: TimelineView = {
  tab: 'this',
  report: null,
  reportFrom: null,
  reportTask: null,
  viewedTree: null,
  isTreeListOpen: false,
  groups: {},
  details: null,
  viewedSession: null,
}
// The shape names the view's form, so a value an earlier version kept, without the report fields, reads as the initial view.
const viewAtom = atom({ plugin: 'timeline', key: 'view' } as const, initialView, { shape: 'view-with-reports' })

const motionAtom = atom({ plugin: 'timeline', key: 'motion' } as const, null)

export { PANE_ID } from './model/places'

export const idleActivity: TimelineActivity = { isTurnRunning: false, openRequests: [], requestsSinceUpdate: 0 }

export async function getBinding($: EngineInterface): Promise<TimelineBinding | null> {
  return read($, bindingAtom)
}

export async function changeBinding($: EngineInterface, change: (value: TimelineBinding | null) => TimelineBinding | null): Promise<TimelineBinding | null> {
  return update($, bindingAtom, change)
}

export async function getRecord($: EngineInterface): Promise<TimelineRecord | null> {
  return read($, recordAtom)
}

export async function setRecord($: EngineInterface, value: TimelineRecord | null): Promise<void> {
  await update($, recordAtom, () => value)
}

/**
 * The record as it stands now. Every read of one dispatch sees the moment of
 * its first read, so a value another dispatch wrote since is read through
 * `update`, which reads again when its write misses that version.
 */
export async function latestRecord($: EngineInterface): Promise<TimelineRecord | null> {
  return update($, recordAtom, value => value)
}

/** The activity as it stands now, read as `latestRecord` reads. */
export async function latestActivity($: EngineInterface): Promise<TimelineActivity> {
  return update($, activityAtom, value => value)
}

/** The receipts as they stand now, read as `latestRecord` reads. */
export async function latestReceipts($: EngineInterface): Promise<readonly TimelineReceipt[]> {
  return update($, receiptsAtom, value => value)
}

/** Applies a change to the record as it stands when written, so concurrent changes are not lost. */
export async function changeRecordValue($: EngineInterface, change: (value: TimelineRecord) => TimelineRecord): Promise<TimelineRecord | null> {
  return update($, recordAtom, value => (value === null ? null : change(value)))
}

export async function getReceipts($: EngineInterface): Promise<readonly TimelineReceipt[]> {
  return read($, receiptsAtom)
}

export async function changeReceipts($: EngineInterface, change: (value: readonly TimelineReceipt[]) => readonly TimelineReceipt[]): Promise<void> {
  await update($, receiptsAtom, change)
}

export async function getActivity($: EngineInterface): Promise<TimelineActivity> {
  return read($, activityAtom)
}

export async function changeActivity($: EngineInterface, change: (value: TimelineActivity) => TimelineActivity): Promise<TimelineActivity> {
  return update($, activityAtom, change)
}

export async function isStorageNoticePending($: EngineInterface): Promise<boolean> {
  return read($, storageNoticeAtom)
}

export async function setStorageNoticePending($: EngineInterface, value: boolean): Promise<void> {
  await update($, storageNoticeAtom, () => value)
}

export async function getOthers($: EngineInterface): Promise<readonly TimelineOtherSession[]> {
  return read($, othersAtom)
}

export async function setOthers($: EngineInterface, value: readonly TimelineOtherSession[]): Promise<void> {
  await update($, othersAtom, () => value)
}

export async function getView($: EngineInterface): Promise<TimelineView> {
  return read($, viewAtom)
}

/** Changes what the pane shows; called from a press, never while drawing. */
export async function changeView($: EngineInterface, change: (value: TimelineView) => TimelineView): Promise<void> {
  await update($, viewAtom, change)
}

/** The motion's frame, or null when nothing moves. */
export async function getMotion($: EngineInterface): Promise<number | null> {
  return read($, motionAtom)
}

export async function changeMotion($: EngineInterface, change: (value: number | null) => number | null): Promise<void> {
  await update($, motionAtom, change)
}
