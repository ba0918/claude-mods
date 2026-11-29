import { describe, expect, test } from 'claude-code/testing'
import { effortOf, elapsedText, levelOf, modelName, percentOf, tokenText } from '../hooks/model/figures'

describe('model name', () => {
  test('a model id reads as its name: claude- and the date gone, the family capitalised, hyphens as dots', () => {
    expect(modelName('claude-haiku-4-5-20251001')).toBe('Haiku 4.5')
    expect(modelName('claude-opus-5')).toBe('Opus 5')
    expect(modelName('claude-sonnet-5')).toBe('Sonnet 5')
    expect(modelName('claude-fable-5-1')).toBe('Fable 5.1')
    expect(modelName('claude-sonnet-5-5')).toBe('Sonnet 5.5')
  })

  test('a trailing [1m] becomes 1M, with or without a date before it', () => {
    expect(modelName('claude-opus-5[1m]')).toBe('Opus 5 1M')
    expect(modelName('claude-sonnet-4-5-20250929[1m]')).toBe('Sonnet 4.5 1M')
  })

  test('an id that does not start with claude- is shown as it is', () => {
    expect(modelName('gpt-5')).toBe('gpt-5')
    expect(modelName('')).toBe('')
    expect(modelName('something-else')).toBe('something-else')
  })
})

describe('effort', () => {
  test("the agent's own effort comes first", () => {
    expect(effortOf({ effort: 'high', lastRequest: { at: 0, model: 'm', effort: 'low' } })).toBe('high')
  })

  test('without one, the effort of the last request', () => {
    expect(effortOf({ lastRequest: { at: 0, model: 'm', effort: 'medium' } })).toBe('medium')
  })

  test('a number is shown as written', () => {
    expect(effortOf({ effort: 3 })).toBe('3')
  })

  test('with neither there is none', () => {
    expect(effortOf({})).toBeUndefined()
    expect(effortOf({ lastRequest: { at: 0, model: 'm' } })).toBeUndefined()
  })
})

describe('token count', () => {
  test('below 1,000 as it is, K from 1,000, M from 1,000,000, one decimal', () => {
    expect(tokenText(999)).toBe('999')
    expect(tokenText(1000)).toBe('1.0K')
    expect(tokenText(39_500)).toBe('39.5K')
    expect(tokenText(44_756)).toBe('44.8K')
    expect(tokenText(1_000_000)).toBe('1.0M')
    expect(tokenText(1_234_567)).toBe('1.2M')
  })

  test('nothing while it is 0', () => {
    expect(tokenText(0)).toBe('')
  })
})

describe('percentage', () => {
  test('tokens over the window, without decimals, between 0 and 100', () => {
    expect(percentOf(44_756, 1_000_000)).toBe(4)
    expect(percentOf(0, 200_000)).toBe(0)
    expect(percentOf(250_000, 200_000)).toBe(100)
  })

  test('no window, no percentage', () => {
    expect(percentOf(44_756, undefined)).toBeUndefined()
    expect(percentOf(44_756, 0)).toBeUndefined()
  })
})

describe('gauge level', () => {
  test('green below 50, yellow from 50, red from 80', () => {
    expect(levelOf(0)).toBe('ok')
    expect(levelOf(49)).toBe('ok')
    expect(levelOf(50)).toBe('warn')
    expect(levelOf(79)).toBe('warn')
    expect(levelOf(80)).toBe('alert')
    expect(levelOf(100)).toBe('alert')
  })
})

describe('elapsed time', () => {
  test('seconds below a minute', () => {
    expect(elapsedText(0)).toBe('0s')
    expect(elapsedText(11_999)).toBe('11s')
    expect(elapsedText(59_000)).toBe('59s')
  })

  test('minutes and two-digit seconds below an hour', () => {
    expect(elapsedText(65_000)).toBe('1m 05s')
    expect(elapsedText(860_000)).toBe('14m 20s')
    expect(elapsedText(3_599_000)).toBe('59m 59s')
  })

  test('hours and two-digit minutes from an hour', () => {
    expect(elapsedText(3_720_000)).toBe('1h 02m')
    expect(elapsedText(25 * 3_600_000)).toBe('25h 00m')
  })

  test('a start after now reads as 0s', () => {
    expect(elapsedText(-5000)).toBe('0s')
  })
})
