// The pane's This session view: docked, narrow, the plan and task details.
import type { RenderChildren } from 'claude-code'

import { measureAll } from '../model/tasks'
import type { Revision, Task, Tree } from '../model/tasks'
import type { SessionState } from '../model/stored'
import type { Dictionary } from './look'
import { activeLook, newIcon, percent, sessionIcons, taskIcons } from './look'
import { changesStatusOrDone, trailOf, treeView, valueText } from './derive'
import type { TreeView } from './derive'
import { GAP, alignRight, cellWidth, cutToCells, roomLeft } from './cells'
import { PERCENT_CELLS, SMALL_BAR_CELLS, heading, icon, progressBar, smallBar, tableRow } from './pieces'
import { treeList } from './trees'
import type { Table } from './pieces'

/** What a press in the pane asks for; the hook turns each into a view change. */
export type PaneActions = {
  showTree: (treeId: string) => void
  openTrees: () => void
  closeTrees: () => void
  openPlan: () => void
  toggleGroup: (treeId: string, taskId: string, isOpen: boolean) => void
  openDetails: (taskId: string) => void
  closeDetails: () => void
  showTab: (tab: 'this' | 'all') => void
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
  isPlanOpen: boolean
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

const TRAIL_SHOWN = 100

function clock(at: number): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** The Now section: each active leaf, then each blocked one, as a title row and the note under it. */
function nowSection(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const { Box, Button, Text } = ui
  const tasks = [...view.active, ...view.blocked]
  if (tasks.length === 0) return null
  const values = tasks.map(task => valueText(task, input.words.status) ?? '')
  // One right column for the section, as wide as its widest value.
  const right = Math.max(0, ...values.map(cellWidth))
  return [
    heading(ui, input.words.now, input.columns),
    ...tasks.map((task, index) => {
      const look = task.status === 'active' ? activeLook(input.frame) : taskIcons[task.status]
      const isBlocked = task.status === 'blocked'
      const indent = cellWidth(`${look.icon} `)
      const value = values[index] ?? ''
      return (
        <Box flexDirection="column" width={input.columns}>
          {tableRow(
            ui,
            input.columns,
            <Button key={`${input.keyPrefix}now:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
              {icon(ui, look)} <Text bold color={isBlocked ? 'warning' : undefined}>{cutToCells(task.title, roomLeft(input.columns, indent, right))}</Text>
            </Button>,
            value !== '' && (
              <Text color={look.color} bold>
                {alignRight(value, right)}
              </Text>
            ),
          )}
          {task.note !== '' && (
            <Text wrap="truncate-end" color={isBlocked ? 'warning' : undefined} dimColor={!isBlocked}>
              {' '.repeat(indent)}
              {cutToCells(task.note, input.columns - indent)}
            </Text>
          )}
        </Box>
      )
    }),
  ]
}

function changeText(revision: Revision, previous: Revision | undefined, words: Dictionary): string {
  if (previous === undefined || previous.status !== revision.status)
    return revision.status === 'active' ? words.started : words.status[revision.status]
  return `${previous.done[0]}/${previous.done[1]} → ${revision.done[0]}/${revision.done[1]}`
}

/** One revision as a table row, laid out alike in the trail and in task details. */
type RevisionRowInput = {
  columns: number
  revision: Revision
  /** What happened, drawn at the right in `changeWidth` cells; empty, nothing is drawn there. */
  change: string
  changeWidth: number
  isDim: boolean
  isBold: boolean
  /** The one cell in front of the row and its note; absent, the row starts at the time. */
  mark?: () => RenderChildren
  /** What a press asks for; absent, the row is not pressable. */
  press?: { key: string; onPress: () => void }
}

/** The time, the icon of the status after the change, the title, and the change at the right; the note on the line under it, from the cell the title starts at. */
function revisionRow(ui: Table, row: RevisionRowInput) {
  const { Box, Button, Text } = ui
  const { revision, isDim } = row
  const time = `${clock(revision.at)} `
  const look = taskIcons[revision.status]
  const lead = row.mark === undefined ? 0 : 1
  const indent = lead + cellWidth(`${time}${look.icon} `)
  const parts = [
    row.mark?.(),
    <Text dimColor>{time}</Text>,
    isDim ? <Text dimColor>{look.icon}</Text> : icon(ui, look),
    ' ',
    <Text bold={row.isBold && !isDim} dimColor={isDim}>
      {cutToCells(revision.title, roomLeft(row.columns, indent, row.changeWidth))}
    </Text>,
  ]
  return (
    <Box flexDirection="column" width={row.columns}>
      {tableRow(
        ui,
        row.columns,
        row.press === undefined ? (
          <Text wrap="truncate-end">{parts}</Text>
        ) : (
          <Button key={row.press.key} plain onPress={row.press.onPress}>
            {parts}
          </Button>
        ),
        row.change !== '' && (
          <Text color={isDim ? undefined : look.color} dimColor={isDim || look.color === undefined}>
            {alignRight(row.change, row.changeWidth)}
          </Text>
        ),
      )}
      {revision.note !== '' && (
        <Text wrap="truncate-end">
          {row.mark?.()}
          <Text dimColor>
            {' '.repeat(indent - lead)}
            {cutToCells(revision.note, row.columns - indent)}
          </Text>
        </Text>
      )}
    </Box>
  )
}

function trailSection(ui: Table, input: ThisSessionInput, tree: Tree, actions: PaneActions) {
  const { Text } = ui
  const entries = trailOf(tree, input.lastPromptAt)
  if (entries.length === 0) return null
  const fresh = entries.filter(entry => entry.isNew).length
  const shown = entries.slice(0, TRAIL_SHOWN)
  const changeOf = (entry: (typeof shown)[number]) => (entry.kind === 'change' ? changeText(entry.revision, entry.previous, input.words) : '')
  // One right column for every entry, as wide as the widest change, so every change ends at one cell.
  const changeWidth = Math.max(0, ...shown.map(entry => cellWidth(changeOf(entry))))
  const markOf = (isNew: boolean) => (isNew ? <Text color={newIcon.color}>▌</Text> : <Text> </Text>)
  return [
    heading(ui, input.words.trail, input.columns, fresh > 0 ? { text: `${input.words.isNew} ${fresh}`, color: newIcon.color } : undefined),
    ...shown.map(entry => {
      if (entry.kind === 'added')
        return (
          <Text wrap="truncate-end">
            {markOf(entry.isNew)}
            <Text dimColor>{cutToCells(`${clock(entry.at)}  + ${input.words.tasksAdded(entry.count)}`, input.columns - 1)}</Text>
          </Text>
        )
      const { task, revision, isNew, isLatest, index } = entry
      return revisionRow(ui, {
        columns: input.columns,
        revision,
        change: changeOf(entry),
        changeWidth,
        isDim: !isLatest,
        isBold: isNew,
        mark: () => markOf(isNew),
        press: { key: `${input.keyPrefix}trail:${task.id}:${index}`, onPress: () => actions.openDetails(task.id) },
      })
    }),
  ]
}

/** `guide`: the guide lines in front of the row, one column per level below the top. */
type PlanRow = { task: Task; guide: string } & ({ kind: 'group'; isOpen: boolean; children: number } | { kind: 'leaf'; value: string | undefined })

function planRows(ui: Table, tree: Tree, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const measures = measureAll(tree.tasks)
  const live = tree.tasks.filter(task => task.status !== 'retired')
  const childrenOf = (id: string | null) => live.filter(task => task.parent === id)
  const hasHotLeafBelow = (id: string): boolean =>
    childrenOf(id).some(child => (childrenOf(child.id).length > 0 ? hasHotLeafBelow(child.id) : child.status === 'active' || child.status === 'blocked'))
  const shown: PlanRow[] = []
  // A child's guide is `│` with more siblings after it, `└` for the last; below it, its column goes on as `│` or blank.
  const visit = (parent: string | null, above: string) => {
    const children = childrenOf(parent)
    children.forEach((task, index) => {
      const isLast = index === children.length - 1
      const guide = parent === null ? '' : `${above}${isLast ? '└' : '│'} `
      const below = parent === null ? '' : `${above}${isLast ? ' ' : '│'} `
      const count = childrenOf(task.id).length
      if (count > 0) {
        const isOpen = input.groups[task.id] ?? hasHotLeafBelow(task.id)
        shown.push({ kind: 'group', task, guide, isOpen, children: count })
        if (isOpen) visit(task.id, below)
      } else shown.push({ kind: 'leaf', task, guide, value: valueText(task, input.words.status) })
    })
  }
  visit(null, '')
  // One right column for every row: group bars start at one cell, leaves' done ends at the edge.
  const right = Math.max(0, ...shown.map(row => (row.kind === 'group' ? SMALL_BAR_CELLS : cellWidth(row.value ?? ''))))
  return shown.map((row): RenderChildren => {
    const pad = row.guide
    const guide = <Text dimColor>{pad}</Text>
    const { task } = row
    if (row.kind === 'group') {
      const measure = measures.get(task.id)
      const turn = row.isOpen ? '▾ ' : '▸ '
      const count = row.isOpen ? '' : `  ${row.children}`
      const title = cutToCells(task.title, roomLeft(input.columns, cellWidth(pad + turn + count), right))
      return tableRow(
        ui,
        input.columns,
        <Button key={`${input.keyPrefix}group:${task.id}`} plain onPress={() => actions.toggleGroup(tree.id, task.id, !row.isOpen)}>
          {guide}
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
    const look = task.status === 'active' ? activeLook(input.frame) : taskIcons[task.status]
    const title = cutToCells(task.title, roomLeft(input.columns, cellWidth(`${pad}${look.icon} `), right))
    return tableRow(
      ui,
      input.columns,
      <Button key={`${input.keyPrefix}leaf:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
        {guide}
        {icon(ui, look)} <Text>{title}</Text>
      </Button>,
      row.value !== undefined && <Text dimColor>{alignRight(row.value, right)}</Text>,
    )
  })
}

function planSection(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const tops = view.tree.tasks.filter(task => task.status !== 'retired' && task.parent === null)
  if (tops.length === 0) return null
  return [
    heading(ui, input.words.plan, input.columns, { text: input.words.tasks(view.leaves.length) }),
    ...(input.isPlanOpen
      ? planRows(ui, view.tree, input, actions)
      : [
          <Button key={`${input.keyPrefix}plan`} plain onPress={() => actions.openPlan()}>
            <Text dimColor>▸ </Text>
            <Text>{input.words.branches(tops.length)}</Text>
          </Button>,
        ]),
  ]
}

function countsRow(ui: Table, view: TreeView, words: Dictionary) {
  const { Text } = ui
  const part = (status: 'done' | 'active' | 'pending' | 'blocked' | 'paused') => (
    <Text>
      {icon(ui, taskIcons[status])} <Text dimColor={status === 'pending'}>{words.status[status]} {view.counts[status]}</Text>
      <Text>{'   '}</Text>
    </Text>
  )
  return (
    <Text wrap="truncate-end">
      {part('done')}
      {part('active')}
      {part('pending')}
      {part('blocked')}
      {view.counts.paused > 0 && part('paused')}
    </Text>
  )
}

/** The state badge; at its right, with more than one tree, which one is drawn and how many (pressed: the tree list), then the time since the tree was created; the title. */
function header(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const { Box, Button, Text } = ui
  const look = sessionIcons[input.state]
  const elapsed = <Text dimColor>{input.words.elapsed(input.now - view.tree.createdAt)}</Text>
  // The count is the drawn tree's place in the order the trees were created.
  const count = `${input.trees.findIndex(tree => tree.id === view.tree.id) + 1}/${input.trees.length}`
  return [
    tableRow(
      ui,
      input.columns,
      <Text inverse bold color={look.color}>
        {` ${look.icon} ${input.words.sessionState[input.state]} `}
      </Text>,
      input.trees.length > 1 ? (
        <Box gap={GAP}>
          <Button key={`${input.keyPrefix}trees`} plain onPress={() => actions.openTrees()}>
            <Text>{count}</Text>
          </Button>
          {elapsed}
        </Box>
      ) : (
        elapsed
      ),
    ),
    <Text bold wrap="truncate-end">
      {cutToCells(view.tree.title, input.columns)}
    </Text>,
  ]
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
 * The task's revisions, newest first, as the trail lays them out, none dimmed or marked new: the
 * first shows the status it was created in, one that changed neither status nor `done` nothing.
 */
function historyRows(ui: Table, task: Task, columns: number, words: Dictionary) {
  const changes = task.history.map((revision, index) => {
    const previous = index > 0 ? task.history[index - 1] : undefined
    const change =
      previous === undefined ? words.status[revision.status] : changesStatusOrDone(previous, revision) ? changeText(revision, previous, words) : ''
    return { revision, change }
  })
  // One right column for the section, as wide as the widest change.
  const changeWidth = Math.max(0, ...changes.map(({ change }) => cellWidth(change)))
  return changes.reverse().map(({ revision, change }) => revisionRow(ui, { columns, revision, change, changeWidth, isDim: false, isBold: false }))
}

function detailsView(ui: Table, tree: Tree, taskId: string, input: ThisSessionInput, actions: PaneActions) {
  const { Box, Button, Text } = ui
  const task = tree.tasks.find(item => item.id === taskId)
  const back = (
    <Button key={`${input.keyPrefix}back`} label={input.words.back} onPress={() => actions.closeDetails()} />
  )
  if (task === undefined) return [back]
  const measure = measureAll(tree.tasks).get(task.id)
  const status = task.status === 'retired' ? 'retired' : (measure?.status ?? task.status)
  // The status label always; the done figures too when the value rule shows them in place of a label.
  const label = input.words.status[status]
  const value = valueText({ status, done: task.done }, input.words.status)
  const right = value === undefined || value === label ? label : `${label}  ${value}`
  const look = taskIcons[status]
  const title = cutToCells(task.title, roomLeft(input.columns, cellWidth(`${look.icon} `), cellWidth(right)))
  const section = (title: string, text: string) =>
    text === '' ? null : (
      <Box flexDirection="column" width={input.columns}>
        {heading(ui, title, input.columns)}
        <Text wrap="wrap">{text}</Text>
      </Box>
    )
  return [
    back,
    // A table row, with a blank line above it.
    <Box width={input.columns} justifyContent="space-between" marginTop={1}>
      <Text bold wrap="truncate-end">
        {icon(ui, look)} {title}
      </Text>
      <Text>{right}</Text>
    </Box>,
    section(input.words.description, task.description),
    section(input.words.note, task.note),
    section(input.words.details, task.details),
    heading(ui, input.words.history, input.columns),
    ...historyRows(ui, task, input.columns, input.words),
  ]
}

/** Which view the This session layout draws for a shown tree: the tree list and task details each draw their own back control. */
export function layoutOf(input: Pick<ThisSessionInput, 'trees' | 'isTreeListOpen' | 'details'>): 'trees' | 'details' | 'tree' {
  if (input.isTreeListOpen && input.trees.length > 1) return 'trees'
  return input.details === null ? 'tree' : 'details'
}

/** The This session layout of one session's record, without the tabs. */
export function thisSession(ui: Table, input: ThisSessionInput, actions: PaneActions): RenderChildren[] {
  const { Text } = ui
  const tree = input.shown
  if (tree === undefined) return []
  const shown = layoutOf(input)
  if (shown === 'trees')
    return treeList(ui, { trees: input.trees, lastPromptAt: input.lastPromptAt, now: input.now, columns: input.columns, words: input.words, keyPrefix: input.keyPrefix }, actions)
  if (shown === 'details' && input.details !== null) return detailsView(ui, tree, input.details, input, actions)
  const view = treeView(tree, input.lastPromptAt)
  const top = [
    ...header(ui, view, input, actions),
    ...(input.isInline || tree.description === ''
      ? []
      : [
          <Text wrap="wrap" maxLines={2} dimColor>
            {tree.description}
          </Text>,
        ]),
    barWithPercent(ui, view, input.columns, input.frame),
    countsRow(ui, view, input.words),
    nowSection(ui, view, input, actions),
  ]
  if (input.isInline) return top
  return [...top, trailSection(ui, input, tree, actions), planSection(ui, view, input, actions)]
}

export function tabs(ui: Table, tab: 'this' | 'all', words: Dictionary, columns: number, actions: PaneActions) {
  const { Box, Button, Text } = ui
  // The tab shown in inverse colours, the other dimmed; the label stays each Button's name.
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
      <Button key="tab-all" plain hotkey="2" label={words.allSessions} onPress={() => actions.showTab('all')}>
        {face(words.allSessions, tab === 'all')}
      </Button>
    </Box>
  )
}
