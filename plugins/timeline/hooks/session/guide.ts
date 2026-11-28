// Guiding the model at each prompt and each request of the main conversation.
// The reminder's counting is adapted from DeepSeek Harness packages/experimental/timeline/src/reminders.ts (MIT).
import type { EngineInterface } from 'claude-code'

import { reminderText, storageUnavailableText, turnContext } from '../model/guidance'
import type { Settings } from '../model/settings'
import { changeActivity, getRecord, isStorageNoticePending, setStorageNoticePending } from '../state'
import { changeRecord } from './storage'
import type { TimelineBinding } from '../../types'

/**
 * What to attach beside the person's prompt: the storage notice once after a
 * failed load, else the state of the trees, or the sentence about starting a
 * tree when there is none. Also records the prompt's time,
 * which ends what counts as new.
 */
export async function promptContext($: EngineInterface, binding: TimelineBinding): Promise<string | undefined> {
  if (await isStorageNoticePending($)) {
    await setStorageNoticePending($, false)
    return storageUnavailableText
  }
  if (binding.storage !== 'ok') return undefined
  const now = await $.clock.now()
  await changeRecord($, record => ({ ...record, lastPromptAt: now }))
  const record = await getRecord($)
  return record === null ? undefined : turnContext(record)
}

const savingTools: ReadonlySet<string> = new Set(['mcp__timeline__tasks', 'mcp__timeline__tree'])

/** A successful `tasks` or `tree` call, or a reminder given, starts the request count again. */
export async function restartCount($: EngineInterface): Promise<void> {
  await changeActivity($, activity => ({ ...activity, requestsSinceUpdate: 0 }))
}

/**
 * Counts one request of the main conversation, across turns; once the count
 * has reached the setting, on a response that asks for tools and calls
 * neither `tasks` nor `tree`, appends one reminder the model reads behind
 * those tools' results, and starts the count again.
 */
export async function countRequest($: EngineInterface, settings: Settings, toolUses: readonly { name: string }[]): Promise<void> {
  const activity = await changeActivity($, value => ({ ...value, requestsSinceUpdate: value.requestsSinceUpdate + 1 }))
  if (activity.requestsSinceUpdate < settings.requestsBeforeReminder) return
  if (toolUses.length === 0 || toolUses.some(use => savingTools.has(use.name))) return
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: reminderText }] } })
  await restartCount($)
}
