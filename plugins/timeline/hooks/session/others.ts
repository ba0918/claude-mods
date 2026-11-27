// Reading the other live sessions' files, for the bar and the session list.
import type { EngineInterface } from 'claude-code'

import { isLive, liveWindowMs, parse } from '../model/stored'
import type { StoredFile } from '../model/stored'
import { getBinding, getOthers, setOthers } from '../state'
import { fileName, sessionsDir } from './storage'

/**
 * Re-reads the other sessions' files and keeps the live ones in state, so the
 * views that read them redraw. A file not modified within the live window is
 * not read at all.
 */
export async function refreshOthers($: EngineInterface): Promise<void> {
  const binding = await getBinding($)
  if (binding === null || !binding.isWorking) return
  const dir = await sessionsDir($)
  if (dir === undefined) return
  const now = await $.clock.now()
  const entries = await $.fs.list(dir).catch(() => [])
  const live: StoredFile[] = []
  for (const entry of entries) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json') || entry.name === fileName(binding.sessionId)) continue
    if (entry.mtimeMs > 0 && now - entry.mtimeMs >= liveWindowMs) continue
    const parsed = await $.fs
      .read(`${dir}/${entry.name}`)
      .then(parse)
      .catch(() => undefined)
    if (parsed !== undefined && isLive(parsed, now)) live.push(parsed)
  }
  const before = await getOthers($)
  if (JSON.stringify(before) !== JSON.stringify(live)) await setOthers($, live)
}
