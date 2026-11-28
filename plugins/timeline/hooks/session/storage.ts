// The session files on disk: where they are, writing one, deleting old ones.
import type { EngineInterface } from 'claude-code'

import { sessionsFolder } from '../model/places'
import { chooseDeletions, parse, serialize } from '../model/stored'
import type { DeletionCandidate, StoredFile } from '../model/stored'
import { changeBinding, changeRecordValue, getBinding, latestRecord } from '../state'
import type { TimelineRecord } from '../../types'

/**
 * The mod's folder of session files, under the Claude Code configuration
 * directory (`CLAUDE_CONFIG_DIR`, else `~/.claude`); undefined when no home is known.
 */
export async function sessionsDir($: EngineInterface): Promise<string | undefined> {
  const configured = await $.env.get('CLAUDE_CONFIG_DIR')
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
  const base = configured ? configured : home ? `${home.replace(/[\\/]+$/, '')}/.claude` : undefined
  return base === undefined ? undefined : sessionsFolder(base)
}

export function fileName(sessionId: string): string {
  return `${sessionId}.json`
}

/**
 * Writes the bound session's record to its file, creating the file only once
 * the session has a tree.
 *
 * @returns an error text when the record could not be written
 */
export async function persist($: EngineInterface, record: TimelineRecord): Promise<string | undefined> {
  const binding = await getBinding($)
  if (binding === null || !binding.isWorking || binding.storage !== 'ok' || binding.sessionId !== record.sessionId) return undefined
  if (!binding.hasFile && record.trees.length === 0) return undefined
  const dir = await sessionsDir($)
  if (dir === undefined) return 'Timeline storage is unavailable.'
  const file: StoredFile = { ...record, lastWriteAt: await $.clock.now() }
  const serialized = serialize(file)
  if (serialized.error !== undefined) return serialized.error
  try {
    await $.fs.write(`${dir}/${fileName(record.sessionId)}`, serialized.text)
  } catch {
    return 'Timeline storage could not be written.'
  }
  if (!binding.hasFile) await changeBinding($, value => (value === null ? value : { ...value, hasFile: true }))
  return undefined
}

let turns: Promise<unknown> = Promise.resolve()

/**
 * Runs `job` after every job queued before it, so that each change of the
 * record is made to the record as the earlier ones left it and no write
 * overtakes another. Every change of the bound record goes through here; a
 * job never queues another, which would wait for itself.
 */
export function inRecordTurn<T>(job: () => Promise<T>): Promise<T> {
  const result = turns.then(job, job)
  turns = result.catch(() => undefined)
  return result
}

/** Replaces the bound record with `next`, unless another session has been bound since `current` was read. */
export async function replaceRecord($: EngineInterface, current: TimelineRecord, next: TimelineRecord): Promise<boolean> {
  let isReplaced = false
  await changeRecordValue($, value => {
    isReplaced = value.sessionId === current.sessionId
    return isReplaced ? next : value
  })
  return isReplaced
}

/**
 * Applies a change to the bound record in its turn, keeps it in state and
 * writes it when a file exists; a failed write keeps the change in state.
 */
export function changeRecord($: EngineInterface, change: (record: TimelineRecord) => TimelineRecord | Promise<TimelineRecord>): Promise<void> {
  return inRecordTurn(async () => {
    const current = await latestRecord($)
    if (current === null) return
    const next = await change(current)
    if (next !== current && (await replaceRecord($, current, next))) await persist($, next)
  })
}

/** Removes a file with `rm`; on Windows, where that was never checked, the file is left. */
async function removeFile($: EngineInterface, path: string): Promise<void> {
  const machine = await $.session.machine()
  if (/windows|mingw|msys|cygwin/i.test(machine.sysname)) return
  await $.process.run(['rm', '-f', '--', path])
}

/** Deletes the other sessions' files the deletion rule picks; a failure leaves the file. */
export async function deleteOldFiles($: EngineInterface, dir: string, ownId: string): Promise<void> {
  const entries = await $.fs.list(dir).catch(() => [])
  const candidates: DeletionCandidate[] = []
  for (const entry of entries) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json') || entry.name === fileName(ownId)) continue
    const parsed = await $.fs
      .read(`${dir}/${entry.name}`)
      .then(parse)
      .catch(() => undefined)
    const path = parsed?.transcriptPath
    const transcriptExists = path ? await $.fs.exists(path).catch(() => true) : false
    candidates.push({ name: entry.name, parsed, transcriptExists })
  }
  for (const name of chooseDeletions(candidates, await $.clock.now())) {
    await removeFile($, `${dir}/${name}`).catch(() => undefined)
  }
}
