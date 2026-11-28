// The Reports tab: the session's reports by hour, newest first, and report details.
import type { RenderChildren } from 'claude-code'

import { clockOf, quartersIn, rangeOf, reportRows, tasksOfReport } from '../model/reports'
import type { Period, Report } from '../model/reports'
import { measureAll } from '../model/tasks'
import { isNewRevision } from './derive'
import type { Dictionary } from './look'
import { newIcon, taskIcons } from './look'
import { cellWidth, cutToCells, roomLeft, wrapToCells } from './cells'
import { heading, icon, tableRow } from './pieces'
import type { Table } from './pieces'
import { taskDetails } from './pane'
import type { TimelineRecord, TimelineView } from '../../types'

/** What a press in the Reports tab asks for. */
export type ReportActions = {
  /** Shows a report's details; `from` is the 1-hour report it was opened from. */
  openReport: (key: string, from?: string) => void
  /** One step back from report details: to the 1-hour report it was opened from, else to the list. */
  closeReport: () => void
  openReportTask: (treeId: string, taskId: string) => void
  closeReportTask: () => void
}

export type ReportsInput = {
  record: TimelineRecord
  now: number
  view: TimelineView
  columns: number
  isInline: boolean
  words: Dictionary
  /** Whether the setting `reports` is on. */
  isOn: boolean
}

/** A report's address in the view: its level and start. */
export function reportKey(period: Pick<Period, 'level' | 'start'>): string {
  return `${period.level}:${period.start}`
}

/** How many 15-minute reports the narrow placement shows. */
const NARROW_SHOWN = 3
/** Rows a 15-minute report's first sentence takes at most in the tab. */
const SENTENCE_ROWS = 2
/** In front of a 15-minute report's rows: a blank cell, then the new-change rule's cell. */
const QUARTER_LEAD = 2
const GAP_LEAD = '   '
const SEPARATOR = '  '

/** The text in at most `rows` lines of `width` cells, the last cut with `…` when more is left. */
function firstLines(text: string, width: number, rows: number): string[] {
  const lines = wrapToCells(text, width)
  if (lines.length <= rows) return lines
  return [...lines.slice(0, rows - 1), cutToCells(lines.slice(rows - 1).join(' '), width)]
}

function rule(ui: Table, isNew: boolean) {
  const { Text } = ui
  return isNew ? <Text color={newIcon.color}>▌</Text> : <Text> </Text>
}

const firstSentence = (report: Report) => report.summary.progress[0] ?? ''

/** A 15-minute report in the tab: its end time, dimmed, then its first sentence on at most two rows; every row presses into it. */
function quarterRows(ui: Table, report: Report, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  const { Button, Text } = ui
  const isNew = isNewRevision({ at: report.madeAt }, input.record.lastPromptAt)
  const key = reportKey(report)
  const open = () => actions.openReport(key)
  const lines = firstLines(firstSentence(report), input.columns - QUARTER_LEAD, SENTENCE_ROWS)
  return [
    <Button key={`report:${key}`} plain onPress={open}>
      <Text> </Text>
      {rule(ui, isNew)}
      <Text dimColor>{clockOf(report.end)}</Text>
    </Button>,
    ...lines.map((line, index) => (
      <Button key={`report-line:${key}:${index}`} plain onPress={open}>
        <Text> </Text>
        {rule(ui, isNew)}
        <Text>{line}</Text>
      </Button>
    )),
  ]
}

/** An hour row: the range in bold and, when its 1-hour report exists, its first sentence cut to the row; pressed, that report. */
function hourRow(ui: Table, row: { start: number; end: number; report: Report | undefined; isFailed: boolean }, input: ReportsInput, actions: ReportActions) {
  const { Button, Text } = ui
  const range = rangeOf(row)
  const { report } = row
  if (report === undefined) {
    return (
      <Text wrap="truncate-end">
        <Text bold>{range}</Text>
        {row.isFailed && <Text dimColor>{`${SEPARATOR}${input.words.reportFailed}`}</Text>}
      </Text>
    )
  }
  const isNew = isNewRevision({ at: report.madeAt }, input.record.lastPromptAt)
  const lead = (isNew ? 1 : 0) + cellWidth(range + SEPARATOR)
  return (
    <Button key={`report:${reportKey(report)}`} plain onPress={() => actions.openReport(reportKey(report))}>
      {isNew && <Text color={newIcon.color}>▌</Text>}
      <Text bold>{range}</Text>
      <Text>{`${SEPARATOR}${cutToCells(firstSentence(report), input.columns - lead)}`}</Text>
    </Button>
  )
}

/** The docked list: the current time, then hours, reports, failed periods and gaps, newest first. */
function reportList(ui: Table, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  const { Text } = ui
  const { words } = input
  const rows: RenderChildren[] = [<Text>{words.nowAt(clockOf(input.now))}</Text>]
  for (const row of reportRows(input.record.reports, input.record.failed, input.now)) {
    if (row.kind === 'hour') rows.push(hourRow(ui, row, input, actions))
    else if (row.kind === 'quarter') rows.push(...quarterRows(ui, row.report, input, actions))
    else if (row.kind === 'failed')
      rows.push(
        <Text dimColor wrap="truncate-end">
          {`${' '.repeat(QUARTER_LEAD)}${clockOf(row.end)}${SEPARATOR}${words.reportFailed}`}
        </Text>,
      )
    else
      rows.push(
        <Text dimColor wrap="truncate-end">
          {`${GAP_LEAD}${words.noActivity} ${words.span(row.to - row.from)} (${clockOf(row.from)}–${clockOf(row.to)})`}
        </Text>,
      )
  }
  return rows
}

