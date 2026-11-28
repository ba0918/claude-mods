// What the session is doing, from the events of its turns and permission dialogs.
import type { TimelineActivity, TimelineOpenRequest } from '../../types'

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

/** Where an event comes from: the loop (absent: the main conversation) and, for a permission or tool event, the call's key. */
export type ActivitySource = { agentId?: string; call?: string }

function withoutOne(list: readonly TimelineOpenRequest[], request: TimelineOpenRequest): readonly TimelineOpenRequest[] {
  const index = list.findIndex(open => open.agentId === request.agentId && open.call === request.call)
  return index === -1 ? list : [...list.slice(0, index), ...list.slice(index + 1)]
}

/**
 * The activity after an event of a loop: the main conversation's, or a
 * subagent's when `agentId` is given.
 *
 * No event marks a dialog closing, and only a tool hook could see the allowed
 * call start, at the cost of that tool's move to the background. So a request
 * stays open until its own call, in the loop that asked, finishes, fails or is
 * refused; that loop's next request and the end of its turn close its
 * requests, in case a call's input was rewritten after it was asked for.
 * Another loop's events leave them open. A long call the person allowed shows
 * as awaiting permission until it ends. Only the main conversation's turn
 * starts and ends the running turn.
 */
export function nextActivity(activity: TimelineActivity, event: ActivityEvent, source: ActivitySource = {}): TimelineActivity {
  const agentId = source.agentId ?? null
  const { call } = source
  const openRequests =
    event === 'permission-request' && call !== undefined
      ? [...activity.openRequests, { agentId, call }]
      : event === 'turn-step' || event === 'turn-complete'
        ? activity.openRequests.filter(open => open.agentId !== agentId)
        : call !== undefined && (event === 'post-tool-use' || event === 'post-tool-use-failure' || event === 'permission-denied')
          ? withoutOne(activity.openRequests, { agentId, call })
          : activity.openRequests
  const isMain = agentId === null
  const isTurnRunning = isMain && event === 'turn-start' ? true : isMain && event === 'turn-complete' ? false : activity.isTurnRunning
  return { ...activity, openRequests, isTurnRunning }
}
