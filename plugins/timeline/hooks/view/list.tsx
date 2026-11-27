// The All sessions tab: one block per live session, or one row each when narrow.
import type { RenderChildren } from 'claude-code'

import type { SessionBlock } from '../model/sessions'
import type { Dictionary } from './look'
import { percent, sessionIcons, taskIcons } from './look'
import { icon, progressBar } from './pieces'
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
  if (input.isInline) {
    return [
      head,
      ...input.blocks.map(block => (
        <Button key={`session:${block.sessionId}`} plain onPress={() => open(block.sessionId)}>
          {icon(ui, sessionIcons[block.state])} <Text bold>{block.project}</Text>
          <Text dimColor>{'  '}{block.activeTitle ?? (block.tree === null ? '' : words.status[block.tree.status])}</Text>
          <Text>{'  '}{block.tree === null ? '' : percent(block.tree.progress, block.tree.isDone)}</Text>
        </Button>
      )),
    ]
  }
  return [
    head,
    ...input.blocks.map(block => (
      <Box flexDirection="column" width={columns} marginTop={1}>
        <Button key={`session:${block.sessionId}`} plain onPress={() => open(block.sessionId)}>
          {icon(ui, sessionIcons[block.state])} <Text bold>{block.project}</Text>
          {block.isThisSession && <Text dimColor>{'  '}{words.thisSessionTag}</Text>}
          <Text dimColor>{'  '}{words.ago(input.now - block.lastChangeAt)}</Text>
        </Button>
        {block.tree !== null && (
          <Box width={columns} justifyContent="space-between">
            <Text wrap="truncate-end">
              {'  '}
              {block.tree.title}
            </Text>
            <Text>
              {progressBar(ui, block.tree.parts, 8)}
              <Text dimColor> {percent(block.tree.progress, block.tree.isDone)}</Text>
            </Text>
          </Box>
        )}
        <Box width={columns} justifyContent="space-between">
          <Text wrap="truncate-end" dimColor>
            {'  '}
            {block.activeTitle ?? (block.tree === null ? '' : words.status[block.tree.status])}
          </Text>
          {block.blocked > 0 && (
            <Text color="warning" bold>
              {taskIcons.blocked.icon} {words.status.blocked} {block.blocked}
            </Text>
          )}
        </Box>
      </Box>
    )),
  ]
}
