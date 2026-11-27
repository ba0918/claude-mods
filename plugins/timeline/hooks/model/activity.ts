// What the session is doing, from the events of its turns and permission dialogs.
import type { TimelineActivity } from '../../types'

export type ActivityEvent =
  | 'turn-start'
  | 'turn-step'
  | 'turn-complete'
  | 'permission-request'
  | 'post-tool-use'
  | 'post-tool-use-failure'
  | 'permission-denied'

/**
 * Whether an event ends "awaiting permission". No event marks a permission
 * dialog closing, and only a tool hook could see the allowed call start, at
 * the cost of that tool's move to the background; so the state ends when a
 * call finishes, fails or is refused, at the main conversation's next request,
 * or when its turn ends. A long call the person allowed shows as awaiting
 * permission until it ends, and with calls in parallel, any one of them
 * finishing ends it.
 */
export function endsPermissionWait(event: ActivityEvent): boolean {
  return (
    event === 'post-tool-use' ||
    event === 'post-tool-use-failure' ||
    event === 'permission-denied' ||
    event === 'turn-step' ||
    event === 'turn-complete'
  )
}

/** The activity after an event of the main conversation (a permission dialog: of any loop). */
export function nextActivity(activity: TimelineActivity, event: ActivityEvent): TimelineActivity {
  const isAwaitingPermission = event === 'permission-request' ? true : endsPermissionWait(event) ? false : activity.isAwaitingPermission
  const isTurnRunning = event === 'turn-start' ? true : event === 'turn-complete' ? false : activity.isTurnRunning
  return { ...activity, isAwaitingPermission, isTurnRunning }
}
