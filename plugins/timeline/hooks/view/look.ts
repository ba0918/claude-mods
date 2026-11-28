// Icons, colours, labels, percentages and bar shares, for every view.
import type { Language } from '../model/settings'
import type { SessionState } from '../model/stored'
import type { Parts, Status } from '../model/tasks'

/** An icon and its colour as a theme key; no colour means dimmed. */
export type Look = { icon: string; color?: string; bold?: boolean }

export const taskIcons: Record<Status, Look> = {
  done: { icon: '✓', color: 'success' },
  active: { icon: '▶', color: 'suggestion' },
  pending: { icon: '·' },
  blocked: { icon: '!', color: 'warning', bold: true },
  paused: { icon: '‖', color: 'inactive' },
  retired: { icon: '×' },
}

/** The working icon's frames, shown in turn in place of an active leaf's icon while a turn runs. */
export const workingFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const

/** An active leaf's look: the working frame `frame` points at while a turn runs (`frame` given), otherwise `▶`. */
export function activeLook(frame: number | undefined): Look {
  return frame === undefined ? taskIcons.active : { icon: workingFrames[frame % workingFrames.length] ?? taskIcons.active.icon, color: 'suggestion' }
}

export const newIcon: Look & { color: string } = { icon: '●', color: 'claude' }

export const sessionIcons: Record<SessionState, Look & { color: string }> = {
  'awaiting-permission': { icon: '?', color: 'warning', bold: true },
  'awaiting-input': { icon: '❯', color: 'suggestion' },
  running: { icon: '▶', color: 'suggestion' },
  'all-done': { icon: '✓', color: 'success' },
}

export type Dictionary = {
  status: Record<Status, string>
  /** The session state badge's labels. */
  sessionState: Record<SessionState, string>
  /** The heading of the pane's tree. */
  tasksHeading: string
  /** The heading of the newest changes. */
  recent: string
  /** In the overview, after how many leaves are done of how many. */
  tasksDone: string
  /** The headings of a task's note in its details, by its status: neither done nor blocked, done, blocked. */
  nowNote: string
  result: string
  blockedOn: string
  isNew: string
  /** What happened when a pending task became active. */
  started: string
  /** What happened when any other task became active. */
  resumed: string
  /** What happened in a revision that changed neither status nor done. */
  noteChange: string
  /** In task details, before the time a task that never became active was created. */
  created: string
  /** In task details, the number of a task's revisions. */
  updates: (count: number) => string
  thisSession: string
  allSessions: string
  others: string
  /** The tag on the current session in the session list. */
  thisSessionTag: string
  storageUnavailable: string
  more: (count: number) => string
  back: string
  description: string
  details: string
  history: string
  /** The tree list's heading. */
  trees: string
  noSessions: string
  noTree: string
  /** The /timeline command's description in the command list. */
  commandDescription: string
  /** What /timeline answers once it has opened the pane. */
  paneOpened: string
  ago: (ms: number) => string
  elapsed: (ms: number) => string
  reports: string
  /** A gap between reports. */
  noActivity: string
  reportFailed: string
  quarterReport: string
  hourReport: string
  /** After the number of task changes in report details. */
  changes: string
  changeCount: (count: number) => string
  progress: string
  openQuestions: string
  thingsYouCanDo: string
  includedReports: string
  /** The Reports tab's first row: the current time. */
  nowAt: (clock: string) => string
  /** The Reports tab without any report. */
  noReports: string
  /** The Reports tab with the setting `reports` off. */
  reportsOff: string
  /** A gap's length, written without spaces: `1h45m`. */
  span: (ms: number) => string
}

function compact(ms: number, units: { d: string; h: string; m: string }): string {
  return duration(ms, units).replace(/ /g, '')
}

