import { describe, expect, test } from 'claude-code/testing'
import { rewrite } from '../hooks/model/status'
import type { Kept } from '../hooks/model/usage'
import { displayWidth } from '../hooks/model/width'
import { CUT, WIDE } from './fixtures'

const M = '\x1b]7777;claude-statusline/1;'
const SLOT = `${M}slot=fable\x07`
const WARN_ROW = `${M}row=warn\x07`
const END = `${M}end\x07`
const open = (exp: number | string) => `${M}cache-exp=${exp}\x07`

/** The cache expiry in the fixtures, and a time 400 seconds before it. */
const EXP = 1_795_961_314
const NOW = (EXP - 400) * 1000
const RESETS = NOW + (5 * 86_400 + 21 * 3_600) * 1000
const fresh: Kept = { at: NOW - 2 * 60_000, fable: { percent: 39, resetsAt: RESETS } }
const none: Kept = { at: NOW - 60_000, fable: null }

const view = (fields: Partial<Parameters<typeof rewrite>[1]> = {}) => ({ nowMs: NOW, columns: 156, kept: undefined, ...fields })
const SGR = /\x1b\[[0-9;]*m/g
const plain = (text: string) => text.replace(SGR, '').replace(/\x1b\]7777;[^\x07]*\x07/g, '')
const lines = (text: string) => text.replace(/\n$/, '').split('\n')

describe('when the mod acts', () => {
  test('a text without a marker is passed on unchanged', () => {
    const text = '📁 \x1b[97mwork\x1b[0m\n★  Opus\n'
    expect(rewrite(text, view({ kept: none })).text).toBe(text)
    expect(rewrite('', view({ kept: none })).text).toBe('')
  })

  test('a marker of another version is passed on as it is', () => {
    const text = `a \x1b[92m\x1b]7777;claude-statusline/2;cache-exp=${EXP}\x07${'6m'}\x1b]7777;claude-statusline/2;end\x07\x1b[0m\n★  Opus\x1b]7777;claude-statusline/2;slot=fable\x07`
    const result = rewrite(text, view({ kept: none }))
    expect(result.text).toBe(text)
    expect(result.hasSlot).toBe(false)
  })

  test('without SGR in the text, what the mod inserts has no colour and no meter', () => {
    const text = `★  Opus${SLOT}\nwarm ${open(EXP - 300)}2m${END}`
    const result = rewrite(text, view({ kept: fresh }))
    expect(result.text).not.toContain('\x1b[')
    expect(plain(result.text)).toBe('★  Opus │ Fable 39% 5d21h\nwarm 1m40s')
    expect(plain(rewrite(text, view({ kept: none })).text)).toBe('★  Opus\nwarm 1m40s\n❗ usage.limits.Fable')
  })
})

describe('which markers are accepted', () => {
  test('a cache marker of 1 to 12 digits, closed on the same line with no escape between', () => {
    expect(rewrite(`warm ${open(EXP)}x${END}`, view()).text).toBe(`warm ${open(EXP)}6m${END}`)
    expect(rewrite(`${open(9)}x${END}`, view()).text).toBe(`${open(9)}now${END}`)
  })

  test('any other cache marker is passed on as it is', () => {
    for (const text of [
      `${open('1234567890123')}x${END}`,
      `${open('')}x${END}`,
      `${open(`${EXP}a`)}x${END}`,
      `${open(` ${EXP}`)}x${END}`,
      `${open(EXP)}x\n${END}`,
      `${open(EXP)}\x1b[2mx${END}`,
      `${open(EXP)}x`,
    ]) {
      expect(rewrite(text, view()).text).toBe(text)
    }
  })

  test('text between the halves is never drawn', () => {
    const text = `${open(EXP)}secret${END}`
    expect(rewrite(text, view()).text).not.toContain('secret')
  })

  test('a slot marker in the middle of a line gets nothing; the one ending the budget line does', () => {
    const text = `📁 x │ 🌿 \x1b[92mmy${SLOT}branch\x1b[0m\n\x1b[38;2;140;194;74m★\x1b[0m  Opus${SLOT}`
    const out = lines(rewrite(text, view({ kept: fresh })).text)
    expect(out[0]).toBe(lines(text)[0])
    expect(plain(out[1]!)).toBe('★  Opus │ Fable ▀▀▀▀▀▀ 39% 5d21h')
  })

  test('only the first line ending with a slot marker is used', () => {
    const text = `\x1b[2ma\x1b[0m${SLOT}\nb${SLOT}`
    const out = lines(rewrite(text, view({ kept: fresh })).text)
    expect(plain(out[0]!)).toContain('Fable')
    expect(out[1]).toBe(`b${SLOT}`)
  })

  test('a warning-row marker that is not the first thing on the last line is not the row', () => {
    const text = `\x1b[2ma\x1b[0m${SLOT}\nx${WARN_ROW}\x1b[93m❗ cost\x1b[0m`
    const out = lines(rewrite(text, view({ kept: none })).text)
    expect(out).toHaveLength(3)
    expect(out[1]).toBe(`x${WARN_ROW}\x1b[93m❗ cost\x1b[0m`)
    expect(out[2]).toBe('\x1b[93m❗ usage.limits.Fable\x1b[0m')
  })

  test('the slot marker is reported only when accepted', () => {
    expect(rewrite(WIDE, view()).hasSlot).toBe(true)
    expect(rewrite(CUT, view()).hasSlot).toBe(false)
  })
})

