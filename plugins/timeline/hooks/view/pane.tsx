// The pane's This session view: docked, narrow, and task details.
import type { RenderChildren } from 'claude-code'

import { clockOf } from '../model/reports'
import { measureAll } from '../model/tasks'
import type { Measure, Revision, Status, Task, Tree } from '../model/tasks'
import type { SessionState } from '../model/stored'
import type { Dictionary } from './look'
import { activeLook, newIcon, percent, sessionIcons, taskIcons } from './look'
import { changesOf, doneText, treeView } from './derive'
import type { Change, TreeView } from './derive'
import { GAP, alignRight, cellWidth, cutToCells, roomLeft, wrapToCells } from './cells'
import { PERCENT_CELLS, SMALL_BAR_CELLS, heading, icon, progressBar, smallBar, tableRow } from './pieces'
import { treeList } from './trees'
import type { Table } from './pieces'
import type { TimelineView } from '../../types'

/** What a press in the pane asks for; the hook turns each into a view change. */
export type PaneActions = {
  showTree: (treeId: string) => void
  openTrees: () => void
  closeTrees: () => void
  toggleGroup: (treeId: string, taskId: string, isOpen: boolean) => void
  openDetails: (taskId: string) => void
  closeDetails: () => void
  showTab: (tab: TimelineView['tab']) => void
}

export type ThisSessionInput = {
  trees: readonly Tree[]
  /** The tree shown: the viewed one, else the model's selected one. */
  shown: Tree | undefined
  /** The state of the session the tree belongs to, for the badge. */
  state: SessionState
  lastPromptAt: number | null
  /** Whether the tree list is open; drawn only while the session has more than one tree. */
  isTreeListOpen: boolean
  /** The groups the person closed or opened; a group not in it is open. */
  groups: Readonly<Record<string, boolean>>
  details: string | null
  now: number
  columns: number
  isInline: boolean
  words: Dictionary
  /** Read-only views of another session draw no tabs here: the list draws its own back control. */
  keyPrefix: string
  /** The motion's frame while a turn runs; absent, nothing moves. */
  frame?: number
}

/** How many changes the Recent section shows. */
const RECENT_SHOWN = 5
/** The cells the overview's border and its padding take from a row, both sides together. */
const BORDER_CELLS = 4
/** Between the parts of a line laid out without columns, as the bar separates its parts: never `·`, the pending icon. */
const SEPARATOR = ' '.repeat(GAP)

const clock = clockOf

/** What a revision did: `started` or `resumed` for becoming active, the status label for another status, `done` before and after, or `note`. */
function changeText(revision: Revision, previous: Revision | undefined, words: Dictionary): string {
  if (previous === undefined || previous.status !== revision.status) {
    if (revision.status !== 'active') return words.status[revision.status]
    return previous === undefined || previous.status === 'pending' ? words.started : words.resumed
  }
  if (previous.done[0] !== revision.done[0] || previous.done[1] !== revision.done[1])
    return `${previous.done[0]}/${previous.done[1]} → ${revision.done[0]}/${revision.done[1]}`
  return words.noteChange
}

/** A leaf's value at its right in the Tasks section and in task details: its status label, then its done figures when it is not done and they are not `[0, 1]`. */
function statusText(task: Pick<Task, 'done'> & { status: Status }, words: Dictionary): string {
  const figures = task.status === 'done' ? undefined : doneText(task)
  return figures === undefined ? words.status[task.status] : `${words.status[task.status]} ${figures}`
}

/** `guide`: the guide lines in front of the row; `below`: what continues them on a line under the row. */
type TreeRow = { task: Task; guide: string; below: string } & ({ kind: 'group'; isOpen: boolean; children: number } | { kind: 'leaf' })

/** The tree's rows in order, every group open unless the person closed it; retired tasks left out. */
function treeRows(tree: Tree, groups: Readonly<Record<string, boolean>>): TreeRow[] {
  const live = tree.tasks.filter(task => task.status !== 'retired')
  const childrenOf = (id: string | null) => live.filter(task => task.parent === id)
  const rows: TreeRow[] = []
  // A child's guide is `│` with more siblings after it, `└` for the last; below it, its column goes on as `│` or blank.
  const visit = (parent: string | null, above: string) => {
    const children = childrenOf(parent)
    children.forEach((task, index) => {
      const isLast = index === children.length - 1
      const guide = parent === null ? '' : `${above}${isLast ? '└' : '│'} `
      const below = parent === null ? '' : `${above}${isLast ? ' ' : '│'} `
      const count = childrenOf(task.id).length
      if (count > 0) {
        const isOpen = groups[task.id] ?? true
        rows.push({ kind: 'group', task, guide, below, isOpen, children: count })
        if (isOpen) visit(task.id, below)
      } else rows.push({ kind: 'leaf', task, guide, below })
    })
  }
  visit(null, '')
  return rows
}

