// The pane's This session view: docked, narrow, the plan and task details.
import type { RenderChildren } from 'claude-code'

import { measureAll } from '../model/tasks'
import type { Revision, Task, Tree } from '../model/tasks'
import type { Dictionary } from './look'
import { newIcon, percent, taskIcons } from './look'
import { doneText, trailOf, treeView, valueText } from './derive'
import type { TreeView } from './derive'
import { alignRight, cellWidth, cutToCells, roomLeft } from './cells'
import { SMALL_BAR_CELLS, icon, progressBar, smallBar, tableRow } from './pieces'
import type { Table } from './pieces'

/** What a press in the pane asks for; the hook turns each into a view change. */
export type PaneActions = {
  showTree: (treeId: string) => void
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
  lastPromptAt: number | null
  isPlanOpen: boolean
  groups: Readonly<Record<string, boolean>>
  details: string | null
  now: number
  columns: number
  isInline: boolean
  words: Dictionary
  /** Read-only views of another session draw no tabs here: the list draws its own back control. */
  keyPrefix: string
}

/** How many active or blocked blocks are drawn before the rest is counted. */
const BLOCKS_SHOWN = 3
const TRAIL_SHOWN = 100

function clock(at: number): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function heading(ui: Table, text: string, width: number, right?: string) {
  const { Box, Text } = ui
  return (
    <Box width={width} justifyContent="space-between" marginTop={1}>
      <Text color="inactive">{text}</Text>
      {right !== undefined && <Text dimColor>{right}</Text>}
    </Box>
  )
}

type FocusBlock = { tone: 'suggestion' | 'warning'; width: number; keyPrefix: string; actions: PaneActions }