describe('cache countdown', () => {
  test('400 seconds ahead is 6m, in the colours around it', () => {
    const out = rewrite(WIDE, view()).text
    expect(out).toContain(`\x1b[92m${open(EXP)}6m${END}\x1b[0m`)
  })

  test('below 300 seconds with seconds, which the 156-column row has room for', () => {
    const out = rewrite(WIDE, view({ nowMs: (EXP - 299) * 1000 })).text
    expect(out).toContain(`${open(EXP)}4m59s${END}`)
  })

  test('minutes only when the load line with seconds is wider than columns', () => {
    // The load line is 68 cells with `6m`; `4m59s` makes it 71.
    const at = (columns: number) => lines(rewrite(WIDE, view({ nowMs: (EXP - 299) * 1000, columns })).text)[2]!
    expect(displayWidth(at(71))).toBe(71)
    expect(at(71)).toContain('4m59s')
    expect(at(70)).toContain(`${open(EXP)}4m${END}`)
    expect(displayWidth(at(70))).toBe(68)
  })

  test('the minutes-only form below a minute is seconds, as the command writes it', () => {
    const at = lines(rewrite(WIDE, view({ nowMs: (EXP - 42) * 1000, columns: 10 })).text)[2]!
    expect(at).toContain(`${open(EXP)}42s${END}`)
  })

  test('after the epoch second it is now', () => {
    expect(rewrite(WIDE, view({ nowMs: EXP * 1000 + 5_000 })).text).toContain(`${open(EXP)}now${END}`)
  })

  test('the next change: once a minute from 300 seconds, once a second below, none after now', () => {
    const next = (nowMs: number) => rewrite(WIDE, view({ nowMs })).nextChangeAt
    // 400 s ahead shows 6m until 359 s ahead.
    expect(next(NOW)).toBe((EXP - 360) * 1000 + 1)
    // 305 s ahead shows 5m until 299 s ahead.
    expect(next((EXP - 305) * 1000)).toBe((EXP - 300) * 1000 + 1)
    expect(next((EXP - 299) * 1000)).toBe((EXP - 299) * 1000 + 1)
    expect(next((EXP - 1) * 1000)).toBe((EXP - 1) * 1000 + 1)
    expect(next(EXP * 1000 + 1)).toBeUndefined()
  })

  test('no change is waited for without a cache marker', () => {
    expect(rewrite(`★  Opus${SLOT}`, view()).nextChangeAt).toBeUndefined()
  })
})

describe('Fable allowance', () => {
  test('inserted after the 7d segment, the slot marker replaced', () => {
    const budget = lines(rewrite(WIDE, view({ kept: fresh })).text)[1]!
    expect(budget).not.toContain(SLOT)
    expect(plain(budget)).toBe('★  Opus 5 1M · high │ 5h ▀▀▀▀▀▀ 5% now │ 7d ▀▀▀▀▀▀ 58% now │ Fable ▀▀▀▀▀▀ 39% 5d21h')
  })

  test('11 minutes old it is stale: 39%? dimmed', () => {
    const stale: Kept = { ...fresh, at: NOW - 11 * 60_000 }
    const budget = lines(rewrite(WIDE, view({ kept: stale })).text)[1]!
    expect(budget).toContain(' \x1b[2m39%?\x1b[0m \x1b[2m5d21h\x1b[0m')
  })

  test('the time is left out when the line is wider than columns, then the allowance', () => {
    // The budget line is 74 cells; with the allowance 106, without its time 100.
    const at = (columns: number) => plain(lines(rewrite(WIDE, view({ kept: fresh, columns })).text)[1]!)
    expect(at(106)).toMatch(/ │ Fable ▀▀▀▀▀▀ 39% 5d21h$/)
    expect(at(105)).toMatch(/ │ Fable ▀▀▀▀▀▀ 39%$/)
    expect(at(100)).toMatch(/ │ Fable ▀▀▀▀▀▀ 39%$/)
    expect(at(99)).toMatch(/ 58% now$/)
  })

  test('nothing is drawn with no allowance kept, nor without a slot marker', () => {
    expect(lines(rewrite(WIDE, view()).text)[1]).toBe(lines(WIDE)[1])
    expect(lines(rewrite(CUT, view({ kept: fresh })).text)[1]).toBe(lines(CUT)[1])
  })
})

describe('warning', () => {
  test('appended to the command warning row, in its yellow', () => {
    const out = lines(rewrite(WIDE, view({ kept: none })).text)
    expect(out).toHaveLength(4)
    expect(out[3]).toBe(`${WARN_ROW}\x1b[93m❗ cost.total_cost_usd\x1b[0m \x1b[93musage.limits.Fable\x1b[0m`)
    expect(plain(out[3]!)).toBe('❗ cost.total_cost_usd usage.limits.Fable')
  })

  test('a line added under three lines when the command printed no warning row', () => {
    const three = WIDE.split('\n').slice(0, 3).join('\n') + '\n'
    const out = rewrite(three, view({ kept: none })).text
    expect(lines(out)).toHaveLength(4)
    expect(lines(out)[3]).toBe('\x1b[93m❗ usage.limits.Fable\x1b[0m')
    expect(out.endsWith('\n')).toBe(true)
  })

  test('the same without a final newline', () => {
    const out = rewrite(WIDE.replace(/\n$/, ''), view({ kept: none })).text
    expect(out.endsWith('usage.limits.Fable\x1b[0m')).toBe(true)
    expect(out.split('\n')).toHaveLength(4)
  })

  test('none with the allowance in the response, or no result kept', () => {
    expect(rewrite(WIDE, view({ kept: fresh })).text).not.toContain('usage.limits')
    expect(rewrite(WIDE, view()).text).not.toContain('usage.limits')
  })

  test('none on a text whose markers are not accepted', () => {
    const text = `a${SLOT}b\n${open('x')}c${END}`
    expect(rewrite(text, view({ kept: none })).text).toBe(text)
  })
})
