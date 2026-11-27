// The row above the prompt.
import type { Dictionary } from './look'
import { newIcon, percent, sessionIcons, taskIcons } from './look'
import { doneText } from './derive'
import type { TreeView } from './derive'
import { icon, progressBar } from './pieces'
import type { Table } from './pieces'

export type BarInput = {
  view: TreeView
  others: { awaitingPermission: number; awaitingInput: number }
  columns: number
  words: Dictionary
}

export function barRow(ui: Table, { view, others, columns, words }: BarInput) {
  const { Box, Text } = ui
  const leaf = view.active[0]
  const done = leaf === undefined ? undefined : doneText(leaf)
  const barWidth = Math.max(10, Math.min(24, columns - 76))
  const gap = <Text>{'   '}</Text>
  const hasOthers = others.awaitingPermission > 0 || others.awaitingInput > 0
  return (
    <Box width={columns} justifyContent="space-between">
      <Text wrap="truncate-end">
        {leaf === undefined ? (
          <Text>
            {icon(ui, taskIcons[view.status])} <Text bold>{view.tree.title}</Text>
          </Text>
        ) : (
          <Text>
            {icon(ui, taskIcons.active)} <Text bold>{leaf.title}</Text>
            {done !== undefined && <Text color="suggestion"> {done}</Text>}
            <Text dimColor>{'   '}{view.tree.title}</Text>
          </Text>
        )}
      </Text>
      <Text>
        {view.newCount > 0 && (
          <Text>
            <Text color={newIcon.color}>
              {newIcon.icon} {words.isNew} {view.newCount}
            </Text>
            {gap}
          </Text>
        )}
        {view.blocked.length > 0 && (
          <Text>
            <Text color="warning" bold>
              {taskIcons.blocked.icon} {words.status.blocked} {view.blocked.length}
            </Text>
            {gap}
          </Text>
        )}
        {hasOthers && (
          <Text>
            <Text dimColor>{words.others}: </Text>
            {others.awaitingPermission > 0 && (
              <Text color={sessionIcons['awaiting-permission'].color} bold>
                {sessionIcons['awaiting-permission'].icon} {others.awaitingPermission}
              </Text>
            )}
            {others.awaitingPermission > 0 && others.awaitingInput > 0 && <Text>{'  '}</Text>}
            {others.awaitingInput > 0 && (
              <Text color={sessionIcons['awaiting-input'].color}>
                {sessionIcons['awaiting-input'].icon} {others.awaitingInput}
              </Text>
            )}
            {gap}
          </Text>
        )}
        {progressBar(ui, view.parts, barWidth)}
        <Text bold> {percent(view.progress, view.isDone)}</Text>
      </Text>
    </Box>
  )
}

export function storageLine(ui: Table, words: Dictionary, columns: number) {
  const { Box, Text } = ui
  return (
    <Box width={columns}>
      <Text color="warning" wrap="truncate-end">
        {words.storageUnavailable}
      </Text>
    </Box>
  )
}
