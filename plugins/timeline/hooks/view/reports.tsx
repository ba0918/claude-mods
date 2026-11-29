// The Reports tab: the session's reports by hour, newest first, and report details.
import type { RenderChildren } from 'claude-code'

import { clockOf, headlineOf, quartersIn, rangeOf, reportRows, tasksOfReport } from '../model/reports'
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
/** In front of a 15-minute report's time: a blank cell, then the rule's cell. */
const QUARTER_LEAD = 2
const GAP_LEAD = '   '
const SEPARATOR = '  '

/** The rule in front of every 15-minute report: in the new-change colour when the report is new, dimmed otherwise. */
function rule(ui: Table, isNew: boolean) {
  const { Text } = ui
  return isNew ? <Text color={newIcon.color}>▌</Text> : <Text dimColor>▌</Text>
}

const headline = (report: Report) => headlineOf(report.summary)

/** A 15-minute report as one row: the rule, its end time dimmed, and its headline cut to the row; pressed, that report. */
function quarterRow(ui: Table, report: Report, input: ReportsInput, actions: ReportActions) {
  const { Button, Text } = ui
  const isNew = isNewRevision({ at: report.madeAt }, input.record.lastPromptAt)
  const key = reportKey(report)
  const time = clockOf(report.end)
  const lead = QUARTER_LEAD + cellWidth(time + SEPARATOR)
  return (
    <Button key={`report:${key}`} plain onPress={() => actions.openReport(key)}>
      <Text> </Text>
      {rule(ui, isNew)}
      <Text dimColor>{time}</Text>
      <Text>{`${SEPARATOR}${cutToCells(headline(report), input.columns - lead)}`}</Text>
    </Button>
  )
}

/** An hour row: the range in bold and, when its 1-hour report exists, its headline dimmed and cut to the row; pressed, that report. */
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
  const lead = cellWidth(range + SEPARATOR)
  return (
    <Button key={`report:${reportKey(report)}`} plain onPress={() => actions.openReport(reportKey(report))}>
      <Text bold>{range}</Text>
      <Text dimColor>{`${SEPARATOR}${cutToCells(headline(report), input.columns - lead)}`}</Text>
    </Button>
  )
}

/** A row of the docked list, or a blank row between its parts. */
type ListRow = RenderChildren | 'blank'

/**
 * The rows with each blank row drawn once: two blank rows side by side are
 * one, and none is left at the end, where the tabs keep their own margin.
 */
function withBlanks(ui: Table, rows: readonly ListRow[]): RenderChildren[] {
  const { Text } = ui
  const isKept = (row: ListRow, index: number) =>
    row !== 'blank' || (index > 0 && rows[index - 1] !== 'blank' && rows.slice(index + 1).some(later => later !== 'blank'))
  return rows.filter(isKept).map(row => (row === 'blank' ? <Text> </Text> : row))
}

/** The docked list: the current time, then hours, reports, failed periods and gaps, newest first, a blank row above each hour and around each gap. */
function reportList(ui: Table, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  const { Text } = ui
  const { words } = input
  const rows: ListRow[] = [<Text dimColor>{words.nowAt(clockOf(input.now))}</Text>]
  for (const row of reportRows(input.record.reports, input.record.failed, input.now)) {
    if (row.kind === 'hour') rows.push('blank', hourRow(ui, row, input, actions))
    else if (row.kind === 'quarter') rows.push(quarterRow(ui, row.report, input, actions))
    else if (row.kind === 'failed')
      rows.push(
        <Text dimColor wrap="truncate-end">
          {`${' '.repeat(QUARTER_LEAD)}${clockOf(row.end)}${SEPARATOR}${words.reportFailed}`}
        </Text>,
      )
    else
      rows.push(
        'blank',
        <Text dimColor wrap="truncate-end">
          {`${GAP_LEAD}${words.noActivity} ${words.span(row.to - row.from)} (${clockOf(row.from)}–${clockOf(row.to)})`}
        </Text>,
        'blank',
      )
  }
  return withBlanks(ui, rows)
}

/** Narrow: the newest three 15-minute reports, each drawn as in the docked list. */
function narrowList(ui: Table, input: ReportsInput, actions: ReportActions): RenderChildren[] {
  return input.record.reports
    .filter(report => report.level === 'quarter')
    .sort((a, b) => b.start - a.start)
    .slice(0, NARROW_SHOWN)
    .map(report => quarterRow(ui, report, input, actions))
}

/** Report details: the level and period, the headline whole, the number of changes, the three lists whole, then its tasks or its 15-minute reports. */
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
    ...wrapToCells(headline(report), columns).map(line => <Text bold>{line}</Text>),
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

/** An included report: its end time and headline on one row, cut to it; pressed, that report. */
function includedRow(ui: Table, child: Report, parent: Report, input: ReportsInput, actions: ReportActions) {
  const { Button, Text } = ui
  const time = clockOf(child.end)
  const lead = cellWidth(time + SEPARATOR)
  return (
    <Button key={`report-part:${child.start}`} plain onPress={() => actions.openReport(reportKey(child), reportKey(parent))}>
      <Text dimColor>{time}</Text>
      <Text>{`${SEPARATOR}${cutToCells(headline(child), input.columns - lead)}`}</Text>
    </Button>
  )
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
