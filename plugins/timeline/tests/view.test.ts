import { describe, expect, test } from 'claude-code/testing'
import { barCells, dictionary, percent, sessionIcons, taskIcons } from '../hooks/view/look'
import { applyBatch, measureAll } from '../hooks/model/tasks'

describe('percentages and bars', () => {
  test('a tree at progress 0.9999 shows 99%', () => {
    expect(percent(0.9999, false)).toBe('99%')
    expect(percent(1, true)).toBe('100%')
    expect(percent(0.526, false)).toBe('52%')
  })

  test('a progress of n/100 shows n%', () => {
    expect(percent(29 / 100, false)).toBe('29%')
    expect(percent(57 / 100, false)).toBe('57%')
  })

  test('a tree whose only leaf is pending draws a bar of the remainder only', () => {
    const tree = applyBatch({ id: 't', title: 'T', description: 'D', createdAt: 0, tasks: [] }, [{ id: 'a', title: 'A' }], 1).tree
    const parts = measureAll(tree?.tasks ?? []).get(null)?.parts
    expect(barCells(parts ?? { done: 0, active: 0, blocked: 0, rest: 1 }, 20)).toEqual({ done: 0, active: 0, blocked: 0, rest: 20 })
  })

  test('the cells always sum to the width', () => {
    const cells = barCells({ done: 1 / 3, active: 1 / 3, blocked: 1 / 6, rest: 1 / 6 }, 17)
    expect(cells.done + cells.active + cells.blocked + cells.rest).toBe(17)
  })
})

describe('labels and icons', () => {
  test('ja gives 作業中, 待ち, 経緯, 計画; en gives active, blocked, Trail, Plan', () => {
    const ja = dictionary('ja')
    const en = dictionary('en')
    expect([ja.status.active, ja.status.blocked, ja.trail, ja.plan]).toEqual(['作業中', '待ち', '経緯', '計画'])
    expect([en.status.active, en.status.blocked, en.trail, en.plan]).toEqual(['active', 'blocked', 'Trail', 'Plan'])
  })

  test('the label table is encoded exactly in both languages', () => {
    const rows = (language: 'en' | 'ja') => {
      const d = dictionary(language)
      return [d.status.done, d.status.active, d.status.pending, d.status.blocked, d.status.paused, d.status.retired, d.trail, d.plan, d.isNew, d.thisSession, d.allSessions, d.others]
    }
    expect(rows('en')).toEqual(['done', 'active', 'pending', 'blocked', 'paused', 'retired', 'Trail', 'Plan', 'new', 'This session', 'All sessions', 'others'])
    expect(rows('ja')).toEqual(['完了', '作業中', '未着手', '待ち', '一時停止', '取りやめ', '経緯', '計画', '新着', 'このセッション', '全セッション', 'ほか'])
  })

  test('the icon table is encoded exactly, and no two task icons nor two session icons are equal', () => {
    expect(Object.fromEntries(Object.entries(taskIcons).map(([key, look]) => [key, [look.icon, look.color ?? 'dim', look.bold === true]]))).toEqual({
      done: ['✓', 'success', false],
      active: ['▶', 'suggestion', false],
      pending: ['·', 'dim', false],
      blocked: ['!', 'warning', true],
      paused: ['‖', 'inactive', false],
      retired: ['×', 'dim', false],
    })
    expect(Object.fromEntries(Object.entries(sessionIcons).map(([key, look]) => [key, [look.icon, look.color, look.bold === true]]))).toEqual({
      'awaiting-permission': ['?', 'warning', true],
      'awaiting-input': ['❯', 'suggestion', false],
      running: ['▶', 'suggestion', false],
      'all-done': ['✓', 'success', false],
    })
    const task = Object.values(taskIcons).map(look => look.icon)
    const session = Object.values(sessionIcons).map(look => look.icon)
    expect(new Set(task).size).toBe(task.length)
    expect(new Set(session).size).toBe(session.length)
  })
})
