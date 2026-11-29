import { describe, expect, test } from 'claude-code/testing'
import { fableSegment } from '../hooks/model/fable'
import { WIDE } from './fixtures'

const NOW = 1_795_960_950_000
/** 5 days and 21 hours from now. */
const RESETS = NOW + (5 * 86_400 + 21 * 3_600) * 1000

const SEP = ' \x1b[2m│\x1b[0m '
const ALERT_ELAPSED = '\x1b[38;2;220;60;60;48;2;40;80;130m▀'
const ALERT_TRACK = '\x1b[38;2;220;60;60;48;2;55;55;55m▀'
const TRACK = '\x1b[38;2;55;55;55;48;2;55;55;55m▀'

const draw = (percent: number, fields: Partial<Parameters<typeof fableSegment>[1]> = {}) =>
  fableSegment({ percent, resetsAt: RESETS }, { nowMs: NOW, colour: true, stale: false, withTime: true, ...fields })

describe('the Fable segment', () => {
  test('drawn as the 7d segment: dim label, rate meter, level colour, dim time', () => {
    // 39 % used, 16 % of the week elapsed: 2 used cells ahead of the clock, 1 elapsed cell.
    const meter = `${ALERT_ELAPSED}${ALERT_TRACK}${TRACK.repeat(4)}\x1b[0m`
    expect(draw(39)).toBe(`${SEP}\x1b[2mFable\x1b[0m ${meter} \x1b[38;2;140;194;74m39%\x1b[0m \x1b[2m5d21h\x1b[0m`)
  })

  test('byte for byte the command 7d segment, with the label changed', () => {
    const budget = WIDE.split('\n')[1]!
    const sevenDay = budget.slice(budget.indexOf('\x1b[2m7d'), budget.indexOf('\x1b]7777;'))
    const drawn = fableSegment({ percent: 58, resetsAt: NOW - 1 }, { nowMs: NOW, colour: true, stale: false, withTime: true })
    expect(drawn).toBe(SEP + sevenDay.replace('7d', 'Fable'))
  })

  test('a stale result dims the percentage and follows it with ?', () => {
    expect(draw(39, { stale: true })).toContain(' \x1b[2m39%?\x1b[0m \x1b[2m5d21h\x1b[0m')
  })

  test('without the time to the reset', () => {
    expect(draw(39, { withTime: false })).toMatch(/\x1b\[38;2;140;194;74m39%\x1b\[0m$/)
  })

  test('the percentage warns from 60 and is bold alert from 80', () => {
    expect(draw(60)).toContain(' \x1b[38;2;220;200;60m60%\x1b[0m')
    expect(draw(80)).toContain(' \x1b[1;38;2;220;60;60m80%\x1b[0m')
  })

  test('used cells round half to even, at least one above zero', () => {
    // A used cell is one whose foreground is not the track's.
    const used = (s: string) => s.match(/\x1b\[(?!38;2;55;55;55;)[0-9;]*m▀/g)?.length ?? 0
    expect(used(draw(75))).toBe(4)
    expect(used(draw(25))).toBe(2)
    expect(used(draw(0.4))).toBe(1)
  })

  test('the meter is coloured by pace: behind the clock is OK', () => {
    // 10 % used, 16 % elapsed.
    expect(draw(10)).toContain('\x1b[38;2;140;194;74;48;2;40;80;130m▀')
    // 18 % used: within 5 of the clock.
    expect(draw(18)).toContain('\x1b[38;2;220;200;60;48;2;40;80;130m▀')
  })

  test('with colour off: no codes and no meter', () => {
    expect(draw(39, { colour: false })).toBe(' │ Fable 39% 5d21h')
    expect(draw(39, { colour: false, stale: true, withTime: false })).toBe(' │ Fable 39%?')
  })
})
