import { describe, expect, test } from 'claude-code/testing'
import { countdown, percentage, secondsTo, timeTo } from '../hooks/model/numbers'

describe('time to an epoch second, as the command writes it', () => {
  test('seconds, minutes, hours and days', () => {
    expect(timeTo(59)).toBe('59s')
    expect(timeTo(2_760)).toBe('46m')
    expect(timeTo(3_661)).toBe('1h01m')
    expect(timeTo(3_900)).toBe('1h05m')
    expect(timeTo(295_000)).toBe('3d09h')
  })

  test('at zero seconds or less it is now', () => {
    expect(timeTo(0)).toBe('now')
    expect(timeTo(-5)).toBe('now')
  })

  test('whole seconds are truncated toward zero from the fraction of now', () => {
    expect(secondsTo(1_000, 999_500)).toBe(0)
    expect(secondsTo(1_000, 999_000)).toBe(1)
    expect(secondsTo(1_000, 1_000_400)).toBe(0)
    expect(secondsTo(1_000, 1_001_500)).toBe(-1)
  })
})

describe('the cache countdown', () => {
  test('at 300 seconds or more it is the command form', () => {
    expect(countdown(400)).toBe('6m')
    expect(countdown(300)).toBe('5m')
    expect(countdown(3_900)).toBe('1h05m')
  })

  test('below 300 seconds it has two-digit seconds after the minutes', () => {
    expect(countdown(299)).toBe('4m59s')
    expect(countdown(298)).toBe('4m58s')
    expect(countdown(62)).toBe('1m02s')
    expect(countdown(60)).toBe('1m00s')
  })

  test('below a minute it is seconds alone, and at zero or less now', () => {
    expect(countdown(59)).toBe('59s')
    expect(countdown(42)).toBe('42s')
    expect(countdown(0)).toBe('now')
    expect(countdown(-3)).toBe('now')
  })
})

describe('percentage', () => {
  test('no decimals, ties to even', () => {
    expect(percentage(57.5)).toBe('58%')
    expect(percentage(58.5)).toBe('58%')
    expect(percentage(39)).toBe('39%')
    expect(percentage(39.4)).toBe('39%')
    expect(percentage(39.6)).toBe('40%')
  })
})
