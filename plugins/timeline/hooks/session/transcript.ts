// The transcript Claude Code reported for the session, and whether it was seen.
import type { EngineInterface } from 'claude-code'

import { getRecord } from '../state'
import { changeRecord } from './storage'

/**
 * Records the reported transcript path; with `isTurnEnd`, also whether the
 * transcript exists there now (once seen, kept).
 */
export async function noteTranscript($: EngineInterface, path: string | undefined, isTurnEnd: boolean): Promise<void> {
  const reported = path === undefined || path === '' ? undefined : path
  const record = await getRecord($)
  if (record === null) return
  const transcriptPath = reported ?? record.transcriptPath
  const isSeen =
    record.transcriptSeen ||
    (isTurnEnd && transcriptPath !== null && (await $.fs.exists(transcriptPath).catch(() => false)))
  await changeRecord($, current =>
    current.transcriptPath === transcriptPath && current.transcriptSeen === isSeen
      ? current
      : { ...current, transcriptPath, transcriptSeen: isSeen },
  )
}
