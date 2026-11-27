import { expect, test } from 'claude-code/testing'
import { settingsOf } from '../hooks/model/settings'

test('a reminder setting that is not a positive integer counts as 24', () => {
  for (const value of [0, -3, 2.5, 'ten']) expect(settingsOf({ requestsBeforeReminder: value }).requestsBeforeReminder).toBe(24)
  expect(settingsOf({ requestsBeforeReminder: 3 }).requestsBeforeReminder).toBe(3)
})
