import type { Register } from 'claude-code'

import { settingsOf } from './model/settings'
import { bind, endBinding, openPane } from './session/bind'
import { serveTool } from './session/serve'
import { noteTranscript } from './session/transcript'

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

  on('command.run', { command: 'timeline' }, async $ => {
    await bind($, settings)
    await openPane($)
    return { text: 'Opened the timeline pane.' }
  })
}
