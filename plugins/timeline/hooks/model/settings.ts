// The settings, read from the plugin's options.
import type { PluginOptions } from 'claude-code'

export type Language = 'en' | 'ja'

export type Settings = {
  language: Language
  keepBuiltinTaskTools: boolean
  openPaneAutomatically: boolean
  requestsBeforeReminder: number
  animateWhileWorking: boolean
  /** Make reports. */
  reports: boolean
  /** The model alias or id reports are made with. */
  reportModel: string
}

export const defaultReportModel = 'haiku'

export const defaultRequestsBeforeReminder = 24

/** Reads the options; a reminder count that is not a positive integer counts as 24, a blank report model as haiku. */
export function settingsOf(options: PluginOptions): Settings {
  const count = options.requestsBeforeReminder
  return {
    language: options.language === 'ja' ? 'ja' : 'en',
    keepBuiltinTaskTools: options.keepBuiltinTaskTools === true,
    openPaneAutomatically: options.openPaneAutomatically !== false,
    requestsBeforeReminder:
      typeof count === 'number' && Number.isInteger(count) && count > 0 ? count : defaultRequestsBeforeReminder,
    animateWhileWorking: options.animateWhileWorking !== false,
    reports: options.reports !== false,
    reportModel: typeof options.reportModel === 'string' && options.reportModel.trim() !== '' ? options.reportModel.trim() : defaultReportModel,
  }
}
