// Where the mod keeps its files and what it names its pane: pure.

/** The pane's id, for `$.ui.open` and its `ui.render` matcher. */
export const PANE_ID = 'timeline'

/** The mod's folder of session files under a Claude Code configuration directory. */
export function sessionsFolder(configDir: string): string {
  return `${configDir.replace(/[\\/]+$/, '')}/timeline/sessions`
}

/** A session's file: one JSON file named by the session id. */
export function sessionFile(configDir: string, sessionId: string): string {
  return `${sessionsFolder(configDir)}/${sessionId}.json`
}
