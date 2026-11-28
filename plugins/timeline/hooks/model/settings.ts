// The five settings, read from the plugin's options.
import type { PluginOptions } from 'claude-code'

export type Language = 'en' | 'ja'

export type Settings = {
  language: Language
  keepBuiltinTaskTools: boolean
  openPaneAutomatically: boolean
  requestsBeforeReminder: number
  animateWhileWorking: boolean
}

export const defaultRequestsBeforeReminder = 24

/** Reads the options; a reminder count that is not a positive integer counts as 24. */
export function settingsOf(options: PluginOptions): Settings {
  const count = options.requestsBeforeReminder
  return {
    language: options.language === 'ja' ? 'ja' : 'en',
    keepBuiltinTaskTools: options.keepBuiltinTaskTools === true,
    openPaneAutomatically: options.openPaneAutomatically !== false,
    requestsBeforeReminder:
      typeof count === 'number' && Number.isInteger(count) && count > 0 ? count : defaultRequestsBeforeReminder,
    animateWhileWorking: options.animateWhileWorking !== false,
  }
}
