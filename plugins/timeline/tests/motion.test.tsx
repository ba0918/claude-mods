import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { PANE_ID } from '../hooks/model/places'
import { FRAME_MS } from '../hooks/session/motion'
import { taskIcons, workingFrames } from '../hooks/view/look'
import { runsOf, textOf } from './drawing'
import { PROJECT_DIR, installWorld } from './world'

const SURFACES = ['terminal', 'desktop'] as const

const BAR_PROPS = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 1,
  bodyColumns: 140,
  scroll: { offset: 0, bodyRows: 1 },
  view: {},
}

const PANE_PROPS = { title: 'Timeline', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} }

let calls = 0

async function call($: Engine, tool: string, input: Record<string, unknown>) {
  const ran = await $.tool.run({ tool, tool_use_id: `m-${++calls}`, ...input } as never)
  if (ran.deny !== undefined) throw new Error(ran.deny)
}

async function withTree($: Engine): Promise<void> {
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
  await call($, 'mcp__timeline__tree', { action: 'start', title: 'Auth overhaul', description: 'Stop logouts.' })
  await call($, 'mcp__timeline__tasks', {
    tasks: [
      { id: 'g', title: 'Token refresh' },
      { id: 'retry', title: 'Retry on expiry', parent: 'g', status: 'active', done: [1, 3] },
      { id: 'key', title: 'Issue key', parent: 'g' },
    ],
  })
}

/** The first character of the bar: the first active leaf's icon. */
async function barIcon($: Engine, surface: (typeof SURFACES)[number]): Promise<string> {
  const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'AbovePrompt', props: BAR_PROPS })
  const text = textOf(await ui.drawn())
  await ui.unmount()
  return text.slice(0, 1)
}

/** The icons in front of the active leaf's rows in the pane: the Now row and the plan row. */
async function paneIcons($: Engine, surface: (typeof SURFACES)[number]): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'timeline', surface, component: 'Pane', requestId: PANE_ID, props: PANE_PROPS as never })
  const plan = (await ui.findAll({ type: 'Button', text: /branch/ }))[0]
  if (plan?.key !== undefined) await ui.press({ key: plan.key })
  const rows = await ui.findAll({ type: 'Button', text: /Retry on expiry/ })
  const icons = rows.filter(row => /^(now|leaf):/.test(row.key ?? '')).map(row => row.text.replace(/^[│└ ]+/, '').slice(0, 1))
  await ui.unmount()
  return icons
}

/** The runs of the active share in a drawing's bars: `━` in the active colour. */
type Drawing = { drawn: () => Promise<unknown>; unmount: () => Promise<void> }

async function activeRuns(mount: () => Promise<Drawing>) {
  const ui = await mount()
  const runs = runsOf(await ui.drawn()).filter(run => run.props.color === 'suggestion' && /^━+$/.test(run.text))
  await ui.unmount()
  return runs
}

describe('motion', () => {
  test('with a turn in progress the first active leaf steps through the working frames; after the turn it is ▶', async ($, on) => {
    const world = installWorld(on)
    await withTree($)
    await $.turn.start({ text: 'go', turnId: 't1' })
    await world.clock.advance(FRAME_MS)
    for (const surface of SURFACES) {
      const first = await barIcon($, surface)
      expect(workingFrames).toContain(first)
      await world.clock.advance(3 * FRAME_MS)
      const later = await barIcon($, surface)
      expect(workingFrames).toContain(later)
      expect(later).not.toBe(first)
      for (const icon of await paneIcons($, surface)) expect(workingFrames).toContain(icon)
    }
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    await world.clock.advance(3 * FRAME_MS)
    for (const surface of SURFACES) {
      expect(await barIcon($, surface)).toBe(taskIcons.active.icon)
      expect(await paneIcons($, surface)).toEqual([taskIcons.active.icon, taskIcons.active.icon])
    }
  })

  test('with the setting off the active leaf is ▶ throughout a turn', { options: { animateWhileWorking: false } }, async ($, on) => {
    const world = installWorld(on)
    await withTree($)
    await $.turn.start({ text: 'go', turnId: 't1' })
    for (const _ of [1, 2]) {
      await world.clock.advance(3 * FRAME_MS)
      for (const surface of SURFACES) {
        expect(await barIcon($, surface)).toBe(taskIcons.active.icon)
        expect(await paneIcons($, surface)).toEqual([taskIcons.active.icon, taskIcons.active.icon])
      }
    }
  })

  test("with a turn in progress one brighter cell travels along the active share of the tree's bar, in the bar and the pane", async ($, on) => {
    const world = installWorld(on)
    await withTree($)
    const mounts: (() => Promise<Drawing>)[] = [
      () => $.ui.mount({ plugin: 'timeline', surface: 'terminal', component: 'AbovePrompt', props: BAR_PROPS }),
      () => $.ui.mount({ plugin: 'timeline', surface: 'terminal', component: 'Pane', requestId: PANE_ID, props: PANE_PROPS as never }),
    ]
    for (const mount of mounts) {
      const still = await activeRuns(mount)
      expect(still.filter(run => run.props.bold === true)).toHaveLength(0)
    }
    await $.turn.start({ text: 'go', turnId: 't1' })
    await world.clock.advance(FRAME_MS)
    for (const mount of mounts) {
      const position = async () => {
        const runs = await activeRuns(mount)
        const bright = runs.filter(run => run.props.bold === true)
        expect(bright.map(run => run.text)).toEqual(['━'])
        return runs.slice(0, runs.findIndex(run => run.props.bold === true)).reduce((cells, run) => cells + run.text.length, 0)
      }
      const before = await position()
      await world.clock.advance(FRAME_MS)
      expect(await position()).not.toBe(before)
    }
    await $.turn.complete({ turnId: 't1', reason: 'completed' } as never)
    for (const mount of mounts) expect((await activeRuns(mount)).filter(run => run.props.bold === true)).toHaveLength(0)
  })

  test('the card is not animated', async ($, on) => {
    const world = installWorld(on)
    await withTree($)
    await $.turn.start({ text: 'go', turnId: 't1' })
    const ran = await $.tool.call({ tool: 'mcp__timeline__tasks', tasks: [{ id: 'retry', done: [2, 3], note: 'Cap at 3' }] } as never)
    await world.clock.advance(3 * FRAME_MS)
    const props = { tool_use_id: 'card-1', tool: 'mcp__timeline__tasks', input: {}, isRunning: false, isErrored: false, isInterrupted: false, output: ran.result }
    const ui = await $.ui.mount({ plugin: 'timeline', surface: 'terminal', component: 'ToolUse', props: props as never, requestId: 'card-1', viewport: { columns: 80, rows: 40 } as never })
    const text = textOf(await ui.drawn())
    expect(text).toContain(taskIcons.active.icon)
    for (const frame of workingFrames) expect(text).not.toContain(frame)
    await ui.unmount()
  })
})
