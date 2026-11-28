// Small drawing pieces every view uses, built from a surface's element table.
import type { Elements, RenderChildren } from 'claude-code'

import type { Parts } from '../model/tasks'
import { alignRight, cellWidth } from './cells'
import { barCells } from './look'
import type { Look } from './look'

/** The elements the views draw with: the same on every surface. */
export type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

/**
 * A one-row progress bar: done, active and blocked in their colours, the rest
 * dimmed. Given a `frame`, one brighter cell of the active share, at the frame's
 * place along it, stands out from the rest of the share, drawn dimmed.
 */
export function progressBar(ui: Table, parts: Parts, width: number, frame?: number) {
  const { Text } = ui
  const cells = barCells(parts, Math.max(1, width))
  const bright = frame === undefined || cells.active === 0 ? undefined : frame % cells.active
  return (
    <Text>
      <Text color="success">{'━'.repeat(cells.done)}</Text>
      {bright === undefined ? (
        <Text color="suggestion">{'━'.repeat(cells.active)}</Text>
      ) : (
        <Text>
          <Text color="suggestion" dimColor>
            {'━'.repeat(bright)}
          </Text>
          <Text color="suggestion" bold>
            ━
          </Text>
          <Text color="suggestion" dimColor>
            {'━'.repeat(cells.active - bright - 1)}
          </Text>
        </Text>
      )}
      <Text color="warning">{'━'.repeat(cells.blocked)}</Text>
      <Text dimColor>{'─'.repeat(cells.rest)}</Text>
    </Text>
  )
}

/** The cells of a small bar, of the percentage beside it (`100%`), and of both with the space between. */
export const SMALL_BAR = 8
export const PERCENT_CELLS = 4
export const SMALL_BAR_CELLS = SMALL_BAR + 1 + PERCENT_CELLS

/** A small bar and its percentage, right-aligned in its cells so every bar starts at one cell. */
export function smallBar(ui: Table, parts: Parts, figure: string) {
  const { Text } = ui
  return (
    <Text>
      {progressBar(ui, parts, SMALL_BAR)}
      <Text dimColor> {alignRight(figure, PERCENT_CELLS)}</Text>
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

/** A row `width` cells wide: `left` at its left edge, `right` ending at its right edge. */
export function tableRow(ui: Table, width: number, left: RenderChildren, right?: RenderChildren) {
  const { Box } = ui
  return (
    <Box width={width} justifyContent="space-between">
      {left}
      {right}
    </Box>
  )
}

/** A section heading: a rule across `width` cells with the label in it, and the number at its right when given. */
export function heading(ui: Table, label: string, width: number, right?: { text: string; color?: string }) {
  const { Box, Text } = ui
  const lead = '── '
  const tail = right === undefined ? '' : ` ${right.text} ──`
  const fill = Math.max(1, width - cellWidth(`${lead}${label} `) - cellWidth(tail))
  return (
    <Box width={width} marginTop={1}>
      <Text wrap="truncate-end">
        <Text dimColor>{lead}</Text>
        <Text bold>{label}</Text>
        <Text dimColor> {'─'.repeat(fill)}</Text>
        {right !== undefined && (
          <Text>
            <Text color={right.color} dimColor={right.color === undefined}>
              {' '}
              {right.text}
            </Text>
            <Text dimColor> ──</Text>
          </Text>
        )}
      </Text>
    </Box>
  )
}
