// The world a status line test draws in: a mocked clock and store, the credential and the
// usage endpoint as the test answers them, the texts the mod handed on and the redraws it
// asked for. A redraw the mod asks for draws the last status line again, as the engine does.
import type { HttpResponse, On, RenderPropsOf, SessionAuthorization } from 'claude-code'
import { mock } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'

export type StatusProps = RenderPropsOf['StatusLine']

/** A request the mod sent: its URL and what it asked the host to add. */
export type Sent = { url: string; headers: Record<string, string> | undefined; auth: string | undefined }

/** How the endpoint answers a request: a response, or `'refuse'` for a request that never arrives. */
export type Answer = HttpResponse | 'refuse'

export const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'

export function response(body: unknown, status = 200): HttpResponse {
  return { status, ok: status >= 200 && status < 300, headers: {}, text: typeof body === 'string' ? body : JSON.stringify(body) }
}

/** A usage response with a Fable allowance of `percent`, resetting at `resetsAt` epoch milliseconds. */
export function usageWithFable(percent: number, resetsAt: number): HttpResponse {
  return response({
    limits: [
      { kind: 'weekly', percent: 58, resets_at: new Date(resetsAt).toISOString() },
      { kind: 'weekly_scoped', percent, resets_at: new Date(resetsAt).toISOString(), scope: { model: { display_name: 'Fable' } } },
    ],
  })
}

export type World = {
  clock: MockClock
  /** Draws the status line with this command output; resolves the text the mod handed on. */
  draw: (text: string | null, columns?: number) => Promise<string | null | undefined>
  /** The text handed on by the latest drawing, the mod's own redraws included. */
  shown: () => string | null | undefined
  redraws: () => number
  sent: () => readonly Sent[]
  /** Replaces how the endpoint answers; `delayMs` holds the answer that long on the mocked clock. */
  answer: (answer: Answer, delayMs?: number) => void
  /** Replaces what `$.session.authorize()` answers. */
  authorize: (auth: SessionAuthorization) => void
}

export type WorldOptions = { now: number; store?: Record<string, unknown>; answer?: Answer }

export function installWorld($: Engine, on: On, options: WorldOptions): World {
  const clock = mock.clock(on, { now: options.now })
  mock.store(on, options.store ?? {})
  let answer: Answer = options.answer ?? response({ limits: [] })
  let delayMs = 0
  let auth: SessionAuthorization = { handle: 'session-handle', kind: 'bearer' }
  let redraws = 0
  let shown: string | null | undefined
  let lastProps: StatusProps | undefined
  const sent: Sent[] = []

  const drawProps = async (props: StatusProps) => {
    lastProps = props
    shown = undefined
    await $.ui.render({ surface: 'terminal', component: 'StatusLine', requestId: 'status-line', props })
    return shown
  }

  on('session.authorize', () => ({ value: auth }))
  on('http.fetch', async (_, e) => {
    sent.push({ url: e.url, headers: e.init?.headers, auth: e.init?.auth })
    if (delayMs > 0) await clock.sleep(delayMs)
    return answer === 'refuse' ? { deny: 'the network is down' } : { value: answer }
  })
  on('ui.invalidate', (_, e) => {
    if (e.event === 'ui.render') {
      redraws += 1
      if (lastProps !== undefined) void drawProps(lastProps)
    }
    return { value: undefined }
  })
  on('ui.render', { component: 'StatusLine', plugin: '*' }, (_, e, next) => {
    shown = e.props.text
    return next(e)
  })

  return {
    clock,
    draw: (text, columns = 156) => drawProps({ text, isManaged: false, isWorking: false, maxRows: 5, columns }),
    shown: () => shown,
    redraws: () => redraws,
    sent: () => sent,
    answer: (next, delay = 0) => {
      answer = next
      delayMs = delay
    },
    authorize: next => {
      auth = next
    },
  }
}

const HIDDEN = /\x1b\[[0-9;]*m|\x1b\]7777;[^\x07]*\x07/g

/** The text as the terminal shows it: without colour codes and markers. */
export function plain(text: string | null | undefined): string {
  if (typeof text !== 'string') throw new Error(`the mod handed on ${String(text)}`)
  return text.replace(HIDDEN, '')
}
