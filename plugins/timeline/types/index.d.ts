// The timeline mod's state contract: the values it keeps in `$.state`, and the
// task model they are made of.

export type TimelineStatus = 'pending' | 'active' | 'paused' | 'blocked' | 'done' | 'retired'
export type TimelineDone = readonly [number, number]

export type TimelineRevision = {
  at: number
  title: string
  parent: string | null
  status: TimelineStatus
  progress: number
  previousProgress: number | null
  done: TimelineDone
  weight: number
  note: string
  /** True for a group's revision made because its children changed. */
  isDerived: boolean
}

export type TimelineTask = {
  id: string
  parent: string | null
  title: string
  description: string
  status: TimelineStatus
  done: TimelineDone
  weight: number
  note: string
  details: string
  history: readonly TimelineRevision[]
}

export type TimelineTree = {
  id: string
  title: string
  description: string
  createdAt: number
  tasks: readonly TimelineTask[]
}

export type TimelineSessionState = 'awaiting-permission' | 'running' | 'all-done' | 'awaiting-input'

/** A report's level: a 15-minute period or a 1-hour period. */
export type TimelineReportLevel = 'quarter' | 'hour'

/** One period of a session, aligned to the local clock; `end` is exclusive. */
export type TimelinePeriod = { level: TimelineReportLevel; start: number; end: number }

/** A report's headline and three lists of short sentences. */
export type TimelineSummary = {
  /** One sentence naming the main result of the period; absent in a report stored before headlines existed. */
  headline?: string
  progress: readonly string[]
  uncertainties: readonly string[]
  userActions: readonly string[]
}

/** A summary of one period of the session, made from its task changes. */
export type TimelineReport = TimelinePeriod & {
  summary: TimelineSummary
  /** The number of task changes in the period. */
  changes: number
  /** For a 1-hour report, the starts of the 15-minute reports it was made from; empty otherwise. */
  parts: readonly number[]
  /** When it was made, for the new-change rule. */
  madeAt: number
}

/** What a session keeps and stores: its file's contents less the write time. */
export type TimelineRecord = {
  sessionId: string
  trees: readonly TimelineTree[]
  reports: readonly TimelineReport[]
  /** Periods whose report failed twice and is not tried again. */
  failed: readonly TimelinePeriod[]
  selected: string | null
  transcriptPath: string | null
  transcriptSeen: boolean
  cwd: string
  lastPromptAt: number | null
  state: TimelineSessionState
  isEnded: boolean
}

/**
 * The session the mod is bound to. `storage` is `ok`, or `unavailable` when its
 * file could not be read or parsed, or no configuration directory was found.
 */
export type TimelineBinding = {
  sessionId: string
  isWorking: boolean
  storage: 'ok' | 'unavailable'
  hasFile: boolean
}

/** The result of a `tree` or `tasks` call already applied, by tool-use id. */
export type TimelineReceipt = { id: string; text: string }

/** An open permission dialog: the loop that asked (null: the main conversation) and its call, by tool name and input. */
export type TimelineOpenRequest = { agentId: string | null; call: string }

/** What the turn in progress has done, for the reminder and the session state. */
export type TimelineActivity = {
  isTurnRunning: boolean
  /** The calls whose permission dialog is open; one entry per dialog. */
  openRequests: readonly TimelineOpenRequest[]
  requestsSinceUpdate: number
}

/** Another live session's stored file, as last read. */
export type TimelineOtherSession = TimelineRecord & { lastWriteAt: number }

/**
 * What the pane shows, changed by the person's presses: the tab, the tree
 * shown (null: the selected one), whether the tree list is open, whether the
 * plan is open, groups opened or closed by hand (by tree, then task), and the
 * task whose details are open. The model selecting or starting a tree sets the
 * tree shown back to the selected one and closes the tree list.
 */
export type TimelineView = {
  tab: 'this' | 'reports' | 'all'
  /** The report whose details are open, as `level:start`; null: the Reports tab's list. */
  report: string | null
  /** The 1-hour report an included report was opened from, which back returns to. */
  reportFrom: string | null
  /** The task whose details were opened from a report, by tree and task id. */
  reportTask: { treeId: string; taskId: string } | null
  viewedTree: string | null
  isTreeListOpen: boolean
  groups: Readonly<Record<string, Readonly<Record<string, boolean>>>>
  details: string | null
  /** Another session shown read-only from the session list. */
  viewedSession: string | null
}

declare module 'claude-code' {
  interface PluginState {
    timeline: {
      binding: TimelineBinding | null
      record: TimelineRecord | null
      receipts: readonly TimelineReceipt[]
      activity: Shaped<TimelineActivity>
      isStorageNoticePending: boolean
      others: readonly TimelineOtherSession[]
      view: Shaped<TimelineView>
      /** The frame of the motion while a turn runs; null when nothing moves. */
      motion: number | null
    }
  }
}