/** A report as one row: its end time and first sentence, cut to the row. */
function oneRow(ui: Table, report: Report, keyPrefix: string, columns: number, onPress: () => void, withRule: boolean, isNew: boolean) {
  const { Button, Text } = ui
  const time = clockOf(report.end)
  const lead = (withRule ? 1 : 0) + cellWidth(time + SEPARATOR)
  return (
    <Button key={`${keyPrefix}${report.start}`} plain onPress={onPress}>
      {withRule && rule(ui, isNew)}
      <Text dimColor>{time}</Text>
      <Text>{`${SEPARATOR}${cutToCells(firstSentence(report), columns - lead)}`}</Text>
    </Button>
  )
}

/** Narrow: the newest three 15-minute reports, one row each; the rule's cell only when one of them is new. */
function narrowList(ui: Table, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  const shown = input.record.reports
    .filter(report => report.level === 'quarter')
    .sort((a, b) => b.start - a.start)
    .slice(0, NARROW_SHOWN)
  const isNew = (report: Report) => isNewRevision({ at: report.madeAt }, input.record.lastPromptAt)
  const withRule = shown.some(isNew)
  return shown.map(report => oneRow(ui, report, 'report:quarter:', input.columns, () => actions.openReport(reportKey(report)), withRule, isNew(report)))
}

/** Report details: the level and period, the number of changes, the three lists whole, then its tasks or its 15-minute reports. */
function reportDetails(ui: Table, report: Report, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  const { Box, Button, Text } = ui
  const { columns, words } = input
  const items = (label: string, list: readonly string[]): RenderChildren[] =>
    list.length === 0
      ? []
      : [
          heading(ui, label, columns),
          ...list.flatMap(item => wrapToCells(item, columns - 2).map((line, index) => <Text>{`${index === 0 ? '- ' : '  '}${line}`}</Text>)),
        ]
  const parts: RenderChildren[] = [
    <Button key="report-back" label={words.back} onPress={() => actions.closeReport()} />,
    <Box flexDirection="column" width={columns} marginTop={1}>
      {tableRow(ui, columns, <Text bold>{report.level === 'hour' ? words.hourReport : words.quarterReport}</Text>, <Text>{rangeOf(report)}</Text>)}
    </Box>,
    <Text dimColor>{words.changeCount(report.changes)}</Text>,
    ...items(words.progress, report.summary.progress),
    ...items(words.openQuestions, report.summary.uncertainties),
    ...items(words.thingsYouCanDo, report.summary.userActions),
  ]
  if (report.level === 'quarter') {
    const changed = tasksOfReport(input.record.trees, report)
    if (changed.length > 0) parts.push(heading(ui, words.tasksHeading, columns))
    for (const { tree, task } of changed) {
      const status = task.status === 'retired' ? 'retired' : (measureAll(tree.tasks).get(task.id)?.status ?? task.status)
      const look = taskIcons[status]
      const label = words.status[status]
      const lead = cellWidth(`${look.icon} `)
      // The title is wrapped whole, as in task details: nothing in report details is cut.
      const lines = wrapToCells(task.title, columns - lead, roomLeft(columns, lead, cellWidth(label)))
      parts.push(
        tableRow(
          ui,
          columns,
          <Button key={`report-task:${tree.id}:${task.id}`} plain onPress={() => actions.openReportTask(tree.id, task.id)}>
            {icon(ui, look)} <Text>{lines[0] ?? ''}</Text>
          </Button>,
          <Text color={look.color} dimColor={look.color === undefined}>
            {label}
          </Text>,
        ),
        ...lines.slice(1).map(line => <Text>{`${' '.repeat(lead)}${line}`}</Text>),
      )
    }
  } else {
    const children = quartersIn(input.record.reports, report).reverse()
    if (children.length > 0) parts.push(heading(ui, words.includedReports, columns))
    for (const child of children) parts.push(includedRow(ui, child, report, input, actions))
  }
  return parts
}

/**
 * An included report: its end time and first sentence on one row, cut to it,
 * as the spec's Included reports item states; pressed, that report.
 */
function includedRow(ui: Table, child: Report, parent: Report, input: ReportsInput, actions: ReportActions) {
  return oneRow(ui, child, 'report-part:', input.columns, () => actions.openReport(reportKey(child), reportKey(parent)), false, false)
}

/** The Reports tab's content, without the tabs. */
export function reportsTab(ui: Table, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  const { Text } = ui
  const { record, view, words } = input
  const open = view.report === null ? undefined : record.reports.find(report => reportKey(report) === view.report)
  if (open !== undefined) {
    const task = view.reportTask
    const tree = task === null ? undefined : record.trees.find(item => item.id === task.treeId)
    if (task !== null && tree !== undefined)
      return taskDetails(ui, tree, task.taskId, { columns: input.columns, words, now: input.now, keyPrefix: 'report-' }, () => actions.closeReportTask())
    return reportDetails(ui, open, input, actions)
  }
  const notice = input.isOn ? [] : [<Text dimColor>{words.reportsOff}</Text>]
  if (record.reports.length === 0 && record.failed.length === 0) return input.isOn ? [<Text dimColor>{words.noReports}</Text>] : notice
  return [...notice, ...(input.isInline ? narrowList(ui, input, actions) : reportList(ui, input, actions))]
}
