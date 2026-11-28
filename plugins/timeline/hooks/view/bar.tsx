// The row above the prompt.
import type { Dictionary } from './look'
import { activeLook, newIcon, percent, sessionIcons, taskIcons } from './look'
import { valueText } from './derive'
import { cellWidth, fitTitles, roomLeft } from './cells'
import type { TreeView } from './derive'
import { icon, progressBar } from './pieces'
import type { Table } from './pieces'

export type BarInput = {
  view: TreeView
  others: { awaitingPermission: number; awaitingInput: number }
  columns: number
  words: Dictionary
  /** The motion's frame while a turn runs; absent, nothing moves. */
  frame?: number
}

const GAP_TEXT = '   '
/** The cells the leaf title keeps before the tree title is cut. */
const LEAF_TITLE_FLOOR = 20

export function barRow(ui: Table, { view, others, columns, words, frame }: BarInput) {
  const { Box, Text } = ui
  const leaf = view.active[0]
  const barWidth = Math.max(10, Math.min(24, columns - 76))
  const figure = ` ${percent(view.progress, view.isDone)}`
  // The right side as text first, to know its width: it is never cut.
  const parts = {
    isNew: view.newCount > 0 ? `${newIcon.icon} ${words.isNew} ${view.newCount}${GAP_TEXT}` : '',
    blocked: view.blocked.length > 0 ? `${taskIcons.blocked.icon} ${words.status.blocked} ${view.blocked.length}${GAP_TEXT}` : '',
    others:
      others.awaitingPermission > 0 || others.awaitingInput > 0
        ? {
            label: `${words.others}: `,
            permission: others.awaitingPermission > 0 ? `${sessionIcons['awaiting-permission'].icon} ${others.awaitingPermission}` : '',
            between: others.awaitingPermission > 0 && others.awaitingInput > 0 ? '  ' : '',
            input: others.awaitingInput > 0 ? `${sessionIcons['awaiting-input'].icon} ${others.awaitingInput}` : '',
          }
        : undefined,
  }
  const othersText = parts.others === undefined ? '' : `${parts.others.label}${parts.others.permission}${parts.others.between}${parts.others.input}${GAP_TEXT}`
  const rightWidth = cellWidth(parts.isNew + parts.blocked + othersText) + barWidth + cellWidth(figure)
  const value = leaf === undefined ? undefined : valueText(leaf, words.status)
  const more = view.active.length - 1
  const look = leaf === undefined ? taskIcons[view.status] : activeLook(frame)
  const done = leaf === undefined || value === undefined ? '' : ` ${value}`
  const rest = leaf !== undefined && more > 0 ? `${GAP_TEXT}${words.more(more)}` : ''
  // Only the titles are cut: the figures and how many more are kept whole.
  const { title, trailing: treeTitle } = fitTitles(
    leaf === undefined
      ? { title: view.tree.title, figures: '', trailing: '', separator: '' }
      : { title: leaf.title, figures: done + rest, trailing: view.tree.title, separator: GAP_TEXT },
    roomLeft(columns, cellWidth(`${look.icon} `), rightWidth),
    LEAF_TITLE_FLOOR,
  )
  return (
    <Box width={columns} justifyContent="space-between">
      <Text wrap="truncate-end">
        {icon(ui, look)}{' '}
        <Text bold>{title}</Text>
        {done !== '' && <Text color="suggestion">{done}</Text>}
        {rest !== '' && <Text dimColor>{rest}</Text>}
        {treeTitle !== '' && <Text dimColor>{treeTitle}</Text>}
      </Text>
      <Text>
        {parts.isNew !== '' && <Text color={newIcon.color}>{parts.isNew}</Text>}
        {parts.blocked !== '' && (
          <Text color="warning" bold>
            {parts.blocked}
          </Text>
        )}
        {parts.others !== undefined && (
          <Text>
            <Text dimColor>{parts.others.label}</Text>
            {parts.others.permission !== '' && (
              <Text color={sessionIcons['awaiting-permission'].color} bold>
                {parts.others.permission}
              </Text>
            )}
            {parts.others.between}
            {parts.others.input !== '' && <Text color={sessionIcons['awaiting-input'].color}>{parts.others.input}</Text>}
            {GAP_TEXT}
          </Text>
        )}
        {progressBar(ui, view.parts, barWidth, frame)}
        <Text bold>{figure}</Text>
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
