// The whole pane: the tab shown, and its tabs.
import type { RenderChildren } from 'claude-code'

import { sessionList } from '../model/sessions'
import type { SessionState, StoredFile } from '../model/stored'
import type { Tree } from '../model/tasks'
import { storageLine } from './bar'
import { hasActiveLeaf, shownTree } from './derive'
import { sessionListView } from './list'
import type { Dictionary } from './look'
import { layoutOf, tabs, thisSession } from './pane'
import type { PaneActions } from './pane'
import type { Table } from './pieces'
import { reportsTab } from './reports'
import type { ReportActions } from './reports'
import type { TimelineRecord, TimelineView } from '../../types'

export type PanelActions = PaneActions & ReportActions & {
  openSession: (sessionId: string) => void
  closeSession: () => void
}

export type PanelInput = {
  /** This session's record, or null when its storage is unavailable. */
  record: TimelineRecord | null
  ownFile: StoredFile | null
  others: readonly StoredFile[]
  now: number
  view: TimelineView
  columns: number
  isInline: boolean
  words: Dictionary
  /** Whether the setting `reports` is on. */
  isReportsOn: boolean
  /** The motion's frame while this session's turn runs; never applied to another session's view. */
  frame?: number
}

function layout(
  ui: Table,
  input: PanelInput,
  actions: PaneActions,
  source: { trees: readonly Tree[]; selected: string | null; lastPromptAt: number | null; state: SessionState },
  keyPrefix: string,
  frame?: number,
): RenderChildren[] {
  const { Text } = ui
  const shown = shownTree(source, input.view.viewedTree)
  if (shown === undefined) return [<Text dimColor>{input.words.noTree}</Text>]
  return thisSession(
    ui,
    {
      trees: source.trees,
      shown,
      state: source.state,
      lastPromptAt: source.lastPromptAt,
      isTreeListOpen: input.view.isTreeListOpen,
      groups: input.view.groups[shown.id] ?? {},
      details: input.view.details,
      now: input.now,
      columns: input.columns,
      isInline: input.isInline,
      words: input.words,
      keyPrefix,
      frame,
    },
    actions,
  )
}

function allSessions(ui: Table, input: PanelInput, actions: PanelActions): RenderChildren[] {
  const { Button } = ui
  const blocks = sessionList(input.ownFile, input.others, input.now)
  const viewed = input.view.viewedSession === null ? undefined : blocks.find(block => block.sessionId === input.view.viewedSession)
  if (viewed === undefined) return sessionListView(ui, { blocks, now: input.now, columns: input.columns, isInline: input.isInline, words: input.words }, actions.openSession)
  // One back control at a time, one step back: the tree list and task details draw their own.
  const hasOwnBack =
    shownTree(viewed.file, input.view.viewedTree) !== undefined &&
    layoutOf({ trees: viewed.file.trees, isTreeListOpen: input.view.isTreeListOpen, details: input.view.details }) !== 'tree'
  return [
    hasOwnBack ? null : <Button key="session-back" label={input.words.back} onPress={() => actions.closeSession()} />,
    ...layout(ui, input, actions, viewed.file, 's:'),
  ]
}

/** Whether the pane draws something that moves: this session's tree with an active leaf, in the tree's own view. */
export function paneMoves(record: TimelineRecord, view: TimelineView): boolean {
  if (view.tab !== 'this' || view.details !== null || view.isTreeListOpen) return false
  const shown = shownTree(record, view.viewedTree)
  return shown !== undefined && hasActiveLeaf(shown)
}

export function paneTree(ui: Table, input: PanelInput, actions: PanelActions) {
  const { Box } = ui
  const body =
    input.view.tab === 'all'
      ? allSessions(ui, input, actions)
      : input.record === null
        ? [storageLine(ui, input.words, input.columns)]
        : input.view.tab === 'reports'
          ? reportsTab(
              ui,
              { record: input.record, now: input.now, view: input.view, columns: input.columns, isInline: input.isInline, words: input.words, isOn: input.isReportsOn },
              actions,
            )
          : layout(ui, input, actions, input.record, '', input.frame)
  return (
    <Box flexDirection="column" paddingX={1}>
      {body}
      {tabs(ui, input.view.tab, input.words, input.columns, actions)}
    </Box>
  )
}
