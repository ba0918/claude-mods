import { describe, expect, test } from 'claude-code/testing'
import { isDue, isStale, readKept, readUsage } from '../hooks/model/usage'

const RESETS = '2026-12-05T09:00:00Z'
const RESETS_MS = Date.parse(RESETS)

const fable = (fields: Record<string, unknown> = {}) => ({
  kind: 'weekly_scoped',
  percent: 39,
  resets_at: RESETS,
  scope: { model: { display_name: 'Fable' } },
  ...fields,
})

const body = (limits: unknown) => JSON.stringify({ limits })

describe('reading the usage response', () => {
  test('the weekly allowance scoped to Fable', () => {
    const limits = [{ kind: 'weekly', percent: 58, resets_at: RESETS }, fable()]
    expect(readUsage(200, body(limits))).toEqual({ fable: { percent: 39, resetsAt: RESETS_MS } })
  })

  test('a response without that element holds none', () => {
    expect(readUsage(200, body([]))).toEqual({ fable: null })
    const other = fable({ scope: { model: { display_name: 'Opus' } } })
    expect(readUsage(200, body([other, fable({ kind: 'daily_scoped' })]))).toEqual({ fable: null })
  })

  test('an element without a number percent or an ISO 8601 resets_at is not the allowance', () => {
    expect(readUsage(200, body([fable({ percent: '39' })]))).toEqual({ fable: null })
    expect(readUsage(200, body([fable({ resets_at: 'next week' })]))).toEqual({ fable: null })
    expect(readUsage(200, body([fable({ resets_at: 1_795_960_000 })]))).toEqual({ fable: null })
  })

  test('a status other than 200 fails', () => {
    expect(readUsage(500, body([fable()]))).toBeUndefined()
    expect(readUsage(204, body([fable()]))).toBeUndefined()
  })

  test('a body that is not JSON with a limits array fails', () => {
    expect(readUsage(200, '<html>')).toBeUndefined()
    expect(readUsage(200, JSON.stringify({ limits: {} }))).toBeUndefined()
    expect(readUsage(200, JSON.stringify([fable()]))).toBeUndefined()
    expect(readUsage(200, 'null')).toBeUndefined()
  })
})

describe('the kept result', () => {
  test('a result as the mod stored it is read back', () => {
    const kept = { at: 1_000, fable: { percent: 39, resetsAt: RESETS_MS } }
    expect(readKept(kept)).toEqual(kept)
    expect(readKept({ at: 1_000, fable: null })).toEqual({ at: 1_000, fable: null })
  })

  test('anything else is no result', () => {
    expect(readKept(undefined)).toBeUndefined()
    expect(readKept('x')).toBeUndefined()
    expect(readKept({ at: '1000', fable: null })).toBeUndefined()
    expect(readKept({ at: 1_000 })).toBeUndefined()
    expect(readKept({ at: 1_000, fable: { percent: '39', resetsAt: RESETS_MS } })).toBeUndefined()
  })

  test('a request is due with no result, or one 5 minutes old or older', () => {
    expect(isDue(undefined, 10_000_000)).toBe(true)
    expect(isDue({ at: 10_000_000 - 300_000, fable: null }, 10_000_000)).toBe(true)
    expect(isDue({ at: 10_000_000 - 299_999, fable: null }, 10_000_000)).toBe(false)
  })

  test('a result 10 minutes old or older is stale', () => {
    expect(isStale({ at: 10_000_000 - 600_000, fable: null }, 10_000_000)).toBe(true)
    expect(isStale({ at: 10_000_000 - 599_999, fable: null }, 10_000_000)).toBe(false)
  })
})
