import { describe, expect, test } from 'claude-code/testing'
import { cellWidth, cutToCells, padEnd, padStart } from '../hooks/model/cells'

describe('cell width', () => {
  test('ASCII and the glyphs the row draws take one cell each', () => {
    expect(cellWidth('Review storage module')).toBe(21)
    expect(cellWidth('│·…▏▎▍▌▋▊▉█')).toBe(11)
  })

  test('kana, kanji and full-width forms take two cells', () => {
    expect(cellWidth('ストレージを確認')).toBe(16)
    expect(cellWidth('、。')).toBe(4)
    expect(cellWidth('ＡＢ')).toBe(4)
  })

  test('halfwidth katakana take one cell, combining marks none', () => {
    expect(cellWidth('ｶﾀｶﾅ')).toBe(4)
    expect(cellWidth('é')).toBe(1)
  })

  test('a character outside the basic plane is counted once', () => {
    expect(cellWidth('𠀋')).toBe(2)
    expect(cellWidth('😀')).toBe(2)
  })
})

describe('cutting and padding', () => {
  test('text that fits is unchanged; text that does not ends in … and is no wider than the width', () => {
    expect(cutToCells('Fix wrap', 8)).toBe('Fix wrap')
    expect(cutToCells('Find every caller of wrapToCells', 30)).toBe('Find every caller of wrapToCe…')
    for (let width = 0; width <= 10; width++) expect(cellWidth(cutToCells('ストレージを確認', width))).toBeLessThanOrEqual(width)
  })

  test('a cut never splits a wide character', () => {
    expect(cutToCells('ストレージ', 4)).toBe('ス…')
    expect(cutToCells('ストレージ', 5)).toBe('スト…')
  })

  test('padding counts cells, and never goes negative', () => {
    expect(padEnd('確認', 6)).toBe('確認  ')
    expect(padStart('確認', 6)).toBe('  確認')
    expect(padEnd('long text', 3)).toBe('long text')
    expect(padStart('long text', 3)).toBe('long text')
  })
})