/**
 * A leaf row: icon and title, its status at the right in `right` cells; under an
 * active or blocked leaf its note, one row, from the cell its title starts at.
 */
function leafBlock(ui: Table, row: TreeRow, right: number, input: ThisSessionInput, actions: PaneActions) {
  const { Box, Button, Text } = ui
  const { task } = row
  const look = task.status === 'active' ? activeLook(input.frame) : taskIcons[task.status]
  const isActive = task.status === 'active'
  const isBlocked = task.status === 'blocked'
  const isDone = task.status === 'done'
  const color = isBlocked ? 'warning' : undefined
  const lead = cellWidth(`${row.guide}${look.icon} `)
  const title = cutToCells(task.title, roomLeft(input.columns, lead, right))
  const hasNote = (isActive || isBlocked) && task.note !== ''
  return (
    <Box flexDirection="column" width={input.columns}>
      {tableRow(
        ui,
        input.columns,
        <Button key={`${input.keyPrefix}leaf:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
          <Text dimColor>{row.guide}</Text>
          {isDone ? <Text dimColor>{look.icon}</Text> : icon(ui, look)}{' '}
          <Text bold={isActive} color={color} dimColor={isDone}>
            {title}
          </Text>
        </Button>,
        <Text color={isDone ? undefined : look.color} dimColor={isDone || look.color === undefined}>
          {alignRight(statusText(task, input.words), right)}
        </Text>,
      )}
      {hasNote && (
        <Text wrap="truncate-end">
          <Text dimColor>{row.below}</Text>
          <Text color={color} dimColor={!isBlocked}>
            {' '.repeat(lead - cellWidth(row.below))}
            {cutToCells(task.note, input.columns - lead)}
          </Text>
        </Text>
      )}
    </Box>
  )
}

/** A group row: the turn mark, the title, its number of children when closed, and a small bar at the right in `right` cells. */
function groupRow(ui: Table, row: TreeRow & { kind: 'group' }, right: number, measure: Measure | undefined, tree: Tree, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const { task } = row
  const turn = row.isOpen ? '▾ ' : '▸ '
  const count = row.isOpen ? '' : `  ${row.children}`
  const title = cutToCells(task.title, roomLeft(input.columns, cellWidth(row.guide + turn + count), right))
  return tableRow(
    ui,
    input.columns,
    <Button key={`${input.keyPrefix}group:${task.id}`} plain onPress={() => actions.toggleGroup(tree.id, task.id, !row.isOpen)}>
      <Text dimColor>{row.guide}</Text>
      <Text dimColor>{turn}</Text>
      <Text bold={row.isOpen}>{title}</Text>
      {count !== '' && <Text dimColor>{count}</Text>}
    </Button>,
    <Text>
      {' '.repeat(right - SMALL_BAR_CELLS)}
      {smallBar(ui, measure?.parts ?? { done: 0, active: 0, blocked: 0, rest: 1 }, percent(measure?.progress ?? 0, measure?.status === 'done'))}
    </Text>,
  )
}

/** One right column for the rows, as wide as the widest value, so every value ends at one cell and every small bar starts at one. */
function rightColumn(rows: readonly TreeRow[], words: Dictionary): number {
  return Math.max(0, ...rows.map(row => (row.kind === 'group' ? SMALL_BAR_CELLS : cellWidth(statusText(row.task, words)))))
}

/** The Tasks section: the tree, its heading with the number of leaves. */
function tasksSection(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const rows = treeRows(view.tree, input.groups)
  if (rows.length === 0) return null
  const right = rightColumn(rows, input.words)
  const measures = measureAll(view.tree.tasks)
  return [
    heading(ui, input.words.tasksHeading, input.columns, { text: String(view.leaves.length) }),
    ...rows.map(row => (row.kind === 'group' ? groupRow(ui, row, right, measures.get(row.task.id), view.tree, input, actions) : leafBlock(ui, row, right, input, actions))),
  ]
}

/** Narrow: the active and blocked leaves in tree order, drawn as the Tasks section draws them, without guide lines or groups. */
function narrowLeaves(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const rows = treeRows(view.tree, {})
    .filter(row => row.kind === 'leaf' && (row.task.status === 'active' || row.task.status === 'blocked'))
    .map(row => ({ ...row, guide: '', below: '' }))
  const right = rightColumn(rows, input.words)
  return rows.map(row => leafBlock(ui, row, right, input, actions))
}

/** One change as a table row: the new-change rule, the time, the icon of the status after it, the title, and what happened at the right. */
function recentRow(ui: Table, change: Change, text: string, width: number, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const { revision, isNew } = change
  const isDim = !change.isLatest
  const time = `${clock(revision.at)} `
  const look = taskIcons[revision.status]
  const lead = 1 + cellWidth(`${time}${look.icon} `)
  return tableRow(
    ui,
    input.columns,
    <Button key={`${input.keyPrefix}recent:${change.task.id}:${change.index}`} plain onPress={() => actions.openDetails(change.task.id)}>
      {isNew ? <Text color={newIcon.color}>▌</Text> : <Text> </Text>}
      <Text dimColor>{time}</Text>
      {isDim ? <Text dimColor>{look.icon}</Text> : icon(ui, look)}{' '}
      <Text bold={isNew && !isDim} dimColor={isDim}>
        {cutToCells(revision.title, roomLeft(input.columns, lead, width))}
      </Text>
    </Button>,
    <Text color={isDim ? undefined : look.color} dimColor={isDim || look.color === undefined}>
      {alignRight(text, width)}
    </Text>,
  )
}

/** The Recent section: the newest changes; the heading counts every new change, also those not shown. */
function recentSection(ui: Table, input: ThisSessionInput, tree: Tree, actions: PaneActions) {
  const changes = changesOf(tree, input.lastPromptAt)
  if (changes.length === 0) return null
  const fresh = changes.filter(change => change.isNew).length
  const shown = changes.slice(0, RECENT_SHOWN).map(change => ({ change, text: changeText(change.revision, change.previous, input.words) }))
  // One right column for every row, as wide as the widest change, so every change ends at one cell.
  const width = Math.max(0, ...shown.map(({ text }) => cellWidth(text)))
  return [
    heading(ui, input.words.recent, input.columns, fresh > 0 ? { text: `${input.words.isNew} ${fresh}`, color: newIcon.color } : undefined),
    ...shown.map(({ change, text }) => recentRow(ui, change, text, width, input, actions)),
  ]
}

/** The state badge; at its right, with more than one tree, which one is drawn and how many (pressed: the tree list). */
function stateRow(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const look = sessionIcons[input.state]
  // The count is the drawn tree's place in the order the trees were created.
  const count = `${input.trees.findIndex(tree => tree.id === view.tree.id) + 1}/${input.trees.length}`
  return tableRow(
    ui,
    input.columns,
    <Text inverse bold color={look.color}>
      {` ${look.icon} ${input.words.sessionState[input.state]} `}
    </Text>,
    input.trees.length > 1 && (
      <Button key={`${input.keyPrefix}trees`} plain onPress={() => actions.openTrees()}>
        <Text>{count}</Text>
      </Button>
    ),
  )
}

/** The tree's progress bar and the percentage at its right, as one table row: the bar takes the row less the percentage's column and the gap. */
function barWithPercent(ui: Table, view: TreeView, width: number, frame: number | undefined) {
  const { Text } = ui
  return tableRow(
    ui,
    width,
    <Text wrap="truncate-end">{progressBar(ui, view.parts, roomLeft(width, 0, PERCENT_CELLS), frame)}</Text>,
    <Text bold>{alignRight(percent(view.progress, view.isDone), PERCENT_CELLS)}</Text>,
  )
}

/**
 * The overview, inside one border: the title with the tree's status at its right,
 * the description (left out narrow), the bar, and how many leaves are done of
 * how many, the time since the tree was created and the number of blocked leaves.
 */
function overview(ui: Table, view: TreeView, input: ThisSessionInput) {
  const { Box, Text } = ui
  const inner = input.columns - BORDER_CELLS
  const look = taskIcons[view.status]
  const label = input.words.status[view.status]
  const { tree } = view
  return (
    <Box flexDirection="column" width={input.columns} borderStyle="round" borderDimColor paddingX={1}>
      {tableRow(
        ui,
        inner,
        <Text bold wrap="truncate-end">
          {cutToCells(tree.title, roomLeft(inner, 0, cellWidth(label)))}
        </Text>,
        <Text color={look.color} dimColor={look.color === undefined} bold={look.bold === true}>
          {label}
        </Text>,
      )}
      {!input.isInline && tree.description !== '' && (
        <Text wrap="wrap" maxLines={2} dimColor>
          {tree.description}
        </Text>
      )}
      {barWithPercent(ui, view, inner, input.frame)}
      <Text wrap="truncate-end">
        <Text>{`${view.counts.done}/${view.leaves.length} ${input.words.tasksDone}`}</Text>
        <Text dimColor>{`${SEPARATOR}${input.words.elapsed(input.now - tree.createdAt)}`}</Text>
        {view.blocked.length > 0 && <Text color="warning">{`${SEPARATOR}${input.words.status.blocked} ${view.blocked.length}`}</Text>}
      </Text>
    </Box>
  )
}

/** When the task first became active (when it was created, if it never did); for a done task when it was done and the time between, else the time since; its number of revisions. */
function timesText(task: Task, status: Status, now: number, words: Dictionary): string {
  const started = task.history.find(revision => revision.status === 'active')
  const from = started?.at ?? task.history[0]?.at ?? now
  const parts = [`${started === undefined ? words.created : words.started} ${clock(from)}`]
  const doneAt = status === 'done' ? task.history.findLast((revision, index) => revision.status === 'done' && task.history[index - 1]?.status !== 'done')?.at : undefined
  if (doneAt !== undefined) parts.push(`${words.status.done} ${clock(doneAt)}`, words.elapsed(doneAt - from))
  else parts.push(words.elapsed(now - from))
  parts.push(words.updates(task.history.length))
  return parts.join(SEPARATOR)
}

/**
 * The task's revisions, oldest first: the time, the icon of the status after it,
 * what happened in one column, and the time since the revision before. Under it,
 * whole and wrapped from the cell after the icon, its title when it is not the
 * current one, and its note when it differs from the one before.
 */
function historyBlocks(ui: Table, task: Task, columns: number, words: Dictionary) {
  const { Box, Text } = ui
  const entries = task.history.map((revision, index) => {
    const previous = index > 0 ? task.history[index - 1] : undefined
    return {
      revision,
      previous,
      what: previous === undefined ? words.status[revision.status] : changeText(revision, previous, words),
      since: previous === undefined ? '' : words.elapsed(revision.at - previous.at),
    }
  })
  const whatWidth = Math.max(0, ...entries.map(({ what }) => cellWidth(what)))
  return entries.map(({ revision, previous, what, since }) => {
    const time = `${clock(revision.at)} `
    const look = taskIcons[revision.status]
    const lead = cellWidth(`${time}${look.icon} `)
    const room = columns - lead
    const title = revision.title === task.title ? [] : wrapToCells(revision.title, room)
    const note = revision.note === '' || revision.note === previous?.note ? [] : wrapToCells(revision.note, room)
    return (
      <Box flexDirection="column" width={columns}>
        <Text>
          <Text dimColor>{time}</Text>
          {icon(ui, look)}{' '}
          <Text color={look.color} dimColor={look.color === undefined}>
            {since === '' ? what : what + ' '.repeat(whatWidth - cellWidth(what))}
          </Text>
          {since !== '' && <Text dimColor>{`${SEPARATOR}${since}`}</Text>}
        </Text>
        {title.map(line => (
          <Text>
            {' '.repeat(lead)}
            <Text bold>{line}</Text>
          </Text>
        ))}
        {note.map(line => (
          <Text>
            {' '.repeat(lead)}
            {line}
          </Text>
        ))}
      </Box>
    )
  })
}

/** What task details are drawn with, wherever they are opened from. */
export type DetailsInput = Pick<ThisSessionInput, 'columns' | 'words' | 'now' | 'keyPrefix'>

/** Task details: nothing in them is cut; this is where a note too long for its row is read. `close` is the back control's press. */
export function taskDetails(ui: Table, tree: Tree, taskId: string, input: DetailsInput, close: () => void) {
  const { Box, Button, Text } = ui
  const { columns, words } = input
  const task = tree.tasks.find(item => item.id === taskId)
  const back = <Button key={`${input.keyPrefix}back`} label={words.back} onPress={() => close()} />
  if (task === undefined) return [back]
  const measure = measureAll(tree.tasks).get(task.id)
  const status = task.status === 'retired' ? 'retired' : (measure?.status ?? task.status)
  const right = statusText({ status, done: task.done }, words)
  const look = taskIcons[status]
  const lead = cellWidth(`${look.icon} `)
  const titleLines = wrapToCells(task.title, columns - lead, roomLeft(columns, lead, cellWidth(right)))
  const lines = (text: string, dim = false) =>
    wrapToCells(text, columns).map(line => (
      <Text dimColor={dim}>{line}</Text>
    ))
  const section = (title: string, text: string) =>
    text === '' ? null : (
      <Box flexDirection="column" width={columns}>
        {heading(ui, title, columns)}
        {lines(text)}
      </Box>
    )
  const noteHeading = status === 'done' ? words.result : status === 'blocked' ? words.blockedOn : words.nowNote
  return [
    back,
    // The heading, with a blank line above it: the title wrapped whole, the status at the right of its first row.
    <Box flexDirection="column" width={columns} marginTop={1}>
      {tableRow(
        ui,
        columns,
        <Text bold>
          {icon(ui, look)} {titleLines[0] ?? ''}
        </Text>,
        <Text color={look.color} dimColor={look.color === undefined}>
          {right}
        </Text>,
      )}
      {titleLines.slice(1).map(line => (
        <Text bold>
          {' '.repeat(lead)}
          {line}
        </Text>
      ))}
    </Box>,
    ...lines(tree.title, true),
    ...lines(timesText(task, status, input.now, words), true),
    section(noteHeading, task.note),
    section(words.description, task.description),
    section(words.details, task.details),
    heading(ui, words.history, columns),
    ...historyBlocks(ui, task, columns, words),
  ]
}

/** Which view the This session layout draws for a shown tree: the tree list and task details each draw their own back control. */
export function layoutOf(input: Pick<ThisSessionInput, 'trees' | 'isTreeListOpen' | 'details'>): 'trees' | 'details' | 'tree' {
  if (input.isTreeListOpen && input.trees.length > 1) return 'trees'
  return input.details === null ? 'tree' : 'details'
}

/** The This session layout of one session's record, without the tabs. */
export function thisSession(ui: Table, input: ThisSessionInput, actions: PaneActions): RenderChildren[] {
  const tree = input.shown
  if (tree === undefined) return []
  const shown = layoutOf(input)
  if (shown === 'trees')
    return treeList(ui, { trees: input.trees, lastPromptAt: input.lastPromptAt, now: input.now, columns: input.columns, words: input.words, keyPrefix: input.keyPrefix }, actions)
  if (shown === 'details' && input.details !== null) return taskDetails(ui, tree, input.details, input, () => actions.closeDetails())
  const view = treeView(tree, input.lastPromptAt)
  const top = [stateRow(ui, view, input, actions), overview(ui, view, input)]
  if (input.isInline) return [...top, ...narrowLeaves(ui, view, input, actions)]
  return [...top, tasksSection(ui, view, input, actions), recentSection(ui, input, tree, actions)]
}

export function tabs(ui: Table, tab: TimelineView['tab'], words: Dictionary, columns: number, actions: PaneActions) {
  const { Box, Button, Text } = ui
  // The tab shown in inverse colours, the others dimmed; the label stays each Button's name.
  const face = (label: string, isShown: boolean) =>
    isShown ? (
      <Text inverse bold color="suggestion">
        {label}
      </Text>
    ) : (
      <Text dimColor>{label}</Text>
    )
  return (
    <Box width={columns} marginTop={1} gap={2}>
      <Button key="tab-this" plain hotkey="1" label={words.thisSession} onPress={() => actions.showTab('this')}>
        {face(words.thisSession, tab === 'this')}
      </Button>
      <Button key="tab-reports" plain hotkey="2" label={words.reports} onPress={() => actions.showTab('reports')}>
        {face(words.reports, tab === 'reports')}
      </Button>
      <Button key="tab-all" plain hotkey="3" label={words.allSessions} onPress={() => actions.showTab('all')}>
        {face(words.allSessions, tab === 'all')}
      </Button>
    </Box>
  )
}
