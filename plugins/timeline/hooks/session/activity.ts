// Keeping the session state, and writing it to the file when it changes.
import type { EngineInterface } from 'claude-code'

import { isAwaitingPermission, nextActivity } from '../model/activity'
import type { ActivityEvent, ActivitySource } from '../model/activity'
import type { Settings } from '../model/settings'
import { sessionState } from '../model/stored'
import { changeActivity, latestActivity } from '../state'
import { bind, idleState } from './bind'
import { changeRecord } from './storage'

export async function noteActivity($: EngineInterface, settings: Settings, event: ActivityEvent, source: ActivitySource = {}): Promise<void> {
  const binding = await bind($, settings)
  if (!binding.isWorking) return
  await changeActivity($, value => nextActivity(value, event, source))
  await changeRecord($, async record => {
    const activity = await latestActivity($)
    const state = sessionState({
      isAwaitingPermission: isAwaitingPermission(activity),
      isTurnRunning: activity.isTurnRunning,
      isTreeDone: idleState(record) === 'all-done',
    })
    return state === record.state ? record : { ...record, state }
  })
}
