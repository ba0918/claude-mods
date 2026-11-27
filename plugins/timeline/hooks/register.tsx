import type { Register, RenderChildren } from 'claude-code'

import { builtinTaskTools, isPersonsPrompt, SECTION_ID, standingInstructions } from './model/guidance'
import { settingsOf } from './model/settings'
import { noteActivity } from './session/activity'
import { bind, endBinding, openPane } from './session/bind'
import { countRequest, promptContext, restartCount } from './session/guide'
import { serveTool } from './session/serve'
import { noteTranscript } from './session/transcript'
import { othersCounts, sessionView } from './session/views'
import { barRow, storageLine } from './view/bar'
import { cardBlock, summaryOf } from './view/card'
import { tabs, thisSession } from './view/pane'
import type { PaneActions } from './view/pane'
import { changeView, getView, PANE_ID } from './state'
import { dictionary } from './view/look'

const FAILED = 'timeline failed to answer this call.'

export const register: Register = (on, options) => {
  const settings = settingsOf(options)

  on('session.start', async ($, e, next) => {
    await bind($, settings)
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await endBinding($)
    return next(e)
  })

  on('classic.SessionStart', async ($, e, next) => {
    const binding = await bind($, settings)
    if (binding.isWorking) await noteTranscript($, e.transcript_path, false)
    return next(e)
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    const binding = await bind($, settings)
    if (binding.isWorking) await noteTranscript($, e.transcript_path, false)
    return next(e)
  })

  on('classic.Stop', async ($, e, next) => {
    const binding = await bind($, settings)
    if (binding.isWorking) await noteTranscript($, e.transcript_path, true)
    return next(e)
  })

  // A subagent is neither shown the four tools nor allowed a call of one.
  on(
    'tool.offer',
    { tool: ['mcp__timeline__tree', 'mcp__timeline__tasks', 'mcp__timeline__pull', 'mcp__timeline__read'] },
    ($, e, next) => (e.agentId === undefined ? next(e) : { isOffered: false }),
  ).catch(($, e) => ({ isOffered: e.agentId === undefined }))

  // Only the mod's own tools are hooked at tool.run: a hook that may match
  // another tool would stop that tool moving to the background.
  on('tool.run', { tool: 'mcp__timeline__tree' }, ($, e) => serveTool($, 'tree', e, settings)).catch(() => ({ deny: FAILED }))
  on('tool.run', { tool: 'mcp__timeline__tasks' }, ($, e) => serveTool($, 'tasks', e, settings)).catch(() => ({ deny: FAILED }))
  on('tool.run', { tool: 'mcp__timeline__pull' }, ($, e) => serveTool($, 'pull', e, settings)).catch(() => ({ deny: FAILED }))
  on('tool.run', { tool: 'mcp__timeline__read' }, ($, e) => serveTool($, 'read', e, settings)).catch(() => ({ deny: FAILED }))

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    const binding = await bind($, settings)
    if (!binding.isWorking) return composed
    return { sections: [...composed.sections, { id: SECTION_ID, text: standingInstructions, scope: 'session' as const }] }
  })

  on('prompt.submit', async ($, e, next) => {
    const binding = await bind($, settings)
    if (!binding.isWorking || !isPersonsPrompt(e)) return next(e)
    const context = await promptContext($, binding)
    return next(context === undefined ? e : { ...e, context: [...(e.context ?? []), context] })
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const binding = await bind($, settings)
    if (binding.isWorking) await restartCount($)
    await noteActivity($, settings, 'turn-start')
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await noteActivity($, settings, 'turn-complete')
    return next(e)
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    await noteActivity($, settings, 'permission-request')
    return next(e)
  })

  on('classic.PostToolUse', async ($, e, next) => {
    await noteActivity($, settings, 'post-tool-use')
    return next(e)
  })

  on('classic.PostToolUseFailure', async ($, e, next) => {
    await noteActivity($, settings, 'post-tool-use-failure')
    return next(e)
  })

  on('classic.PermissionDenied', async ($, e, next) => {
    await noteActivity($, settings, 'permission-denied')
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) await noteActivity($, settings, 'turn-step')
    const response = yield* next(e)
    if (e.agentId === undefined) {
      const binding = await bind($, settings)
      if (binding.isWorking && binding.storage === 'ok') await countRequest($, settings, response.toolUses)
    }
    return response
  })

  on('tool.list', async ($, e, next) => {
    const listed = await next(e)
    if (settings.keepBuiltinTaskTools || listed.value === undefined) return listed
    const child = await $.env.get('CLAUDE_CODE_CHILD_SESSION')
    if (child !== undefined && child !== '') return listed
    return { value: listed.value.filter(tool => !builtinTaskTools.has(tool.name)) }
  })

  on('command.run', { command: 'timeline' }, async $ => {
    await bind($, settings)
    await openPane($)
    return { text: 'Opened the timeline pane.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const session = await sessionView($, settings)
    const ui = $.ui.resolve(e)
    const words = dictionary(settings.language)
    if (session.kind === 'unavailable') return storageLine(ui, words, e.props.bodyColumns)
    if (session.kind !== 'ok' || session.view === undefined) return next(e)
    return barRow(ui, { view: session.view, others: othersCounts(session), columns: e.props.bodyColumns, words })
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__timeline__tasks' } }, async ($, e, next) => {
    const { isExpanded, isErrored, isInterrupted, isRunning, output } = e.props
    if (isExpanded === true || isErrored || isInterrupted || isRunning) return next(e)
    const data = summaryOf(output)
    if (data === undefined) return next(e)
    return cardBlock($.ui.resolve(e), data, dictionary(settings.language), e.viewport?.columns ?? 80)
  })

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e, next) => {
    const session = await sessionView($, settings)
    if (session.kind === 'none') return next(e)
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const words = dictionary(settings.language)
    const view = await getView($)
    const columns = Math.max(20, e.props.bodyColumns - 2)
    const isInline = e.props.placement === 'inline'
    const actions: PaneActions = {
      showTree: treeId => void changeView($, value => ({ ...value, viewedTree: treeId, details: null })),
      openPlan: () => void changeView($, value => ({ ...value, isPlanOpen: true })),
      toggleGroup: (treeId, taskId, isOpen) =>
        void changeView($, value => ({ ...value, groups: { ...value.groups, [treeId]: { ...value.groups[treeId], [taskId]: isOpen } } })),
      openDetails: taskId => void changeView($, value => ({ ...value, details: taskId })),
      closeDetails: () => void changeView($, value => ({ ...value, details: null })),
      showTab: tab => void changeView($, value => ({ ...value, tab, details: null })),
    }
    let body: RenderChildren[]
    if (view.tab === 'all') body = [<Text bold>{words.allSessions}</Text>]
    else if (session.kind === 'unavailable') body = [storageLine(ui, words, columns)]
    else {
      const record = session.record
      const shown = record.trees.find(tree => tree.id === view.viewedTree) ?? record.trees.find(tree => tree.id === record.selected)
      body =
        shown === undefined
          ? [<Text dimColor>{words.noTree}</Text>]
          : thisSession(
              ui,
              {
                trees: record.trees,
                shown,
                lastPromptAt: record.lastPromptAt,
                isPlanOpen: view.isPlanOpen,
                groups: view.groups[shown.id] ?? {},
                details: view.details,
                now: session.now,
                columns,
                isInline,
                words,
                keyPrefix: '',
              },
              actions,
            )
    }
    return (
      <Box flexDirection="column" paddingX={1}>
        {body}
        {tabs(ui, view.tab, words, columns, actions)}
      </Box>
    )
  })
}
