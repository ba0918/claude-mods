import { describe, expect, test } from 'claude-code/testing'
import { displayWidth } from '../hooks/model/width'
import { WIDE } from './fixtures'

describe('display width, counted as the command counts it', () => {
  test('a plain character is one cell', () => {
    expect(displayWidth('main')).toBe(4)
  })

  test('SGR sequences take no cell', () => {
    expect(displayWidth('\x1b[92mmain\x1b[0m')).toBe(4)
    expect(displayWidth('\x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[0m')).toBe(2)
  })

  test('wide, fullwidth and ambiguous characters are two cells', () => {
    expect(displayWidth('📁')).toBe(2)
    expect(displayWidth('│')).toBe(2)
    expect(displayWidth('日本語')).toBe(6)
    expect(displayWidth('★·…▀')).toBe(8)
  })

  test('a marker of any version takes no cell', () => {
    expect(displayWidth('a\x1b]7777;claude-statusline/1;slot=fable\x07b')).toBe(2)
    expect(displayWidth('a\x1b]7777;claude-statusline/2;slot=fable\x07b')).toBe(2)
  })

  test('the lines the command printed for 160 columns', () => {
    const lines = WIDE.split('\n').slice(0, 4)
    expect(lines.map(displayWidth)).toEqual([43, 74, 68, 22])
  })
})
