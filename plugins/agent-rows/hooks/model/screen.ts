// Which agents have a row on screen, and the elapsed time each one shows.

import type { AgentInfo } from 'claude-code'

/**
 * The agents whose rows are drawn now: listed with a row (`rowIds`), started by
 * the main conversation, not finished. A finished subagent stays in `rowIds`
 * for a while after its row is gone.
 */
export function onScreen(agents: readonly AgentInfo[], rowIds: readonly string[]): AgentInfo[] {
  const ids = new Set(rowIds)
  return agents.filter(agent => ids.has(agent.id) && agent.parentId === undefined && agent.status !== 'completed')
}

/** The elapsed time last read for each agent while it was running, or first read after it stopped. */
export type Stopwatch = ReadonlyMap<string, number>

const isCounting = (agent: Pick<AgentInfo, 'taskStatus'>) => agent.taskStatus === 'pending' || agent.taskStatus === 'running'

/**
 * The agent's elapsed time at `now`, and the stopwatch that remembers it. While
 * the agent runs the time counts from `startTime`; once it has stopped it stays
 * at the last time read while it ran, or at the first one read after: the agent
 * carries no end time.
 */
export function readElapsed(
  watch: Stopwatch,
  agent: Pick<AgentInfo, 'id' | 'taskStatus' | 'startTime'>,
  now: number,
): { ms: number; watch: Stopwatch } {
  const kept = watch.get(agent.id)
  if (!isCounting(agent) && kept !== undefined) return { ms: kept, watch }
  const ms = Math.max(0, now - agent.startTime)
  return { ms, watch: new Map(watch).set(agent.id, ms) }
}

/** The stopwatch without the agents that are no longer listed. */
export function keepListed(watch: Stopwatch, agents: readonly Pick<AgentInfo, 'id'>[]): Stopwatch {
  const ids = new Set(agents.map(agent => agent.id))
  return new Map([...watch].filter(([id]) => ids.has(id)))
}
