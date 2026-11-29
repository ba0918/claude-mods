// The figures one row shows, as plain text: the model's name, the effort, the
// token count, the share of the context window and the elapsed time.

import type { AgentInfo } from 'claude-code'

const DATE = /-\d{8}$/
const ONE_MILLION = '[1m]'

/**
 * A model id as people write it: `claude-haiku-4-5-20251001` is `Haiku 4.5`,
 * `claude-opus-5[1m]` is `Opus 5 1M`. Any other id is returned unchanged: a
 * wrong guess reads worse than a long name.
 */
export function modelName(id: string): string {
  let name = id.trim()
  if (!name.startsWith('claude-')) return id
  name = name.slice('claude-'.length)
  let suffix = ''
  if (name.endsWith(ONE_MILLION)) {
    name = name.slice(0, -ONE_MILLION.length)
    suffix = ' 1M'
  }
  name = name.replace(DATE, '')
  const [family = '', ...version] = name.split('-')
  if (family === '') return id
  const head = family[0]?.toUpperCase() + family.slice(1)
  return `${head}${version.length > 0 ? ` ${version.join('.')}` : ''}${suffix}`
}

/** The agent's own effort, else its last request's; undefined when neither has one. */
export function effortOf(agent: Pick<AgentInfo, 'effort' | 'lastRequest'>): string | undefined {
  const effort = agent.effort ?? agent.lastRequest?.effort
  return effort === undefined ? undefined : String(effort)
}

/** `39.5K` from 1,000, `1.2M` from 1,000,000, the number below; nothing for 0. */
export function tokenText(tokens: number): string {
  if (tokens <= 0) return ''
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`
  return String(Math.floor(tokens))
}

/** The share of the window the tokens are, a whole number from 0 to 100; undefined without a window. */
export function percentOf(tokens: number, windowSize: number | undefined): number | undefined {
  if (windowSize === undefined || windowSize <= 0) return undefined
  return Math.round(Math.min(100, Math.max(0, (tokens / windowSize) * 100)))
}

export type Level = 'ok' | 'warn' | 'alert'

/** How alarming a shown percentage is: from the shown number, so that `50%` is never green. */
export function levelOf(percent: number): Level {
  if (percent >= 80) return 'alert'
  if (percent >= 50) return 'warn'
  return 'ok'
}

const two = (value: number) => String(value).padStart(2, '0')

/** `11s`, `1m 05s`, `1h 02m`. */
export function elapsedText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${two(seconds % 60)}s`
  return `${Math.floor(minutes / 60)}h ${two(minutes % 60)}m`
}
