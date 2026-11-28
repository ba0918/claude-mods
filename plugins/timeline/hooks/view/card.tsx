// The block drawn in place of the tool row of a `tasks` call that carries a change summary.
import type { Summary } from '../model/summary'
import type { Parts } from '../model/tasks'
import { parseTasksResult } from '../model/tools'
import type { Dictionary } from './look'
import { percent, taskIcons } from './look'
import { valueText } from './derive'
import { cellWidth, cutToCells, roomLeft } from './cells'
import { icon, progressBar, tableRow } from './pieces'
import type { Table } from './pieces'

/** The summary a `tasks` call's stored output carries, whatever form the engine hands it in. */
export function summaryOf(output: unknown): { summary: Summary; isDone: boolean; parts: Parts } | undefined {
  const text =
    typeof output === 'string'
      ? output
      : Array.isArray(output)
        ? output.map(block => (typeof block === 'object' && block !== null && typeof (block as { text?: unknown }).text === 'string' ? (block as { text: string }).text : '')).join('')
        : typeof output === 'object' && output !== null && typeof (output as { text?: unknown }).text === 'string'
          ? (output as { text: string }).text
          : undefined
  const result = text === undefined ? undefined : parseTasksResult(text)
  if (result?.summary === undefined) return undefined
  return { summary: result.summary, isDone: result.status === 'done', parts: result.parts }
}

export function cardBlock(ui: Table, data: NonNullable<ReturnType<typeof summaryOf>>, words: Dictionary, columns: number) {
  const { Box, Text } = ui
  const { summary } = data
  const width = Math.max(20, Math.min(72, columns - 2))
  const rule = <Text color="suggestion">▌ </Text>
  const ruled = cellWidth('▌ ')
  const before = percent(summary.before, summary.wasDone)
  const after = percent(summary.after, data.isDone)
  const change = before === after ? after : `${before} → ${after}`
  const rest = summary.total - summary.tasks.length
  return (
    <Box flexDirection="column" width={width}>
      {tableRow(
        ui,
        width,
        <Text wrap="truncate-end">
          {rule}
          <Text bold>{cutToCells(summary.title, roomLeft(width, ruled, cellWidth(change)))}</Text>
        </Text>,
        <Text>
          {before !== after && <Text dimColor>{before} → </Text>}
          <Text bold>{after}</Text>
        </Text>,
      )}
      <Box width={width}>
        {rule}
        {progressBar(ui, data.parts, width - 2)}
      </Box>
      {summary.tasks.map(task => {
        const look = taskIcons[task.status]
        const label = valueText(task, words.status) ?? ''
        // The title is cut first to the room; the note then takes what is left of it.
        const room = roomLeft(width, ruled + cellWidth(`${look.icon} `), cellWidth(label))
        const title = cutToCells(task.title, room)
        const noteRoom = room - cellWidth(title) - 2
        const note = task.note === '' || noteRoom <= 0 ? '' : cutToCells(task.note, noteRoom)
        return tableRow(
          ui,
          width,
          <Text wrap="truncate-end">
            {rule}
            {icon(ui, look)} <Text>{title}</Text>
            {note !== '' && <Text dimColor>{'  '}{note}</Text>}
          </Text>,
          label !== '' && (
            <Text color={look.color} dimColor={look.color === undefined}>
              {label}
            </Text>
          ),
        )
      })}
      {rest > 0 && (
        <Box width={width}>
          <Text dimColor>
            {rule}
            {words.more(rest)}
          </Text>
        </Box>
      )}
    </Box>
  )
}
