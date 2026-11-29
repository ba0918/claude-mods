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
    reports: [],
    failed: [],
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

  test('reports and failed periods are kept with the trees', () => {
    const report = { level: 'quarter' as const, start: 0, end: 900_000, summary: { progress: ['Did A.'], uncertainties: [], userActions: ['Approve B.'] }, changes: 2, parts: [], madeAt: 901_000 }
    const original = file({ reports: [report], failed: [{ level: 'hour', start: 0, end: 3_600_000 }] })
    expect(parse(serialize(original).text ?? '')).toEqual(original)
  })

  test('a report with a headline keeps it; one stored before headlines existed still loads; a headline that is not a string fails', () => {
    const base = { level: 'quarter' as const, start: 0, end: 900_000, changes: 2, parts: [], madeAt: 901_000 }
    const headed = { ...base, summary: { headline: 'Did A', progress: ['Did A.'], uncertainties: [], userActions: [] } }
    const older = { ...base, summary: { progress: ['Did A.'], uncertainties: [], userActions: [] } }
    const original = file({ reports: [headed, older] })
    expect(parse(serialize(original).text ?? '')).toEqual(original)
    const wrong = JSON.stringify({ version: 1, ...file(), reports: [{ ...base, summary: { headline: 3, progress: ['A'], uncertainties: [], userActions: [] } }] })
    expect(parse(wrong)).toBeUndefined()
  })

  test('an older file without reports loads with none', () => {
    const { reports: _reports, failed: _failed, ...older } = file()
    const parsed = parse(JSON.stringify({ version: 1, ...older }))
    expect(parsed?.reports).toEqual([])
    expect(parsed?.failed).toEqual([])
  })

  test('a file whose reports are not of the shape fails to parse', () => {
    const text = JSON.stringify({ version: 1, ...file(), reports: [{ level: 'day', start: 0 }] })
    expect(parse(text)).toBeUndefined()
  })

  test('a text that is not JSON, or not the shape, fails to parse', () => {
    expect(parse('{not json')).toBeUndefined()
    expect(parse('{"trees": 3}')).toBeUndefined()
    expect(parse('[]')).toBeUndefined()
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
