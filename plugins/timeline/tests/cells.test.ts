import { describe, expect, test } from 'claude-code/testing'
import { GAP, alignRight, cellWidth, cutToCells, roomLeft, wrapToCells } from '../hooks/view/cells'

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

  test('wide emoji outside the CJK blocks take two cells', () => {
    expect(cellWidth('\u{1F680}\u{2705}\u{231A}\u{2B50}\u{274C}')).toBe(10)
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

describe('wrapping to a width', () => {
  test('text is wrapped at spaces, each line no wider than the width, and nothing is lost', () => {
    const lines = wrapToCells('Approved in review and merged. 224 tests pass on main.', 20)
    expect(lines).toEqual(['Approved in review', 'and merged. 224', 'tests pass on main.'])
  })

  test('the first line can be given its own width', () => {
    expect(wrapToCells('one two three four', 10, 4)).toEqual(['one', 'two three', 'four'])
  })

  test('a word longer than the width is broken, and a wide character is never split', () => {
    expect(wrapToCells('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij'])
    const lines = wrapToCells('トークンの有効期限が切れた', 5)
    for (const line of lines) expect(cellWidth(line)).toBeLessThanOrEqual(5)
    expect(lines.join('')).toBe('トークンの有効期限が切れた')
  })

  test('text of wide characters is broken between them, so a space in it does not leave a short line', () => {
    const lines = wrapToCells('「リフレッシュ API を作る」が完了した。有効期限は15分に決まった。', 30)
    expect(lines).toEqual(['「リフレッシュ API を作る」が', '完了した。有効期限は15分に決ま', 'った。'])
    for (const line of lines) expect(cellWidth(line)).toBeLessThanOrEqual(30)
  })

  test('a line break in the text starts a new line, and empty text is no line', () => {
    expect(wrapToCells('first\nsecond', 20)).toEqual(['first', 'second'])
    expect(wrapToCells('', 20)).toEqual([])
  })

  test('the indentation of a line after a line break is kept; the spaces at a wrap point are dropped', () => {
    expect(wrapToCells('List:\n  - one\n  - two', 20)).toEqual(['List:', '  - one', '  - two'])
    expect(wrapToCells('aaa   bbb', 4)).toEqual(['aaa', 'bbb'])
  })
})
