// The tree list: one row per tree of a session, the most recently changed first.
import type { RenderChildren } from 'claude-code'

import { lastChangeOf } from '../model/sessions'
import type { Tree } from '../model/tasks'
import { treeView } from './derive'
import type { Dictionary } from './look'
import { percent, taskIcons } from './look'
import { GAP, alignRight, cellWidth, cutToCells, roomLeft } from './cells'
import { PERCENT_CELLS, heading, icon, tableRow } from './pieces'
import type { Table } from './pieces'

export type TreeListInput = {
  trees: readonly Tree[]
  lastPromptAt: number | null
  now: number
  columns: number
  words: Dictionary
  keyPrefix: string
}

/** The back control, the heading with the number of trees, then each tree: status icon and title; at the right, percentage and the time since its last task change. */
export function treeList(
  ui: Table,
  input: TreeListInput,
  actions: { showTree: (treeId: string) => void; closeTrees: () => void },
): RenderChildren[] {
  const { Button, Text } = ui
  const rows = input.trees
    .map(tree => ({ view: treeView(tree, input.lastPromptAt), changedAt: lastChangeOf([tree]) }))
    .sort((a, b) => b.changedAt - a.changedAt)
    .map(row => ({ ...row, ago: input.words.ago(input.now - row.changedAt) }))
  // One right column for the list: the percentage's cells, the gap, then the widest time.
  const agoWidth = Math.max(0, ...rows.map(row => cellWidth(row.ago)))
  const right = PERCENT_CELLS + GAP + agoWidth
  return [
    <Button key={`${input.keyPrefix}trees-back`} label={input.words.back} onPress={() => actions.closeTrees()} />,
    heading(ui, input.words.trees, input.columns, { text: String(rows.length) }),
    ...rows.map(({ view, ago }) => {
      const look = taskIcons[view.status]
      return tableRow(
        ui,
        input.columns,
        <Button key={`${input.keyPrefix}tree:${view.tree.id}`} plain onPress={() => actions.showTree(view.tree.id)}>
          {icon(ui, look)} <Text>{cutToCells(view.tree.title, roomLeft(input.columns, cellWidth(`${look.icon} `), right))}</Text>
        </Button>,
        <Text>
          {alignRight(percent(view.progress, view.isDone), PERCENT_CELLS)}
          <Text dimColor>
            {' '.repeat(GAP)}
            {alignRight(ago, agoWidth)}
          </Text>
        </Text>,
      )
    }),
  ]
}
