// The world a row test draws in: the agents `$.agent.list()` answers, a mocked
// clock, the bodies the mod handed on and the redraws it asked for.
import type { AgentInfo, On, RenderPropsOf } from 'claude-code'
import { mock } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'
import { cellWidth } from '../hooks/model/cells'

export type Row = RenderPropsOf['AgentRow']

/** When every agent of a test started, in milliseconds since the epoch. */
export const START = 1_795_932_837_587

/** A running subagent the main conversation started, shaped as the recorded props are. */
export function agent(id: string, fields: Partial<AgentInfo> = {}): AgentInfo {
  return {
    id,
    description: `task ${id}`,
    type: 'general-purpose',
    status: 'running',
    kind: 'local_agent',
    taskStatus: 'running',
    label: `task ${id}`,
    startTime: START,
    cwd: '/work',
    model: 'claude-haiku-5-5',
    contextWindowSize: 1_000_000,
    tokenCount: 39_500,
    tokenSamples: [39_500],
    lastRequest: { at: START, model: 'claude-haiku-5-5', effort: 'medium' },
    hasRow: true,
    ...fields,
  }
}

export type World = {
  clock: MockClock
  /** Replaces what `$.agent.list()` answers. */
  setAgents: (agents: AgentInfo[]) => void
  /** Draws the row of the listed agent with this id, `rowIds` every listed agent with a row. */
  draw: (id: string, extra?: Partial<Row>) => Promise<string | undefined>
  /** Draws a row from props given whole. */
  drawProps: (props: Row) => Promise<string | undefined>
  /** How many times the mod asked for the rows to be drawn again. */
  redraws: () => number
}

export function installWorld($: Engine, on: On, agents: AgentInfo[], now = START + 11_000): World {
  const clock = mock.clock(on, { now })
  let listed = agents
  let redraws = 0
  let last: string | undefined
  on('agent.list', () => ({ value: listed }))
  on('ui.invalidate', (_, e) => {
    if (e.event === 'ui.render') redraws += 1
    return { value: undefined }
  })
  on('ui.render', { component: 'AgentRow', plugin: '*' }, (_, e, next) => {
    last = e.props.body
    return next(e)
  })
  const drawProps = async (props: Row) => {
    last = undefined
    await $.ui.render({ surface: 'terminal', component: 'AgentRow', requestId: props.id, props })
    return last
  }
  return {
    clock,
    setAgents: next => {
      listed = next
    },
    draw: (id, extra = {}) => {
      const found = listed.find(a => a.id === id)
      if (found === undefined) throw new Error(`no agent ${id}`)
      const rowIds = listed.filter(a => a.hasRow).map(a => a.id)
      return drawProps({ ...found, rowIds, columns: 150, isHidden: false, ...extra })
    },
    drawProps,
    redraws: () => redraws,
  }
}

const SGR = /\x1b\[[0-9;]*m/g

/** The body as the terminal shows it, without its colour codes. */
export function plain(body: string | undefined): string {
  if (body === undefined) throw new Error('the mod drew no body')
  return body.replace(SGR, '')
}

/** The cell where `part` starts in the shown row. */
export function cellOf(row: string, part: string, from = 0): number {
  const at = row.indexOf(part, from)
  if (at < 0) throw new Error(`"${part}" is not in "${row}"`)
  return cellWidth(row.slice(0, at))
}

/** The SGR codes in force where `part` is drawn: the parameters of the last code opened before it. */
export function styleOf(body: string | undefined, part: string): string {
  if (body === undefined) throw new Error('the mod drew no body')
  const at = body.indexOf(part)
  if (at < 0) throw new Error(`"${part}" is not in the body`)
  const before = [...body.slice(0, at).matchAll(SGR)]
  const open = before.at(-1)?.[0] ?? ''
  return open.slice(2, -1)
}