function focusBlock(ui: Table, task: Task, parent: Task | undefined, { tone, width, keyPrefix, actions }: FocusBlock) {
  const { Box, Button, Text } = ui
  const rule = <Text color={tone}>▌ </Text>
  const ruled = cellWidth('▌ ')
  const done = doneText(task)
  const room = roomLeft(width, ruled, done === undefined ? 0 : cellWidth(done))
  const line = (text: string) => cutToCells(text, width - ruled)
  return (
    <Box flexDirection="column" width={width}>
      {tableRow(
        ui,
        width,
        <Button key={`${keyPrefix}block:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
          {rule}
          <Text bold>{cutToCells(task.title, room)}</Text>
        </Button>,
        done !== undefined && (
          <Text color={tone} bold>
            {done}
          </Text>
        ),
      )}
      {parent !== undefined && (
        <Text wrap="truncate-end">
          {rule}
          <Text dimColor>{line(parent.title)}</Text>
        </Text>
      )}
      {task.note !== '' && (
        <Text wrap="truncate-end">
          {rule}
          {tone === 'warning' ? <Text color="warning">{line(task.note)}</Text> : <Text dimColor>{line(task.note)}</Text>}
        </Text>
      )}
    </Box>
  )
}

function focusSection(ui: Table, title: string, tasks: readonly Task[], tree: Tree, block: FocusBlock, words: Dictionary) {
  const { Text } = ui
  if (tasks.length === 0) return null
  const byId = new Map(tree.tasks.map(task => [task.id, task]))
  return [
    heading(ui, title, block.width),
    ...tasks.slice(0, BLOCKS_SHOWN).map(task => focusBlock(ui, task, task.parent === null ? undefined : byId.get(task.parent), block)),
    tasks.length > BLOCKS_SHOWN ? <Text dimColor>{words.more(tasks.length - BLOCKS_SHOWN)}</Text> : null,
  ]
}

function changeText(revision: Revision, previous: Revision | undefined, words: Dictionary): string {
  if (previous === undefined || previous.status !== revision.status) return words.status[revision.status]
  if (previous.done[0] !== revision.done[0] || previous.done[1] !== revision.done[1])
    return `${previous.done[0]}/${previous.done[1]} → ${revision.done[0]}/${revision.done[1]}`
  return ''
}

function trailSection(ui: Table, input: ThisSessionInput, tree: Tree, actions: PaneActions) {
  const { Box, Button, Text } = ui
  const entries = trailOf(tree, input.lastPromptAt)
  if (entries.length === 0) return null
  const fresh = entries.filter(entry => entry.isNew).length
  const shown = entries.slice(0, TRAIL_SHOWN).map(entry => {
    const index = entry.task.history.indexOf(entry.revision)
    return { ...entry, index, change: changeText(entry.revision, index > 0 ? entry.task.history[index - 1] : undefined, input.words) }
  })
  // One right column for every entry, as wide as the widest change, so every change ends at one cell.
  const changeWidth = Math.max(0, ...shown.map(entry => cellWidth(entry.change)))
  return [
    heading(ui, input.words.trail, input.columns, fresh > 0 ? `${input.words.isNew} ${fresh}` : undefined),
    ...shown.map(({ task, revision, isNew, index, change }) => {
      const mark = isNew ? `${newIcon.icon} ` : '  '
      const time = `${clock(revision.at)} `
      const status = `${taskIcons[revision.status].icon} `
      const indent = cellWidth(mark + time + status)
      return (
        <Box flexDirection="column" width={input.columns}>
          {tableRow(
            ui,
            input.columns,
            <Button key={`${input.keyPrefix}trail:${task.id}:${index}`} plain onPress={() => actions.openDetails(task.id)}>
              {isNew ? <Text color={newIcon.color}>{mark}</Text> : <Text>{mark}</Text>}
              <Text dimColor>{time}</Text>
              {icon(ui, taskIcons[revision.status])} <Text bold={isNew}>{cutToCells(revision.title, roomLeft(input.columns, indent, changeWidth))}</Text>
            </Button>,
            change !== '' && <Text dimColor>{alignRight(change, changeWidth)}</Text>,
          )}
          {revision.note !== '' && (
            <Text dimColor wrap="truncate-end">
              {' '.repeat(indent)}
              {cutToCells(revision.note, input.columns - indent)}
            </Text>
          )}
        </Box>
      )
    }),
  ]
}

type PlanRow = { task: Task; depth: number } & ({ kind: 'group'; isOpen: boolean; children: number } | { kind: 'leaf'; value: string | undefined })

function planRows(ui: Table, tree: Tree, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const measures = measureAll(tree.tasks)
  const live = tree.tasks.filter(task => task.status !== 'retired')
  const childrenOf = (id: string | null) => live.filter(task => task.parent === id)
  const hasHotLeafBelow = (id: string): boolean =>
    childrenOf(id).some(child => (childrenOf(child.id).length > 0 ? hasHotLeafBelow(child.id) : child.status === 'active' || child.status === 'blocked'))
  const shown: PlanRow[] = []
  const visit = (parent: string | null, depth: number) => {
    for (const task of childrenOf(parent)) {
      const children = childrenOf(task.id).length
      if (children > 0) {
        const isOpen = input.groups[task.id] ?? hasHotLeafBelow(task.id)
        shown.push({ kind: 'group', task, depth, isOpen, children })
        if (isOpen) visit(task.id, depth + 1)
      } else shown.push({ kind: 'leaf', task, depth, value: valueText(task, input.words.status) })
    }
  }
  visit(null, 0)
  // One right column for every row: group bars start at one cell, leaves' done ends at the edge.
  const right = Math.max(0, ...shown.map(row => (row.kind === 'group' ? SMALL_BAR_CELLS : cellWidth(row.value ?? ''))))
  return shown.map((row): RenderChildren => {
    const pad = '  '.repeat(row.depth)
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
          <Text dimColor>
            {pad}
            {turn}
          </Text>
          <Text bold={row.isOpen}>{title}</Text>
          {count !== '' && <Text dimColor>{count}</Text>}
        </Button>,
        <Text>
          {' '.repeat(right - SMALL_BAR_CELLS)}
          {smallBar(ui, measure?.parts ?? { done: 0, active: 0, blocked: 0, rest: 1 }, percent(measure?.progress ?? 0, measure?.status === 'done'))}
        </Text>,
      )
    }
    const title = cutToCells(task.title, roomLeft(input.columns, cellWidth(`${pad}${taskIcons[task.status].icon} `), right))
    return tableRow(
      ui,
      input.columns,
      <Button key={`${input.keyPrefix}leaf:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
        <Text>{pad}</Text>
        {icon(ui, taskIcons[task.status])} <Text>{title}</Text>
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
    heading(ui, input.words.plan, input.columns, input.words.tasks(view.leaves.length)),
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

function header(ui: Table, view: TreeView, input: ThisSessionInput, actions: PaneActions) {
  const { Box, Button, Text } = ui
  return [
    input.trees.length > 1 ? (
      <Box width={input.columns} flexWrap="wrap" gap={1}>
        {input.trees.map(tree => (
          <Button key={`${input.keyPrefix}tree:${tree.id}`} plain onPress={() => actions.showTree(tree.id)}>
            <Text bold={tree.id === view.tree.id} dimColor={tree.id !== view.tree.id}>
              {tree.title}
            </Text>
          </Button>
        ))}
      </Box>
    ) : null,
    <Box width={input.columns} justifyContent="space-between">
      <Text bold wrap="truncate-end">
        {view.tree.title}
      </Text>
      <Text>
        <Text dimColor>{input.words.elapsed(input.now - view.tree.createdAt)}{'  '}</Text>
        <Text bold>{percent(view.progress, view.isDone)}</Text>
      </Text>
    </Box>,
  ]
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
  const section = (title: string, text: string) =>
    text === '' ? null : (
      <Box flexDirection="column" width={input.columns}>
        {heading(ui, title, input.columns)}
        <Text wrap="wrap">{text}</Text>
      </Box>
    )
  return [
    back,
    <Box width={input.columns} justifyContent="space-between" marginTop={1}>
      <Text bold wrap="truncate-end">
        {icon(ui, taskIcons[status])} {task.title}
      </Text>
      <Text>{doneText(task) ?? input.words.status[status]}</Text>
    </Box>,
    section(input.words.description, task.description),
    section(input.words.note, task.note),
    section(input.words.details, task.details),
    heading(ui, input.words.history, input.columns),
    ...[...task.history].reverse().map(revision => (
      <Text wrap="wrap">
        <Text dimColor>{clock(revision.at)} </Text>
        {icon(ui, taskIcons[revision.status])} <Text>{input.words.status[revision.status]}</Text>
        {doneText(revision) !== undefined && <Text dimColor> {doneText(revision)}</Text>}
        {revision.note !== '' && <Text dimColor>{'  '}{revision.note}</Text>}
      </Text>
    )),
  ]
}

/** The This session layout of one session's record, without the tabs. */
export function thisSession(ui: Table, input: ThisSessionInput, actions: PaneActions): RenderChildren[] {
  const { Text } = ui
  const tree = input.shown
  if (tree === undefined) return []
  if (input.details !== null) return detailsView(ui, tree, input.details, input, actions)
  const view = treeView(tree, input.lastPromptAt)
  const block = { width: input.columns, keyPrefix: input.keyPrefix, actions }
  const top = [
    ...header(ui, view, input, actions),
    ...(input.isInline || tree.description === ''
      ? []
      : [
          <Text wrap="wrap" maxLines={2}>
            {tree.description}
          </Text>,
        ]),
    progressBar(ui, view.parts, input.columns),
    countsRow(ui, view, input.words),
    focusSection(ui, input.words.status.active, view.active, tree, { tone: 'suggestion', ...block }, input.words),
    focusSection(ui, input.words.status.blocked, view.blocked, tree, { tone: 'warning', ...block }, input.words),
  ]
  if (input.isInline) return top
  return [...top, trailSection(ui, input, tree, actions), planSection(ui, view, input, actions)]
}

export function tabs(ui: Table, tab: 'this' | 'all', words: Dictionary, columns: number, actions: PaneActions) {
  const { Box, Button } = ui
  return (
    <Box width={columns} marginTop={1} gap={2}>
      <Button key="tab-this" plain hotkey="1" label={words.thisSession} dimColor={tab !== 'this'} onPress={() => actions.showTab('this')} />
      <Button key="tab-all" plain hotkey="2" label={words.allSessions} dimColor={tab !== 'all'} onPress={() => actions.showTab('all')} />
    </Box>
  )
}
