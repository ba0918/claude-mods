// The transcript Claude Code reported for the session, and whether it was seen.
import type { EngineInterface } from 'claude-code'

import { changeRecord } from './storage'

/**
 * Records the reported transcript path; with `isTurnEnd`, also whether the
 * transcript exists there now (once seen, kept).
 */
export async function noteTranscript($: EngineInterface, path: string | undefined, isTurnEnd: boolean): Promise<void> {
  const reported = path === undefined || path === '' ? undefined : path
  await changeRecord($, async current => {
    const transcriptPath = reported ?? current.transcriptPath
    const isSeen =
      current.transcriptSeen ||
      (isTurnEnd && transcriptPath !== null && (await $.fs.exists(transcriptPath).catch(() => false)))
    return current.transcriptPath === transcriptPath && current.transcriptSeen === isSeen
      ? current
      : { ...current, transcriptPath, transcriptSeen: isSeen }
  })
}