function duration(ms: number, units: { d: string; h: string; m: string }): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  if (minutes < 60) return `${minutes}${units.m}`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}${units.h} ${minutes % 60}${units.m}`
  return `${Math.floor(hours / 24)}${units.d} ${hours % 24}${units.h}`
}

const en: Dictionary = {
  status: { done: 'done', active: 'active', pending: 'pending', blocked: 'blocked', paused: 'paused', retired: 'retired' },
  sessionState: { running: 'running', 'awaiting-input': 'awaiting input', 'awaiting-permission': 'awaiting permission', 'all-done': 'all done' },
  tasksHeading: 'Tasks',
  recent: 'Recent',
  tasksDone: 'tasks done',
  nowNote: 'Now',
  result: 'Result',
  blockedOn: 'Blocked on',
  isNew: 'new',
  started: 'started',
  resumed: 'resumed',
  noteChange: 'note',
  created: 'created',
  updates: count => `${count} ${count === 1 ? 'update' : 'updates'}`,
  thisSession: 'This session',
  allSessions: 'All sessions',
  others: 'others',
  thisSessionTag: 'this session',
  storageUnavailable: 'timeline: storage for this session cannot be read',
  more: count => `${count} more`,
  back: 'Back',
  description: 'Description',
  details: 'Details',
  history: 'History',
  trees: 'Trees',
  noSessions: 'No live session has a tree.',
  noTree: 'No task tree in this session yet.',
  commandDescription: "Open the timeline pane: this session's task tree and every live session.",
  paneOpened: 'Opened the timeline pane.',
  ago: ms => (ms < 60_000 ? 'now' : `${duration(ms, { d: 'd', h: 'h', m: 'm' })} ago`),
  elapsed: ms => duration(ms, { d: 'd', h: 'h', m: 'm' }),
  reports: 'Reports',
  noActivity: 'no activity',
  reportFailed: 'report failed',
  quarterReport: '15 min report',
  hourReport: '1 h report',
  changes: 'changes',
  changeCount: count => `${count} ${count === 1 ? 'change' : 'changes'}`,
  progress: 'Progress',
  openQuestions: 'Open questions',
  thingsYouCanDo: 'Things you can do',
  includedReports: 'Included reports',
  nowAt: clock => `now ${clock}`,
  noReports: 'No report yet. The first comes after the first 15-minute period with a task change.',
  reportsOff: 'Reports are off (setting: reports). No new report is made.',
  span: ms => compact(ms, { d: 'd', h: 'h', m: 'm' }),
}

const ja: Dictionary = {
  status: { done: '完了', active: '作業中', pending: '未着手', blocked: '待ち', paused: '一時停止', retired: '取りやめ' },
  sessionState: { running: '実行中', 'awaiting-input': '入力待ち', 'awaiting-permission': '許可待ち', 'all-done': '全タスク完了' },
  tasksHeading: 'タスク',
  recent: '最近の変更',
  tasksDone: 'タスク完了',
  nowNote: 'いまの状況',
  result: '結果',
  blockedOn: '待っている理由',
  isNew: '新着',
  started: '開始',
  resumed: '再開',
  noteChange: 'メモの更新',
  created: '作成',
  updates: count => `更新 ${count} 回`,
  thisSession: 'このセッション',
  allSessions: '全セッション',
  others: 'ほか',
  thisSessionTag: 'このセッション',
  storageUnavailable: 'timeline: このセッションの保存ファイルを読めません',
  more: count => `ほか ${count} 件`,
  back: '戻る',
  description: '説明',
  details: '詳細',
  history: '履歴',
  trees: 'ツリー',
  noSessions: 'ツリーのある稼働中のセッションはありません。',
  noTree: 'このセッションにはまだタスクツリーがありません。',
  commandDescription: 'timeline ペインを開く: このセッションのタスクツリーと、稼働中の全セッション',
  paneOpened: 'timeline ペインを開きました。',
  ago: ms => (ms < 60_000 ? '今' : `${duration(ms, { d: '日', h: '時間', m: '分' })}前`),
  elapsed: ms => duration(ms, { d: '日', h: '時間', m: '分' }),
  reports: 'レポート',
  noActivity: '活動なし',
  reportFailed: 'レポートの作成に失敗',
  quarterReport: '15分のレポート',
  hourReport: '1時間のレポート',
  changes: '件の変更',
  changeCount: count => `${count}件の変更`,
  progress: '進捗',
  openQuestions: '未確定事項',
  thingsYouCanDo: '協力できること',
  includedReports: '含まれるレポート',
  nowAt: clock => `現在 ${clock}`,
  noReports: 'レポートはまだありません。タスクの変更がある最初の 15 分の区間が終わると作成されます。',
  reportsOff: 'レポートの作成はオフです(設定 reports)。新しいレポートは作成されません。',
  span: ms => compact(ms, { d: '日', h: '時間', m: '分' }),
}

export function dictionary(language: Language): Dictionary {
  return language === 'ja' ? ja : en
}

/** Progress as a whole percentage, rounded down; 100 only for what is done. */
export function percent(progress: number, isDone: boolean): string {
  // The tolerance absorbs the floating-point error of the product, as in 0.29 * 100 = 28.999…
  const value = Math.floor(progress * 100 + 1e-9)
  return `${isDone ? value : Math.min(99, value)}%`
}

/** Cells of a bar `width` wide per share, summing to the width (largest remainder). */
export function barCells(parts: Parts, width: number): Parts {
  const keys = ['done', 'active', 'blocked', 'rest'] as const
  const cells = { done: 0, active: 0, blocked: 0, rest: 0 }
  const exact = keys.map(key => ({ key, value: Math.max(0, parts[key]) * width }))
  for (const { key, value } of exact) cells[key] = Math.floor(value)
  let left = width - keys.reduce((sum, key) => sum + cells[key], 0)
  const byRemainder = [...exact].sort((a, b) => b.value - Math.floor(b.value) - (a.value - Math.floor(a.value)))
  for (const { key } of byRemainder) {
    if (left <= 0) break
    cells[key] += 1
    left -= 1
  }
  return cells
}
