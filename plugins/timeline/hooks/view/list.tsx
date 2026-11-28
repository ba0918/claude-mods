// The All sessions tab: one block per live session, or one row each when narrow.
import type { RenderChildren } from 'claude-code'

import type { SessionBlock } from '../model/sessions'
import type { Dictionary } from './look'
import { percent, sessionIcons, taskIcons } from './look'
import { alignRight, cellWidth, cutToCells, roomLeft } from './cells'
import { PERCENT_CELLS, SMALL_BAR_CELLS, icon, smallBar, tableRow } from './pieces'
import type { Table } from './pieces'

export type ListInput = {
  blocks: readonly SessionBlock[]
  now: number
  columns: number
  isInline: boolean
  words: Dictionary
}

export function sessionListView(ui: Table, input: ListInput, open: (sessionId: string) => void): RenderChildren[] {
  const { Box, Button, Text } = ui
  const { words, columns } = input
  const head = (
    <Box width={columns} justifyContent="space-between">
      <Text bold>{words.allSessions}</Text>
      <Text dimColor>{input.blocks.length}</Text>
    </Box>
  )
  if (input.blocks.length === 0) return [head, <Text dimColor>{words.noSessions}</Text>]
  const progressOf = (block: SessionBlock) => (block.tree === null ? '' : percent(block.tree.progress, block.tree.isDone))
  const leafOf = (block: SessionBlock) => block.activeTitle ?? (block.tree === null ? '' : words.status[block.tree.status])
  if (input.isInline) {
    return [
      head,
      ...input.blocks.map(block => {
        const mark = `${sessionIcons[block.state].icon} `
        const room = roomLeft(columns, cellWidth(mark), PERCENT_CELLS)
        const project = cutToCells(block.project, room)
        const leafRoom = room - cellWidth(project) - 2
        const leaf = leafRoom > 0 && leafOf(block) !== '' ? cutToCells(leafOf(block), leafRoom) : ''
        return tableRow(
          ui,
          columns,
          <Button key={`session:${block.sessionId}`} plain onPress={() => open(block.sessionId)}>
            {icon(ui, sessionIcons[block.state])} <Text bold>{project}</Text>
            {leaf !== '' && <Text dimColor>{'  '}{leaf}</Text>}
          </Button>,
          block.tree !== null && <Text>{alignRight(progressOf(block), PERCENT_CELLS)}</Text>,
        )
      }),
    ]
  }
  const indent = '  '
  return [
    head,
    ...input.blocks.map(block => {
      const ago = words.ago(input.now - block.lastChangeAt)
      const tag = block.isThisSession ? `  ${words.thisSessionTag}` : ''
      const mark = `${sessionIcons[block.state].icon} `
      const blocked = `${taskIcons.blocked.icon} ${words.status.blocked} ${block.blocked}`
      return (
        <Box flexDirection="column" width={columns} marginTop={1}>
          {tableRow(
            ui,
            columns,
            <Button key={`session:${block.sessionId}`} plain onPress={() => open(block.sessionId)}>
              {icon(ui, sessionIcons[block.state])} <Text bold>{cutToCells(block.project, roomLeft(columns, cellWidth(mark + tag), cellWidth(ago)))}</Text>
              {tag !== '' && <Text dimColor>{tag}</Text>}
            </Button>,
            <Text dimColor>{ago}</Text>,
          )}
          {block.tree !== null &&
            tableRow(
              ui,
              columns,
              <Text wrap="truncate-end">
                {indent}
                {cutToCells(block.tree.title, roomLeft(columns, cellWidth(indent), SMALL_BAR_CELLS))}
              </Text>,
              smallBar(ui, block.tree.parts, progressOf(block)),
            )}
          {tableRow(
            ui,
            columns,
            <Text wrap="truncate-end" dimColor>
              {indent}
              {cutToCells(leafOf(block), roomLeft(columns, cellWidth(indent), block.blocked > 0 ? cellWidth(blocked) : 0))}
            </Text>,
            block.blocked > 0 && (
              <Text color="warning" bold>
                {blocked}
              </Text>
            ),
          )}
        </Box>
      )
    }),
  ]
}
