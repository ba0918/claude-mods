import { describe, expect, test } from 'claude-code/testing'
import { barCounts, sessionList } from '../hooks/model/sessions'
import { serialize } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { applyBatch } from '../hooks/model/tasks'
import type { Tree } from '../hooks/model/tasks'
import { CONFIG_DIR, PROJECT_DIR, installWorld } from './world'

const NOW = 1_700_000_000_000
const MINUTE = 60_000

function tree(at: number): Tree {
  const result = applyBatch({ id: 'tree-1', title: 'Goal', description: 'Why.', createdAt: 0, tasks: [] }, [{ id: 'a', title: 'A', status: 'active' }], at)
  if (result.tree === undefined) throw new Error(result.error)
  return result.tree
}

function file(sessionId: string, overrides: Partial<StoredFile> = {}): StoredFile {
  return {
    sessionId,
    trees: [tree(NOW - 5 * MINUTE)],
    selected: 'tree-1',
    transcriptPath: null,
    transcriptSeen: false,
    cwd: `/work/${sessionId}`,
    lastPromptAt: null,
    state: 'awaiting-input',
    lastWriteAt: NOW - MINUTE,
    isEnded: false,
    ...overrides,
  }
}

describe('session list', () => {
  test('from a running session, one other live session awaiting permission and one ended: two blocks, permission first', () => {
    const own = file('own', { state: 'running' })
    const others = [file('waiting', { state: 'awaiting-permission' }), file('ended', { isEnded: true })]
    const list = sessionList(own, others, NOW)
    expect(list.map(block => [block.sessionId, block.isThisSession])).toEqual([
      ['waiting', false],
      ['own', true],
    ])
    expect(list[0]?.project).toBe('waiting')
  })

  test('order is by state, then the most recently changed first', () => {
    const older = file('older', { trees: [tree(NOW - 30 * MINUTE)] })
    const newer = file('newer', { trees: [tree(NOW - 2 * MINUTE)] })
    const done = file('done', { state: 'all-done' })
    const running = file('running', { state: 'running' })
    expect(sessionList(null, [done, running, older, newer], NOW).map(block => block.sessionId)).toEqual(['newer', 'older', 'running', 'done'])
  })

  test("the bar's counts are of other live sessions only", () => {
    const own = file('own', { state: 'awaiting-permission' })
    const others = [file('p', { state: 'awaiting-permission' }), file('i1'), file('i2'), file('gone', { state: 'awaiting-input', lastWriteAt: NOW - 4 * MINUTE })]
    expect(barCounts(own, others, NOW)).toEqual({ awaitingPermission: 1, awaitingInput: 2 })
  })
})

test('a file added for another session is read after ten seconds', async ($, on) => {
  const world = installWorld(on)
  const read: string[][] = []
  on('state.set', { plugin: 'timeline', key: 'others' }, (_, e, next) => {
    read.push((e.value as readonly StoredFile[]).map(item => item.sessionId))
    return next(e)
  })
  await $.session.start({ cwd: PROJECT_DIR, surface: 'terminal', isInteractive: true })
  const other = file('other', { lastWriteAt: world.clock.now() })
  world.seed(`${CONFIG_DIR}/timeline/sessions/other.json`, serialize(other).text ?? '')
  expect(read.flat()).not.toContain('other')
  await world.clock.advance(10_000)
  expect(read.at(-1)).toEqual(['other'])
})
