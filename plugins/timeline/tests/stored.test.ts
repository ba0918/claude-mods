import { describe, expect, test } from 'claude-code/testing'
import { chooseDeletions, isLive, parse, serialize, sessionState } from '../hooks/model/stored'
import type { StoredFile } from '../hooks/model/stored'
import { applyBatch } from '../hooks/model/tasks'
import type { Tree } from '../hooks/model/tasks'

const NOW = 100 * 24 * 60 * 60 * 1000
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

function sampleTree(): Tree {
  const result = applyBatch(
    { id: 'tree-1', title: 'Auth overhaul', description: 'Stop logouts.', createdAt: 10, tasks: [] },
    [{ id: 'g', title: 'G' }, { id: 'a', title: 'A', parent: 'g', done: [1, 3] }],
    20,
  )
  if (result.tree === undefined) throw new Error(result.error)
  return result.tree
}

function file(overrides: Partial<StoredFile> = {}): StoredFile {
  return {
    sessionId: 'other',
    trees: [sampleTree()],
    selected: 'tree-1',
    transcriptPath: '/config/projects/x/other.jsonl',
    transcriptSeen: false,
    cwd: '/work/project',
    lastPromptAt: null,
    state: 'awaiting-input',
    lastWriteAt: NOW - 10 * MINUTE,
    isEnded: false,
    ...overrides,
  }
}

describe('stored file', () => {
  test('serialising and parsing returns the same trees and fields', () => {
    const original = file({ lastPromptAt: 55, transcriptSeen: true, state: 'running' })
    const text = serialize(original).text ?? ''
    expect(parse(text)).toEqual(original)
  })

  test('a text that is not JSON, or not the shape, fails to parse', () => {
    expect(parse('{not json')).toBeUndefined()
    expect(parse('{"trees": 3}')).toBeUndefined()
    expect(parse('[]')).toBeUndefined()
  })

  test('a file over 4 MiB of UTF-8 is reported instead of serialised', () => {
    const big = sampleTree()
    const tasks = Array.from({ length: 500 }, (_, i) => ({ ...big.tasks[1]!, id: `t${i}`, parent: null, details: 'あ'.repeat(4000) }))
    const trees = Array.from({ length: 2 }, (_, i) => ({ ...big, id: `tree-${i}`, tasks }))
    const result = serialize(file({ trees }))
    expect(result.text).toBeUndefined()
    expect(result.error).toBeDefined()
  })
})

describe('live sessions', () => {
  test('an ended file is not live', () => {
    expect(isLive(file({ isEnded: true, lastWriteAt: NOW - MINUTE }), NOW)).toBe(false)
  })

  test('a file whose last write is 3 minutes old is not live; under 3 minutes it is', () => {
    expect(isLive(file({ lastWriteAt: NOW - 3 * MINUTE }), NOW)).toBe(false)
    expect(isLive(file({ lastWriteAt: NOW - 3 * MINUTE + 1 }), NOW)).toBe(true)
  })
})

describe('deleting old files', () => {
  const candidate = (name: string, parsed: StoredFile | undefined, transcriptExists: boolean) => ({ name, parsed, transcriptExists })

  test('a file recorded as seen whose transcript is now absent is chosen; one whose transcript exists is not', () => {
    const seen = file({ transcriptSeen: true })
    expect(chooseDeletions([candidate('gone.json', seen, false), candidate('kept.json', seen, true)], NOW)).toEqual(['gone.json'])
  })

  test('a file never seen is chosen only after 30 days since its last write', () => {
    const old = file({ lastWriteAt: NOW - 30 * DAY - 1 })
    const young = file({ lastWriteAt: NOW - 29 * DAY })
    expect(chooseDeletions([candidate('old.json', old, false), candidate('young.json', young, false)], NOW)).toEqual(['old.json'])
  })

  test('a live file and an unparseable file are never chosen', () => {
    const live = file({ transcriptSeen: true, lastWriteAt: NOW - MINUTE })
    expect(chooseDeletions([candidate('live.json', live, false), candidate('broken.json', undefined, false)], NOW)).toEqual([])
  })
})

describe('session state', () => {
  test('awaiting permission over running over every task done over awaiting input', () => {
    expect(sessionState({ isAwaitingPermission: true, isTurnRunning: true, isTreeDone: true })).toBe('awaiting-permission')
    expect(sessionState({ isAwaitingPermission: false, isTurnRunning: true, isTreeDone: true })).toBe('running')
    expect(sessionState({ isAwaitingPermission: false, isTurnRunning: false, isTreeDone: true })).toBe('all-done')
    expect(sessionState({ isAwaitingPermission: false, isTurnRunning: false, isTreeDone: false })).toBe('awaiting-input')
  })
})
