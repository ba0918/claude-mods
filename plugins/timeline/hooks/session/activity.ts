// Keeping the session state, and writing it to the file when it changes.
import type { EngineInterface } from 'claude-code'

import { nextActivity } from '../model/activity'
import type { ActivityEvent } from '../model/activity'
import type { Settings } from '../model/settings'
import { sessionState } from '../model/stored'
import { changeActivity } from '../state'
import { bind, idleState } from './bind'
import { changeRecord } from './storage'

export async function noteActivity($: EngineInterface, settings: Settings, event: ActivityEvent): Promise<void> {
  const binding = await bind($, settings)
  if (!binding.isWorking) return
  const activity = await changeActivity($, value => nextActivity(value, event))
  await changeRecord($, record => {
    const state = sessionState({
      isAwaitingPermission: activity.isAwaitingPermission,
      isTurnRunning: activity.isTurnRunning,
      isTreeDone: idleState(record) === 'all-done',
    })
    return state === record.state ? record : { ...record, state }
  })
}
