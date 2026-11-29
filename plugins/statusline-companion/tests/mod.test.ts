import { describe, expect, test } from 'claude-code/testing'
import { WIDE } from './fixtures'
import { USAGE_URL, installWorld, plain, response, usageWithFable } from './world'

/** The cache expiry in the fixtures, and a time 400 seconds before it. */
const EXP = 1_795_961_314
const NOW = (EXP - 400) * 1000
const RESETS = NOW + (5 * 86_400 + 21 * 3_600) * 1000
const MINUTE = 60_000

const M = '\x1b]7777;claude-statusline/1;'
const SLOT = `${M}slot=fable\x07`
const cacheLine = (exp: number) => `\x1b[2mwarm\x1b[0m \x1b[92m${M}cache-exp=${exp}\x07x${M}end\x07\x1b[0m`
const loadLine = (text: string | null | undefined) => plain(text).split('\n')[2]!
const budgetLine = (text: string | null | undefined) => plain(text).split('\n')[1]!

describe('pass-through', () => {
  test('an absent text stays absent', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    expect(await world.draw(null)).toBeNull()
  })

  test('another command status line is byte for byte its own, and no request is sent', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    const other = '\x1b[32m~/work\x1b[0m main\n\x1b]7777;other;slot=fable\x07'
    expect(await world.draw(other)).toBe(other)
    await world.clock.advance(15 * MINUTE)
    expect(world.sent()).toHaveLength(0)
    expect(world.redraws()).toBe(0)
  })
})

describe('fetching the Fable allowance', () => {
  test('one request after the first slot marker, with the beta header and the session credential', async ($, on) => {
    const world = installWorld($, on, { now: NOW, answer: usageWithFable(39, RESETS) })
    expect(budgetLine(await world.draw(WIDE))).not.toContain('Fable')
    await world.clock.settle()
    expect(world.sent()).toEqual([{ url: USAGE_URL, headers: { 'anthropic-beta': 'oauth-2025-04-20' }, auth: 'session-handle' }])
    expect(budgetLine(await world.draw(WIDE))).toMatch(/ │ 7d ▀▀▀▀▀▀ 58% now │ Fable ▀▀▀▀▀▀ 39% 5d21h$/)
  })

  test('no request before a slot marker is seen', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    await world.draw(`a\n${cacheLine(EXP)}`)
    await world.clock.advance(10 * MINUTE)
    expect(world.sent()).toHaveLength(0)
  })

  test('a drawing does not wait for the response', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    world.answer(usageWithFable(39, RESETS), 5_000)
    expect(budgetLine(await world.draw(WIDE))).not.toContain('Fable')
    expect(budgetLine(await world.draw(WIDE))).not.toContain('Fable')
    await world.clock.advance(5_000)
    expect(budgetLine(await world.draw(WIDE))).toContain('Fable')
  })

  test('a result another session kept less than 5 minutes ago is used, not requested again', async ($, on) => {
    const kept = { at: NOW - 2 * MINUTE, fable: { percent: 39, resetsAt: RESETS } }
    const world = installWorld($, on, { now: NOW, store: { usage: kept }, answer: usageWithFable(41, RESETS) })
    expect(budgetLine(await world.draw(WIDE))).toContain('Fable ▀▀▀▀▀▀ 39% 5d21h')
    await world.clock.advance(2 * MINUTE)
    expect(world.sent()).toHaveLength(0)
    await world.clock.advance(MINUTE)
    expect(world.sent()).toHaveLength(1)
    expect(budgetLine(await world.draw(WIDE))).toContain('Fable ▀▀▀▀▀▀ 41%')
  })

  test('in an hour, one request every 5 minutes', async ($, on) => {
    const world = installWorld($, on, { now: NOW, answer: usageWithFable(39, RESETS) })
    await world.draw(WIDE)
    await world.clock.advance(60 * MINUTE - 1)
    expect(world.sent()).toHaveLength(12)
  })

  test('without a credential no request is sent, and nothing is drawn or warned', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    world.authorize(null)
    await world.draw(WIDE)
    await world.clock.advance(MINUTE)
    expect(world.sent()).toHaveLength(0)
    const shown = await world.draw(WIDE)
    expect(plain(shown)).not.toContain('Fable')
    expect(plain(shown)).not.toContain('usage.limits')
  })

  for (const [name, answer] of [
    ['refused', 'refuse'],
    ['answered 500', response({ limits: [] }, 500)],
    ['answered 200 with a body that is not JSON', response('<html>')],
    ['answered 200 without a limits array', response({ error: 'x' })],
  ] as const) {
    test(`a request ${name} keeps the last result, which turns stale, with no warning`, async ($, on) => {
      const kept = { at: NOW - 6 * MINUTE, fable: { percent: 39, resetsAt: RESETS } }
      const world = installWorld($, on, { now: NOW, store: { usage: kept }, answer })
      await world.draw(WIDE)
      await world.clock.settle()
      expect(world.sent()).toHaveLength(1)
      expect(budgetLine(await world.draw(WIDE))).toMatch(/Fable ▀▀▀▀▀▀ 39% 5d21h$/)
      await world.clock.advance(4 * MINUTE)
      expect(world.sent().length).toBeGreaterThan(1)
      const shown = await world.draw(WIDE)
      expect(budgetLine(shown)).toMatch(/Fable ▀▀▀▀▀▀ 39%\? 5d20h$/)
      expect(plain(shown)).not.toContain('usage.limits')
    })
  }

  test('a stored value of another shape counts as no result', async ($, on) => {
    const world = installWorld($, on, { now: NOW, store: { usage: { percent: 39 } }, answer: usageWithFable(39, RESETS) })
    expect(budgetLine(await world.draw(WIDE))).not.toContain('Fable')
    await world.clock.settle()
    expect(world.sent()).toHaveLength(1)
  })
})

