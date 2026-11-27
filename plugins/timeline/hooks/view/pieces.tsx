// Small drawing pieces every view uses, built from a surface's element table.
import type { Elements } from 'claude-code'

import type { Parts } from '../model/tasks'
import { barCells } from './look'
import type { Look } from './look'

/** The elements the views draw with: the same on every surface. */
export type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

/** A one-row progress bar: done, active and blocked in their colours, the rest dimmed. */
export function progressBar(ui: Table, parts: Parts, width: number) {
  const { Text } = ui
  const cells = barCells(parts, Math.max(1, width))
  return (
    <Text>
      <Text color="success">{'━'.repeat(cells.done)}</Text>
      <Text color="suggestion">{'━'.repeat(cells.active)}</Text>
      <Text color="warning">{'━'.repeat(cells.blocked)}</Text>
      <Text dimColor>{'─'.repeat(cells.rest)}</Text>
    </Text>
  )
}

/** An icon drawn in its colour, dimmed when it has none. */
export function icon(ui: Table, look: Look) {
  const { Text } = ui
  return look.color === undefined ? (
    <Text dimColor>{look.icon}</Text>
  ) : (
    <Text color={look.color} bold={look.bold === true}>
      {look.icon}
    </Text>
  )
}
