import type { EngineInterface, Register } from 'claude-code'

import { rewrite } from './model/status'
import { isDue, readKept, readUsage } from './model/usage'
import type { Kept } from './model/usage'

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const USAGE_HEADERS = { 'anthropic-beta': 'oauth-2025-04-20' }
/** The store key of the last successful request's result, which every session of the user reads. */
const KEPT = 'usage'
const CHECK_EVERY_MS = 60_000

type Timer = ReturnType<EngineInterface['clock']['after']>

/** What the mod holds between drawings. In the module: a reload starts it over, and the next drawing sets it again. */
type Held = {
  /** The command's output and the row's width at the last drawing. */
  input: { text: string; columns: number } | undefined
  /** The text the last drawing handed on. */
  written: string | undefined
  kept: Kept | undefined
  wake: Timer | undefined
  checks: Timer | undefined
  requesting: boolean
}

async function request($: EngineInterface, held: Held) {
  if (held.requesting) return
  held.requesting = true
  try {
    const now = await $.clock.now()
    if (!isDue(readKept(await $.store.get(KEPT)), now)) return
    const auth = await $.session.authorize()
    if (auth === null) return
    const answer = await $.http.fetch(USAGE_URL, { auth: auth.handle, headers: USAGE_HEADERS })
    const usage = readUsage(answer.status, answer.text)
    if (usage === undefined) return
    held.kept = { at: now, ...usage }
    await $.store.set(KEPT, held.kept)
    // The new result shows now, not at the countdown's next change, which may be a minute away or never.
    await recount($, held)
  } catch {
    // A refused request leaves the kept result as it is, like any other failure.
  } finally {
    held.requesting = false
  }
}

/** Waits for the moment the countdown may read differently; none for `undefined`. */
function wakeAt($: EngineInterface, held: Held, at: number | undefined, now: number) {
  held.wake?.cancel()
  held.wake = at === undefined ? undefined : $.clock.after(Math.max(1, at - now), () => void recount($, held))
}

/** Asks for a drawing only when the text would differ from the text last written. */
async function recount($: EngineInterface, held: Held) {
  const { input } = held
  if (input === undefined) return
  const now = await $.clock.now()
  const next = rewrite(input.text, { nowMs: now, columns: input.columns, kept: held.kept })
  if (next.text !== held.written) $.ui.invalidate('ui.render')
  wakeAt($, held, next.nextChangeAt, now)
}

export const register: Register = on => {
  const held: Held = { input: undefined, written: undefined, kept: undefined, wake: undefined, checks: undefined, requesting: false }

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const { text, columns } = e.props
    if (text === null) {
      held.input = undefined
      wakeAt($, held, undefined, 0)
      return next(e)
    }
    const [now, stored] = await Promise.all([$.clock.now(), $.store.get(KEPT)])
    held.kept = readKept(stored)
    const drawn = rewrite(text, { nowMs: now, columns, kept: held.kept })
    held.input = { text, columns }
    held.written = drawn.text
    wakeAt($, held, drawn.nextChangeAt, now)
    if (drawn.hasSlot && held.checks === undefined) {
      held.checks = $.clock.every(CHECK_EVERY_MS, () => void request($, held))
      void request($, held)
    }
    return drawn.text === text ? next(e) : next({ ...e, props: { ...e.props, text: drawn.text } })
  })
}
