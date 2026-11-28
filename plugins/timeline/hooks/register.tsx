import type { Register } from 'claude-code'

import { callKey } from './model/activity'
import { builtinTaskTools, isPersonsPrompt, SECTION_ID, standingInstructions } from './model/guidance'
import { settingsOf } from './model/settings'
import { noteActivity } from './session/activity'
import { bind, endBinding, openPane } from './session/bind'
import { countRequest, promptContext } from './session/guide'
import { startMotion, stopMotion } from './session/motion'
import { serveTool } from './session/serve'
import { noteTranscript } from './session/transcript'
import { othersCounts, sessionView } from './session/views'
import { barRow, storageLine } from './view/bar'
import { cardBlock, summaryOf } from './view/card'
import { paneMoves, paneTree } from './view/panel'
import type { PanelActions } from './view/panel'
import { changeView, getBinding, getMotion, getView, PANE_ID } from './state'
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
    await noteActivity($, settings, 'turn-start')
    if (binding.isWorking && settings.animateWhileWorking) await startMotion($)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await noteActivity($, settings, 'turn-complete', { agentId: e.agentId })
    // A turn interrupted or ended by an error raises no classic.Stop, yet it has ended.
    if (e.agentId === undefined) {
      const binding = await bind($, settings)
      if (binding.isWorking) {
        await noteTranscript($, undefined, true)
        await stopMotion($)
      }
    }
    return next(e)
  })

  // A request a hook beneath answers with a decision shows no dialog. The answer
  // comes back before the person answers a dialog, so reading it does not wait for them.
  on('classic.PermissionRequest', async ($, e, next) => {
    const answer = await next(e)
    if (answer.decision === undefined) await noteActivity($, settings, 'permission-request', { agentId: e.agent_id, call: callKey(e.tool_name, e.tool_input) })
    return answer
  })

  on('classic.PostToolUse', async ($, e, next) => {
    await noteActivity($, settings, 'post-tool-use', { agentId: e.agent_id, call: callKey(e.tool_name, e.tool_input) })
    return next(e)
  })

  on('classic.PostToolUseFailure', async ($, e, next) => {
    await noteActivity($, settings, 'post-tool-use-failure', { agentId: e.agent_id, call: callKey(e.tool_name, e.tool_input) })
    return next(e)
  })

  on('classic.PermissionDenied', async ($, e, next) => {
    await noteActivity($, settings, 'permission-denied', { agentId: e.agent_id, call: callKey(e.tool_name, e.tool_input) })
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    await noteActivity($, settings, 'turn-step', { agentId: e.agentId })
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
    return { text: dictionary(settings.language).paneOpened }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const session = await sessionView($, settings)
    const ui = $.ui.resolve(e)
    const words = dictionary(settings.language)
    if (session.kind === 'unavailable') return storageLine(ui, words, e.props.bodyColumns)
    if (session.kind !== 'ok' || session.view === undefined) return next(e)
    // Only a drawing that can move reads the frame, so a still one is not redrawn with it.
    const frame = session.view.active.length > 0 ? await getMotion($) : null
    return barRow(ui, { view: session.view, others: othersCounts(session), columns: e.props.bodyColumns, words, frame: frame ?? undefined })
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__timeline__tasks' } }, async ($, e, next) => {
    const { isExpanded, isErrored, isInterrupted, isRunning, output } = e.props
    if (isExpanded === true || isErrored || isInterrupted || isRunning) return next(e)
    const data = summaryOf(output)
    if (data === undefined) return next(e)
    const binding = await getBinding($)
    if (binding !== null && !binding.isWorking) return next(e)
    return cardBlock($.ui.resolve(e), data, dictionary(settings.language), e.viewport?.columns ?? 80)
  })

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e, next) => {
    const session = await sessionView($, settings)
    if (session.kind === 'none') return next(e)
    const view = await getView($)
    // Only a drawing that can move reads the frame, so a still one is not redrawn with it.
    const frame = session.kind === 'ok' && paneMoves(session.record, view) ? await getMotion($) : null
    const actions: PanelActions = {
      showTree: treeId => void changeView($, value => ({ ...value, viewedTree: treeId, isTreeListOpen: false, details: null })),
      openTrees: () => void changeView($, value => ({ ...value, isTreeListOpen: true, details: null })),
      closeTrees: () => void changeView($, value => ({ ...value, isTreeListOpen: false })),
      toggleGroup: (treeId, taskId, isOpen) =>
        void changeView($, value => ({ ...value, groups: { ...value.groups, [treeId]: { ...value.groups[treeId], [taskId]: isOpen } } })),
      openDetails: taskId => void changeView($, value => ({ ...value, details: taskId })),
      closeDetails: () => void changeView($, value => ({ ...value, details: null })),
      showTab: tab =>
        void changeView($, value => ({ ...value, tab, isTreeListOpen: false, details: null, viewedSession: null, report: null, reportFrom: null, reportTask: null })),
      openSession: sessionId => void changeView($, value => ({ ...value, viewedSession: sessionId, isTreeListOpen: false, details: null })),
      closeSession: () => void changeView($, value => ({ ...value, viewedSession: null, isTreeListOpen: false, details: null })),
      openReport: (key, from) => void changeView($, value => ({ ...value, report: key, reportFrom: from ?? null, reportTask: null })),
      closeReport: () => void changeView($, value => ({ ...value, report: value.reportFrom, reportFrom: null, reportTask: null })),
      openReportTask: (treeId, taskId) => void changeView($, value => ({ ...value, reportTask: { treeId, taskId } })),
      closeReportTask: () => void changeView($, value => ({ ...value, reportTask: null })),
    }
    return paneTree(
      $.ui.resolve(e),
      {
        record: session.kind === 'ok' ? session.record : null,
        ownFile: session.kind === 'ok' ? session.ownFile : null,
        others: session.others,
        now: session.now,
        view,
        columns: Math.max(20, e.props.bodyColumns - 2),
        isInline: e.props.placement === 'inline',
        words: dictionary(settings.language),
        isReportsOn: settings.reports,
        frame: frame ?? undefined,
      },
      actions,
    )
  })
}
