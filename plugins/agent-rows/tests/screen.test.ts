import { describe, expect, test } from 'claude-code/testing'
import { keepListed, onScreen, readElapsed } from '../hooks/model/screen'
import { START, agent } from './world'

describe('agents on screen', () => {
  test('listed with a row, started by the main conversation, not completed', () => {
    const agents = [
      agent('shown'),
      agent('waiting', { status: 'waiting', taskStatus: 'completed' }),
      agent('done', { status: 'completed', taskStatus: 'completed' }),
      agent('nested', { parentId: 'shown' }),
      agent('rowless'),
    ]
    expect(onScreen(agents, ['shown', 'waiting', 'done', 'nested']).map(a => a.id)).toEqual(['shown', 'waiting'])
  })
})

describe('stopwatch', () => {
  test('a stopped agent keeps the time last read while it ran', () => {
    let watch = readElapsed(new Map(), agent('a'), START + 5_000).watch
    const stopped = agent('a', { taskStatus: 'failed' })
    expect(readElapsed(watch, stopped, START + 9_000).ms).toBe(5_000)
    watch = readElapsed(watch, stopped, START + 9_000).watch
    expect(readElapsed(watch, stopped, START + 90_000).ms).toBe(5_000)
  })

  test('an agent no longer listed is forgotten', () => {
    const watch = readElapsed(new Map(), agent('a'), START + 5_000).watch
    expect([...keepListed(watch, [agent('b')]).keys()]).toEqual([])
    expect([...keepListed(watch, [agent('a')]).keys()]).toEqual(['a'])
  })
})
