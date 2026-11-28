import { describe, expect, test } from 'claude-code/testing'
import { GAP, alignRight, cellWidth, cutSegments, cutToCells, roomLeft } from '../hooks/view/cells'

describe('cell width', () => {
  test('ASCII and the glyphs the views draw take one cell each', () => {
    expect(cellWidth('Retry on expiry')).toBe(15)
    expect(cellWidth('✓▶·‖×●❯━─▌▸▾→…!?')).toBe(16)
  })

  test('kana, kanji, the long-vowel mark, Japanese punctuation and the ideographic space take two cells', () => {
    expect(cellWidth('トークン更新')).toBe(12)
    expect(cellWidth('ひらがなー')).toBe(10)
    expect(cellWidth('、。「」（）')).toBe(12)
    expect(cellWidth('　')).toBe(2)
    expect(cellWidth('ＡＢ')).toBe(4)
  })

  test('halfwidth katakana take one cell, combining marks none', () => {
    expect(cellWidth('ｶﾀｶﾅ')).toBe(4)
    expect(cellWidth('é')).toBe(1)
  })

  test('a character outside the basic plane is counted once, not per UTF-16 unit', () => {
    expect(cellWidth('𠀋')).toBe(2)
    expect(cellWidth('😀')).toBe(2)
  })
})

describe('cutting to a width', () => {
  test('a string that fits is returned unchanged', () => {
    expect(cutToCells('Auth', 4)).toBe('Auth')
    expect(cutToCells('認証', 4)).toBe('認証')
  })

  test('a string that does not fit ends with an ellipsis and is no wider than the width', () => {
    expect(cutToCells('Retry on expiry', 6)).toBe('Retry…')
    for (let width = 0; width <= 12; width++) {
      const cut = cutToCells('トークンの更新処理', width)
      expect(cellWidth(cut)).toBeLessThanOrEqual(width)
      if (width > 0) expect(cut.endsWith('…')).toBe(true)
    }
  })

  test('a cut never splits a wide character', () => {
    expect(cutToCells('トークン', 4)).toBe('ト…')
    expect(cutToCells('トークン', 5)).toBe('トー…')
  })

  test('widths of zero and one leave nothing and the ellipsis alone', () => {
    expect(cutToCells('Auth', 0)).toBe('')
    expect(cutToCells('Auth', 1)).toBe('…')
    expect(cutToCells('', 0)).toBe('')
  })
})

describe('columns', () => {
  test('a right-aligned text ends at the column edge and takes the whole column', () => {
    expect(alignRight('2/3', 9)).toBe('      2/3')
    expect(cellWidth(alignRight('完了', 9))).toBe(9)
    expect(alignRight('blocked', 3)).toBe('blocked')
  })

  test('the room left for a cut text keeps a gap before the right column, and never falls below one cell', () => {
    expect(roomLeft(58, 10, 0)).toBe(48)
    expect(roomLeft(58, 10, 9)).toBe(58 - 10 - 9 - GAP)
    expect(roomLeft(10, 10, 9)).toBe(1)
  })
})

describe('cutting parts of one line', () => {
  test('parts that fit are returned unchanged', () => {
    expect(cutSegments(['▶ ', 'Retry', '   Auth'], 20)).toEqual(['▶ ', 'Retry', '   Auth'])
  })

  test('the line is cut where the width ends: the part there ends with an ellipsis and the later parts are empty', () => {
    expect(cutSegments(['▶ ', 'Retry on expiry', '   Auth overhaul'], 10)).toEqual(['▶ ', 'Retry o…', ''])
    expect(cutSegments(['▶ ', 'トークン', '   Auth'], 7)).toEqual(['▶ ', 'トー…', ''])
  })
})
