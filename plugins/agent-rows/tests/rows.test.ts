import { describe, expect, test } from 'claude-code/testing'
import { cellWidth } from '../hooks/model/cells'
import { START, agent, cellOf, installWorld, plain, styleOf } from './world'

const OK = '38;2;140;194;74'
const WARN = '38;2;220;200;60'
const ALERT = '38;2;220;60;60'

describe('which rows the mod draws', () => {
  test('a row without columns is passed on unchanged', async ($, on) => {
    const world = installWorld($, on, [agent('a')])
    const props = { ...agent('a'), rowIds: ['a'], isHidden: false }
    expect(await world.drawProps(props)).toBeUndefined()
    expect(await world.drawProps({ ...props, body: 'from settings' })).toBe('from settings')
  })

  test('a row of an agent started by a subagent is passed on unchanged', async ($, on) => {
    const world = installWorld($, on, [agent('p'), agent('c', { parentId: 'p' })])
    expect(await world.draw('c')).toBeUndefined()
    expect(await world.draw('p')).toBeDefined()
  })
})

describe('the row', () => {
  test('a running agent without effort of its own shows its last request effort, a one-cell bar, the percentage and tokens', async ($, on) => {
    const sonnet = agent('s', {
      model: 'claude-sonnet-5-5',
      tokenCount: 44_756,
      lastRequest: { at: START, model: 'claude-sonnet-5-5', effort: 'medium' },
    })
    const world = installWorld($, on, [sonnet])
    const row = plain(await world.draw('s'))
    expect(row).toContain('Sonnet 5.5 · medium')
    expect(row).toMatch(/│ ▎ {8}4% 44\.8K │ 11s$/)
    expect(row).not.toContain('undefined')
  })

  test('type, two spaces, the first line of the label', async ($, on) => {
    const world = installWorld($, on, [agent('a', { type: 'Explore', label: 'Read the config\nthen the tests' })])
    const body = await world.draw('a')
    expect(plain(body).startsWith('Explore  Read the config  ')).toBe(true)
    expect(plain(body)).not.toContain('then the tests')
    expect(styleOf(body, 'Explore')).toBe('2')
  })

  test('the label comes from the props, which a hook above may rewrite', async ($, on) => {
    const world = installWorld($, on, [agent('a', { label: 'as listed' })])
    expect(plain(await world.draw('a', { label: 'rewritten above' }))).toContain('rewritten above')
  })

  test('an agent not yet listed is drawn from its props', async ($, on) => {
    const world = installWorld($, on, [])
    const row = plain(await world.drawProps({ ...agent('a', { label: 'fresh' }), rowIds: ['a'], columns: 150, isHidden: false }))
    expect(row).toMatch(/^general-purpose  fresh +Haiku 5\.5 · medium │ ▏ {8}4% 39\.5K │ 11s$/)
  })

  test("the agent's own effort wins over its last request's", async ($, on) => {
    const world = installWorld($, on, [agent('a', { effort: 'low' })])
    expect(plain(await world.draw('a'))).toContain('Haiku 5.5 · low │')
  })

  test('without any effort the name stands alone', async ($, on) => {
    const world = installWorld($, on, [agent('a', { lastRequest: undefined })])
    const row = plain(await world.draw('a'))
    expect(row).toContain('Haiku 5.5 │')
    expect(row).not.toContain('·')
  })

  test('without a model the model group is empty', async ($, on) => {
    const world = installWorld($, on, [agent('a', { model: undefined, contextWindowSize: undefined })])
    const row = plain(await world.draw('a'))
    expect(row).not.toContain('·')
    expect(row).not.toContain('undefined')
  })

  test('a failed agent shows failed in red', async ($, on) => {
    const world = installWorld($, on, [agent('a', { status: 'failed', taskStatus: 'failed' })])
    const body = await world.draw('a')
    expect(plain(body)).toContain('Haiku 5.5 · medium failed')
    expect(styleOf(body, 'failed')).toContain(ALERT)
  })

  test('a killed agent shows stopped in red, never killed', async ($, on) => {
    const world = installWorld($, on, [agent('a', { status: 'killed', taskStatus: 'killed' })])
    const body = await world.draw('a')
    expect(plain(body)).toContain('Haiku 5.5 · medium stopped')
    expect(plain(body)).not.toContain('killed')
    expect(styleOf(body, 'stopped')).toContain(ALERT)
  })

  test('the gauge is green below 50, yellow from 50, bold red from 80', async ($, on) => {
    const at = (percent: number) => agent(`p${percent}`, { tokenCount: percent * 10_000 })
    const world = installWorld($, on, [at(49), at(50), at(79), at(80)])
    for (const [percent, colour] of [[49, OK], [50, WARN], [79, WARN], [80, `1;${ALERT}`]] as const) {
      const body = await world.draw(`p${percent}`)
      expect(styleOf(body, `${percent}%`)).toBe(colour)
      expect(styleOf(body, '█')).toContain(colour.replace('1;', ''))
    }
  })

  test('the bar fills in eighths of a cell over a darker track', async ($, on) => {
    const world = installWorld($, on, [agent('a', { tokenCount: 780_000 })])
    const body = await world.draw('a')
    expect(plain(body)).toContain('│ ████▋   78% ')
    expect(styleOf(body, '████▋')).toContain('48;2;55;55;55')
  })

  test('a token count of 0 shows nothing beside the percentage', async ($, on) => {
    const world = installWorld($, on, [agent('a', { tokenCount: 0 })])
    expect(plain(await world.draw('a'))).toMatch(/│ {10}0% │ 11s$/)
  })

  test('without contextWindowSize the token count stands alone', async ($, on) => {
    const world = installWorld($, on, [agent('a', { contextWindowSize: undefined })])
    const row = plain(await world.draw('a'))
    expect(row).toMatch(/│ 39\.5K │ 11s$/)
    expect(row).not.toContain('%')
  })

  test('a row without a window keeps the token column of the rows that have one', async ($, on) => {
    const world = installWorld($, on, [agent('a'), agent('b', { contextWindowSize: undefined })])
    const a = plain(await world.draw('a'))
    const b = plain(await world.draw('b'))
    expect(cellOf(b, '39.5K')).toBe(cellOf(a, '39.5K'))
    expect(b).not.toContain('%')
  })

  test('the elapsed time counts from startTime while the agent runs', async ($, on) => {
    const world = installWorld($, on, [agent('a')])
    expect(plain(await world.draw('a'))).toMatch(/ 11s$/)
    await world.clock.advance(54_000)
    expect(plain(await world.draw('a'))).toMatch(/ 1m 05s$/)
  })

  test('a stopped agent keeps the elapsed time it had when last drawn running', async ($, on) => {
    const world = installWorld($, on, [agent('a')])
    expect(plain(await world.draw('a'))).toMatch(/ 11s$/)
    await world.clock.advance(9_000)
    world.setAgents([agent('a', { status: 'killed', taskStatus: 'killed' })])
    expect(plain(await world.draw('a'))).toMatch(/ 11s$/)
    await world.clock.advance(60_000)
    expect(plain(await world.draw('a'))).toMatch(/ 11s$/)
  })

  test('an agent first drawn after it finished keeps the time of that first drawing', async ($, on) => {
    const world = installWorld($, on, [agent('a', { status: 'waiting', taskStatus: 'completed' })])
    expect(plain(await world.draw('a'))).toMatch(/ 11s$/)
    await world.clock.advance(30_000)
    expect(plain(await world.draw('a'))).toMatch(/ 11s$/)
  })

  test('a pending agent still counts', async ($, on) => {
    const world = installWorld($, on, [agent('a', { status: 'pending', taskStatus: 'pending' })])
    await world.draw('a')
    await world.clock.advance(4_000)
    expect(plain(await world.draw('a'))).toMatch(/ 15s$/)
  })

  test('the body uses SGR codes only, each closed by its own reset, never a full reset', async ($, on) => {
    const world = installWorld($, on, [agent('a', { tokenCount: 900_000, taskStatus: 'failed' })])
    const body = (await world.draw('a')) ?? ''
    expect(body).not.toContain('\x1b[0m')
    expect(body).not.toContain('\x1b[m')
    expect(body.replace(/\x1b\[[0-9;]*m/g, '')).not.toContain('\x1b')
    const undo: Record<string, string> = { '1': '22', '2': '22', '38': '39', '48': '49' }
    const codes = [...body.matchAll(/\x1b\[([0-9;]*)m/g)].map(m => m[1] ?? '')
    expect(codes.length).toBeGreaterThan(0)
    expect(codes.length % 2).toBe(0)
    for (let i = 0; i < codes.length; i += 2) {
      const opened = (codes[i] ?? '').replace(/(38|48);2;\d+;\d+;\d+/g, '$1').split(';')
      const closing = [...new Set(opened.map(code => undo[code]))].sort().join(';')
      expect((codes[i + 1] ?? '').split(';').sort().join(';')).toBe(closing)
    }
  })

  test('control characters in the task and type are not drawn', async ($, on) => {
    const world = installWorld($, on, [agent('a', { label: 'evil \x1b[31mred\x07 task', type: 'odd\x1b]8;;x\x07' })])
    const body = (await world.draw('a')) ?? ''
    expect(body).not.toContain('\x1b[31m')
    expect(body).not.toContain('\x07')
    expect(plain(body)).toContain('evil [31mred task')
  })
})

describe('columns', () => {
  const three = () => [
    agent('a', { label: 'Review storage module', model: 'claude-haiku-5-5', tokenCount: 39_500 }),
    agent('b', { type: 'Explore', label: 'ストレージの呼び出し元を探す', model: 'claude-opus-5-5', effort: 'high', tokenCount: 156_200 }),
    agent('c', { label: 'Run the full test suite', model: 'claude-sonnet-5-5', tokenCount: 186_000, startTime: START - 301_000 }),
  ]

  const columnsOf = (row: string, task: string, model: string) => [
    cellOf(row, task),
    cellOf(row, model),
    ...[...row.matchAll(/│/g)].map(m => cellWidth(row.slice(0, m.index))),
    cellWidth(row),
  ]

  test('the task, the model, the bar and the elapsed time start in the same cell in every row, a Japanese task included', async ($, on) => {
    const world = installWorld($, on, three())
    const a = columnsOf(plain(await world.draw('a')), 'Review', 'Haiku')
    const b = columnsOf(plain(await world.draw('b')), 'ストレージ', 'Opus')
    const c = columnsOf(plain(await world.draw('c')), 'Run the', 'Sonnet')
    expect(b).toEqual(a)
    expect(c).toEqual(a)
    expect(a[0]).toBe(17)
    expect(a.at(-1)).toBe(150)
  })

  test('the task is cut with an ellipsis when it does not fit, and nothing else is', async ($, on) => {
    const world = installWorld($, on, [agent('a', { label: 'x'.repeat(200) })])
    const row = plain(await world.draw('a'))
    expect(row).toContain('x…  Haiku 5.5 · medium │')
    expect(cellWidth(row)).toBe(150)
  })

  test('agents without a row on screen do not widen the columns: finished ones still in rowIds, nested ones, ones without a row', async ($, on) => {
    const world = installWorld($, on, [
      agent('a'),
      agent('done', { type: 'a-very-long-agent-type', status: 'completed', taskStatus: 'completed', model: 'claude-opus-5-5', effort: 'xhigh', tokenCount: 1_500_000 }),
      agent('nested', { type: 'another-long-agent-type', parentId: 'a', model: 'claude-opus-5-5', effort: 'xhigh' }),
      agent('gone', { type: 'yet-another-long-type', hasRow: false }),
    ])
    expect(plain(await world.draw('a'))).toMatch(/^general-purpose  task a +Haiku 5\.5 · medium │ ▏ {8}4% 39\.5K │ 11s$/)
  })

  test('when one agent finishes, the next drawing computes the widths from the rest', async ($, on) => {
    const agents = [agent('a'), agent('b', { type: 'statusline-setup-long' })]
    const world = installWorld($, on, agents)
    expect(cellOf(plain(await world.draw('a')), 'task a')).toBe(23)
    world.setAgents([agents[0]!, { ...agents[1]!, status: 'completed', taskStatus: 'completed' }])
    expect(cellOf(plain(await world.draw('a')), 'task a')).toBe(17)
  })

  test('below 20 cells of task, the elapsed time is dropped for every row at once', async ($, on) => {
    // The type and its gap take 17 cells; the model 18, the gauge 17, the elapsed time 3, the
    // separators and the gap before the model 11: 83 columns leave the task 20.
    const world = installWorld($, on, [agent('a', { label: 'short' }), agent('b', { label: 'a much longer task than the other one' })])
    expect(plain(await world.draw('a', { columns: 83 }))).toMatch(/│ 11s$/)
    for (const id of ['a', 'b']) expect(plain(await world.draw(id, { columns: 82 }))).toMatch(/medium │ ▏ {8}4% 39\.5K$/)
  })

  test('then the gauge, then the model and effort', async ($, on) => {
    const world = installWorld($, on, [agent('a'), agent('b')])
    expect(plain(await world.draw('a', { columns: 77 }))).toMatch(/39\.5K$/)
    for (const id of ['a', 'b']) expect(plain(await world.draw(id, { columns: 76 }))).toMatch(new RegExp(`^general-purpose  task ${id} +Haiku 5\\.5 · medium$`))
    expect(plain(await world.draw('a', { columns: 57 }))).toMatch(/medium$/)
    for (const id of ['a', 'b']) expect(plain(await world.draw(id, { columns: 56 }))).toBe(`general-purpose  task ${id}`)
  })

  test('no row ends in a space, nor is wider than its columns', async ($, on) => {
    const cases = [
      [agent('a', { tokenCount: 0 })],
      [agent('a', { model: undefined, contextWindowSize: undefined, tokenCount: 0 })],
      [agent('a', { contextWindowSize: undefined }), agent('b', { contextWindowSize: undefined, tokenCount: 0 })],
      [agent('a', { lastRequest: undefined }), agent('b', { taskStatus: 'failed' })],
      [agent('a', { model: undefined }), agent('b')],
    ]
    const world = installWorld($, on, [])
    for (const agents of cases) {
      world.setAgents(agents)
      for (const one of agents) {
        for (const columns of [150, 76, 56, 30]) {
          const row = plain(await world.draw(one.id, { columns }))
          expect(row).toBe(row.trimEnd())
          expect(cellWidth(row)).toBeLessThanOrEqual(columns)
        }
      }
    }
  })

  test('a change of widths asks for the rows to be drawn again; the same widths do not', async ($, on) => {
    const world = installWorld($, on, [agent('a'), agent('b')])
    await world.draw('a')
    await world.draw('b')
    await world.draw('a')
    expect(world.redraws()).toBe(0)
    world.setAgents([agent('a'), agent('b', { status: 'killed', taskStatus: 'killed' })])
    await world.draw('b')
    expect(world.redraws()).toBe(1)
    const a = plain(await world.draw('a'))
    expect(world.redraws()).toBe(1)
    expect(cellOf(a, '│')).toBe(cellOf(plain(await world.draw('b')), '│'))
  })

  test('a longer token count in another agent asks for a redraw', async ($, on) => {
    const world = installWorld($, on, [agent('a', { tokenCount: 9_900 }), agent('b', { tokenCount: 9_900 })])
    await world.draw('a')
    world.setAgents([agent('a', { tokenCount: 9_900 }), agent('b', { tokenCount: 10_100 })])
    await world.draw('b')
    expect(world.redraws()).toBe(1)
  })

  test("the widths come from the listed agents, so a row's own props that differ from its listing ask for no redraw", async ($, on) => {
    const world = installWorld($, on, [agent('a', { tokenCount: 10_100 }), agent('b', { tokenCount: 9_900 })])
    for (let i = 0; i < 3; i++) {
      const a = plain(await world.draw('a', { tokenCount: 9_900, taskStatus: 'killed' }))
      const b = plain(await world.draw('b'))
      expect(a).toBe(a.trimEnd())
      expect(cellOf(a, '│')).toBe(cellOf(b, '│'))
    }
    expect(world.redraws()).toBe(0)
  })

  test('drawing a row whose agent is not on screen asks for no redraw', async ($, on) => {
    const world = installWorld($, on, [agent('a'), agent('done', { type: 'a-very-long-agent-type', status: 'completed', taskStatus: 'completed' })])
    await world.draw('a')
    await world.draw('done')
    await world.draw('a')
    expect(world.redraws()).toBe(0)
  })
})
