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

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * A tool call as a permission request and the events after it both describe it:
 * by tool name and input, since a permission request carries no tool-use id.
 */
export function callKey(toolName: string, input: unknown): string {
  return `${toolName}\n${stableJson(input)}`
}

/** Whether a dialog is open: a permission request not yet followed by its call's end. */
export function isAwaitingPermission(activity: TimelineActivity): boolean {
  return activity.openRequests.length > 0
}

function withoutOne(list: readonly string[], key: string): readonly string[] {
  const index = list.indexOf(key)
  return index === -1 ? list : [...list.slice(0, index), ...list.slice(index + 1)]
}

/**
 * The activity after an event of the main conversation (a permission dialog: of
 * any loop); `call` is the call's key for a permission or tool event.
 *
 * No event marks a dialog closing, and only a tool hook could see the allowed
 * call start, at the cost of that tool's move to the background. So a request
 * stays open until its own call finishes, fails or is refused; the main
 * conversation's next request and the end of its turn close every request, in
 * case a call's input was rewritten after it was asked for. A long call the
 * person allowed shows as awaiting permission until it ends.
 */
export function nextActivity(activity: TimelineActivity, event: ActivityEvent, call?: string): TimelineActivity {
  const openRequests =
    event === 'permission-request' && call !== undefined
      ? [...activity.openRequests, call]
      : event === 'turn-step' || event === 'turn-complete'
        ? []
        : call !== undefined && (event === 'post-tool-use' || event === 'post-tool-use-failure' || event === 'permission-denied')
          ? withoutOne(activity.openRequests, call)
          : activity.openRequests
  const isTurnRunning = event === 'turn-start' ? true : event === 'turn-complete' ? false : activity.isTurnRunning
  return { ...activity, openRequests, isTurnRunning }
}
