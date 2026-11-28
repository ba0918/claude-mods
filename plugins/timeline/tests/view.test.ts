import { describe, expect, test } from 'claude-code/testing'
import { barCells, dictionary, percent, sessionIcons, taskIcons, workingFrames } from '../hooks/view/look'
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
  test('the label table is encoded exactly in both languages', () => {
    const rows = (language: 'en' | 'ja') => {
      const d = dictionary(language)
      return [d.status.done, d.status.active, d.status.pending, d.status.blocked, d.status.paused, d.status.retired, d.tasksHeading, d.recent, d.tasksDone, d.nowNote, d.result, d.blockedOn, d.isNew, d.thisSession, d.allSessions, d.others, d.started, d.resumed, d.noteChange, d.sessionState.running, d.sessionState['awaiting-input'], d.sessionState['awaiting-permission'], d.sessionState['all-done'], d.trees]
    }
    expect(rows('en')).toEqual(['done', 'active', 'pending', 'blocked', 'paused', 'retired', 'Tasks', 'Recent', 'tasks done', 'Now', 'Result', 'Blocked on', 'new', 'This session', 'All sessions', 'others', 'started', 'resumed', 'note', 'running', 'awaiting input', 'awaiting permission', 'all done', 'Trees'])
    expect(rows('ja')).toEqual(['完了', '作業中', '未着手', '待ち', '一時停止', '取りやめ', 'タスク', '最近の変更', 'タスク完了', 'いまの状況', '結果', '待っている理由', '新着', 'このセッション', '全セッション', 'ほか', '開始', '再開', 'メモの更新', '実行中', '入力待ち', '許可待ち', '全タスク完了', 'ツリー'])
  })

  test('the report labels are encoded exactly in both languages', () => {
    const rows = (language: 'en' | 'ja') => {
      const d = dictionary(language)
      return [d.reports, d.noActivity, d.reportFailed, d.quarterReport, d.hourReport, d.changes, d.progress, d.openQuestions, d.thingsYouCanDo, d.includedReports]
    }
    expect(rows('en')).toEqual(['Reports', 'no activity', 'report failed', '15 min report', '1 h report', 'changes', 'Progress', 'Open questions', 'Things you can do', 'Included reports'])
    expect(rows('ja')).toEqual(['レポート', '活動なし', 'レポートの作成に失敗', '15分のレポート', '1時間のレポート', '件の変更', '進捗', '未確定事項', '協力できること', '含まれるレポート'])
  })

  test('a gap is as long as it is, without a space: 1h45m, 15m, 1d2h', () => {
    const en = dictionary('en')
    expect([en.span(105 * 60_000), en.span(15 * 60_000), en.span(26 * 60 * 60_000)]).toEqual(['1h45m', '15m', '1d2h'])
    expect(dictionary('ja').span(105 * 60_000)).toBe('1時間45分')
  })

  test('the number of changes reads 3 changes, 1 change, 3件の変更', () => {
    expect(dictionary('en').changeCount(3)).toBe('3 changes')
    expect(dictionary('en').changeCount(1)).toBe('1 change')
    expect(dictionary('ja').changeCount(3)).toBe('3件の変更')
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
    expect(workingFrames).toEqual(['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'])
    const task = Object.values(taskIcons).map(look => look.icon)
    const session = Object.values(sessionIcons).map(look => look.icon)
    expect(new Set(task).size).toBe(task.length)
    expect(new Set(session).size).toBe(session.length)
  })
})