describe('warning', () => {
  test('a response without the Fable element adds its words to the command warning row', async ($, on) => {
    const world = installWorld($, on, { now: NOW, answer: response({ limits: [{ kind: 'weekly', percent: 58 }] }) })
    await world.draw(WIDE)
    await world.clock.settle()
    const rows = plain(await world.draw(WIDE)).replace(/\n$/, '').split('\n')
    expect(rows).toHaveLength(4)
    expect(rows[3]).toBe('❗ cost.total_cost_usd usage.limits.Fable')
  })
})

describe('redrawing the countdown', () => {
  test('6m, then 4m59s 101 seconds later and 4m58s a second after, the command not run again', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    expect(loadLine(await world.draw(WIDE))).toContain('warm 6m/1h')
    await world.clock.advance(101_000)
    expect(loadLine(world.shown())).toContain('warm 4m59s/1h')
    // Once for the allowance the first request brought, once at 5m, once at 4m59s.
    expect(world.redraws()).toBe(3)
    await world.clock.advance(1_000)
    expect(loadLine(world.shown())).toContain('warm 4m58s/1h')
    expect(world.redraws()).toBe(4)
  })

  test('no drawing is asked for while the line shows 46m', async ($, on) => {
    const world = installWorld($, on, { now: (EXP - 2_790) * 1000 })
    expect(plain(await world.draw(cacheLine(EXP)))).toBe('warm 46m')
    for (let i = 0; i < 30; i++) await world.clock.advance(1_000)
    expect(world.redraws()).toBe(0)
    await world.clock.advance(1)
    expect(world.redraws()).toBe(1)
    expect(plain(world.shown())).toBe('warm 45m')
  })

  test('once the time has passed it shows now and asks for nothing more', async ($, on) => {
    const world = installWorld($, on, { now: (EXP - 2) * 1000 })
    await world.draw(cacheLine(EXP))
    await world.clock.advance(3_000)
    expect(plain(world.shown())).toBe('warm now')
    const asked = world.redraws()
    await world.clock.advance(10 * MINUTE)
    expect(world.redraws()).toBe(asked)
  })

  test('with minutes only, a second that changes nothing is not drawn', async ($, on) => {
    // A result kept a minute ago: no request changes the text meanwhile.
    const kept = { at: (EXP - 359) * 1000, fable: { percent: 39, resetsAt: RESETS } }
    const world = installWorld($, on, { now: (EXP - 299) * 1000, store: { usage: kept } })
    expect(loadLine(await world.draw(WIDE, 70))).toContain('warm 4m/1h')
    await world.clock.advance(59_000)
    expect(world.redraws()).toBe(0)
    await world.clock.advance(1_000)
    expect(world.redraws()).toBe(1)
    expect(loadLine(world.shown())).toContain('warm 3m/1h')
  })

  test('without a cache marker on screen, only a new allowance asks for a drawing', async ($, on) => {
    const world = installWorld($, on, { now: NOW })
    await world.draw(`\x1b[2m★\x1b[0m  Opus${SLOT}`)
    await world.clock.advance(1_000)
    // The first request's allowance is shown without waiting for the command to run again.
    expect(world.redraws()).toBe(1)
    expect(world.shown()).toContain('Fable')
    await world.clock.advance(4 * MINUTE)
    expect(world.redraws()).toBe(1)
  })

  test('a cache marker no longer on screen stops the redraws', async ($, on) => {
    const world = installWorld($, on, { now: (EXP - 100) * 1000 })
    await world.draw(cacheLine(EXP))
    await world.draw('\x1b[2mcold\x1b[0m')
    await world.clock.advance(10_000)
    expect(world.redraws()).toBe(0)
  })
})
