// A session's stored file: its contents, liveness, and which old files to delete.
import { statuses } from './tasks'
import type { Revision, Task, Tree } from './tasks'
import type { TimelinePeriod, TimelineRecord, TimelineReport, TimelineSessionState } from '../../types'

export type SessionState = TimelineSessionState

const sessionStates: readonly SessionState[] = ['awaiting-permission', 'running', 'all-done', 'awaiting-input']

/** A stored file: the session's record and the time of its last write of any kind. */
export type StoredFile = TimelineRecord & { lastWriteAt: number }

/** One write or read of `$.fs` is capped at this many bytes. */
export const maxFileBytes = 4 * 1024 * 1024

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** A session stops being live when its file was last written this long ago. */
export const liveWindowMs = 3 * MINUTE

/** A file whose transcript was never seen is deleted this long after its last write. */
export const unseenRetentionMs = 30 * DAY

export function serialize(file: StoredFile): { text: string; error?: undefined } | { error: string; text?: undefined } {
  const text = JSON.stringify({ version: 1, ...file })
  if (new TextEncoder().encode(text).length > maxFileBytes)
    return { error: "This session's timeline storage is full; the change was not applied." }
  return { text }
}

type Unknown = Record<string, unknown>

const isObject = (value: unknown): value is Unknown => typeof value === 'object' && value !== null && !Array.isArray(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isNullable = <T>(check: (value: unknown) => value is T) => (value: unknown): value is T | null => value === null || check(value)
const isStatus = (value: unknown) => isString(value) && (statuses as readonly string[]).includes(value)
const isDone = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(isNumber)

function isRevision(value: unknown): value is Revision {
  return (
    isObject(value) &&
    isNumber(value.at) &&
    isString(value.title) &&
    isNullable(isString)(value.parent) &&
    isStatus(value.status) &&
    isNumber(value.progress) &&
    isNullable(isNumber)(value.previousProgress) &&
    isDone(value.done) &&
    isNumber(value.weight) &&
    isString(value.note) &&
    typeof value.isDerived === 'boolean'
  )
}

function isTask(value: unknown): value is Task {
  return (
    isObject(value) &&
    isString(value.id) &&
    isNullable(isString)(value.parent) &&
    isString(value.title) &&
    isString(value.description) &&
    isStatus(value.status) &&
    isDone(value.done) &&
    isNumber(value.weight) &&
    isString(value.note) &&
    isString(value.details) &&
    Array.isArray(value.history) &&
    value.history.every(isRevision)
  )
}

function isTree(value: unknown): value is Tree {
  return (
    isObject(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.description) &&
    isNumber(value.createdAt) &&
    Array.isArray(value.tasks) &&
    value.tasks.every(isTask)
  )
}

const hasPeriod = (value: Unknown) => (value.level === 'quarter' || value.level === 'hour') && isNumber(value.start) && isNumber(value.end)

function isPeriod(value: unknown): value is TimelinePeriod {
  return isObject(value) && hasPeriod(value)
}

const isStrings = (value: unknown) => Array.isArray(value) && value.every(isString)

function isReport(value: unknown): value is TimelineReport {
  return (
    isObject(value) &&
    hasPeriod(value) &&
    isObject(value.summary) &&
    (value.summary.headline === undefined || isString(value.summary.headline)) &&
    isStrings(value.summary.progress) &&
    isStrings(value.summary.uncertainties) &&
    isStrings(value.summary.userActions) &&
    isNumber(value.changes) &&
    Array.isArray(value.parts) &&
    value.parts.every(isNumber) &&
    isNumber(value.madeAt)
  )
}

/** A list the file may lack, as a file written before reports existed does: absent is empty. */
const optionalList = <T>(value: unknown, check: (item: unknown) => item is T): readonly T[] | undefined =>
  value === undefined ? [] : Array.isArray(value) && value.every(check) ? value : undefined

/** Reads a stored file; undefined for text that is not JSON or not its shape. */
export function parse(text: string): StoredFile | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }
  if (
    !isObject(value) ||
    value.version !== 1 ||
    !isString(value.sessionId) ||
    !Array.isArray(value.trees) ||
    !value.trees.every(isTree) ||
    !isNullable(isString)(value.selected) ||
    !isNullable(isString)(value.transcriptPath) ||
    typeof value.transcriptSeen !== 'boolean' ||
    !isString(value.cwd) ||
    !isNullable(isNumber)(value.lastPromptAt) ||
    !(isString(value.state) && (sessionStates as readonly string[]).includes(value.state)) ||
    !isNumber(value.lastWriteAt) ||
    typeof value.isEnded !== 'boolean'
  )
    return undefined
  const reports = optionalList(value.reports, isReport)
  const failed = optionalList(value.failed, isPeriod)
  if (reports === undefined || failed === undefined) return undefined
  const { version: _version, ...file } = value
  return { ...file, reports, failed } as StoredFile
}

/** A session is live while its file has no ended mark and was written under 3 minutes ago. */
export function isLive(file: StoredFile, now: number): boolean {
  return !file.isEnded && now - file.lastWriteAt < liveWindowMs
}

export type DeletionCandidate = {
  name: string
  /** The parsed file, or undefined when it could not be read or parsed. */
  parsed: StoredFile | undefined
  /** Whether the file's recorded transcript exists now. */
  transcriptExists: boolean
}

/** A session file's name: a session id of letters, digits and hyphens, then `.json`. */
const sessionFileName = /^[A-Za-z0-9-]+\.json$/

/**
 * Picks, among other sessions' files, those to delete: a file whose transcript
 * was seen and is gone, and one never seen after 30 days without a write.
 * A live or unparseable file is never picked, nor one whose name is not a
 * session id the mod could have written.
 */
export function chooseDeletions(others: readonly DeletionCandidate[], now: number): string[] {
  return others
    .filter(({ name, parsed, transcriptExists }) => {
      if (!sessionFileName.test(name) || parsed === undefined || isLive(parsed, now)) return false
      if (parsed.transcriptSeen) return !transcriptExists
      return now - parsed.lastWriteAt > unseenRetentionMs
    })
    .map(({ name }) => name)
}

/** The session's state, by precedence: awaiting permission, running, every task done, awaiting input. */
export function sessionState(facts: { isAwaitingPermission: boolean; isTurnRunning: boolean; isTreeDone: boolean }): SessionState {
  if (facts.isAwaitingPermission) return 'awaiting-permission'
  if (facts.isTurnRunning) return 'running'
  if (facts.isTreeDone) return 'all-done'
  return 'awaiting-input'
}
