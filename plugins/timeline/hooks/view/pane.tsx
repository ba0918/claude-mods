// The pane's This session view: docked, narrow, the plan and task details.
import type { RenderChildren } from 'claude-code'

import { measureAll } from '../model/tasks'
import type { Revision, Task, Tree } from '../model/tasks'
import type { Dictionary } from './look'
import { newIcon, percent, taskIcons } from './look'
import { doneText, trailOf, treeView } from './derive'
import type { TreeView } from './derive'
import { icon, progressBar } from './pieces'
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
  const done = doneText(task)
  return (
    <Box flexDirection="column" width={width}>
      <Box width={width} justifyContent="space-between">
        <Button key={`${keyPrefix}block:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
          {rule}
          <Text bold>{task.title}</Text>
        </Button>
        {done !== undefined && (
          <Text color={tone} bold>
            {done}
          </Text>
        )}
      </Box>
      {parent !== undefined && (
        <Text wrap="truncate-end">
          {rule}
          <Text dimColor>{parent.title}</Text>
        </Text>
      )}
      {task.note !== '' && (
        <Text wrap="truncate-end">
          {rule}
          {tone === 'warning' ? <Text color="warning">{task.note}</Text> : <Text dimColor>{task.note}</Text>}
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
  return [
    heading(ui, input.words.trail, input.columns, fresh > 0 ? `${input.words.isNew} ${fresh}` : undefined),
    ...entries.slice(0, TRAIL_SHOWN).map(({ task, revision, isNew }) => {
      const index = task.history.indexOf(revision)
      const change = changeText(revision, index > 0 ? task.history[index - 1] : undefined, input.words)
      return (
        <Box flexDirection="column" width={input.columns}>
          <Button key={`${input.keyPrefix}trail:${task.id}:${index}`} plain onPress={() => actions.openDetails(task.id)}>
            {isNew ? <Text color={newIcon.color}>{newIcon.icon} </Text> : <Text>{'  '}</Text>}
            <Text dimColor>{clock(revision.at)} </Text>
            {icon(ui, taskIcons[revision.status])} <Text bold={isNew}>{revision.title}</Text>
            {change !== '' && <Text dimColor>{'  '}{change}</Text>}
          </Button>
          {revision.note !== '' && (
            <Text dimColor wrap="truncate-end">
              {'         '}
              {revision.note}
            </Text>
          )}
        </Box>
      )
    }),
  ]
}

function planRows(ui: Table, tree: Tree, input: ThisSessionInput, actions: PaneActions) {
  const { Button, Text } = ui
  const measures = measureAll(tree.tasks)
  const live = tree.tasks.filter(task => task.status !== 'retired')
  const childrenOf = (id: string | null) => live.filter(task => task.parent === id)
  const hasHotLeafBelow = (id: string): boolean =>
    childrenOf(id).some(child => (childrenOf(child.id).length > 0 ? hasHotLeafBelow(child.id) : child.status === 'active' || child.status === 'blocked'))
  const rows: RenderChildren[] = []
  const visit = (parent: string | null, depth: number) => {
    for (const task of childrenOf(parent)) {
      const pad = '  '.repeat(depth)
      const children = childrenOf(task.id)
      if (children.length > 0) {
        const isOpen = input.groups[task.id] ?? hasHotLeafBelow(task.id)
        const measure = measures.get(task.id)
        const progress = measure?.progress ?? 0
        rows.push(
          <Button key={`${input.keyPrefix}group:${task.id}`} plain onPress={() => actions.toggleGroup(tree.id, task.id, !isOpen)}>
            <Text dimColor>
              {pad}
              {isOpen ? '▾ ' : '▸ '}
            </Text>
            <Text bold={isOpen}>{task.title}</Text>
            {!isOpen && <Text dimColor>{'  '}{children.length}</Text>}
            <Text>{'  '}</Text>
            {progressBar(ui, measure?.parts ?? { done: 0, active: 0, blocked: 0, rest: 1 }, 8)}
            <Text dimColor> {percent(progress, measure?.status === 'done')}</Text>
          </Button>,
        )
        if (isOpen) visit(task.id, depth + 1)
        continue
      }
      const done = doneText(task)
      rows.push(
        <Button key={`${input.keyPrefix}leaf:${task.id}`} plain onPress={() => actions.openDetails(task.id)}>
          <Text>{pad}</Text>
          {icon(ui, taskIcons[task.status])} <Text>{task.title}</Text>
          {done !== undefined && <Text dimColor>{'  '}{done}</Text>}
        </Button>,
      )
    }
  }
  visit(null, 0)
  return rows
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
