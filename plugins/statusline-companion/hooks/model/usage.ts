// The weekly Fable allowance read from the usage response, and the result the mod keeps of
// its last request.

/** The share of the week's allowance used, and when the week resets in epoch milliseconds. */
export type Allowance = { percent: number; resetsAt: number }

/** A request that succeeded: its response held the allowance, or `null` for none. */
export type Usage = { fable: Allowance | null }

/** The last request that succeeded, at `at` epoch milliseconds. */
export type Kept = Usage & { at: number }

/** A request is due once the kept result is this old. */
export const DUE_AFTER_MS = 5 * 60_000
/** The allowance is shown as stale once the kept result is this old. */
export const STALE_AFTER_MS = 10 * 60_000

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function allowanceOf(limit: unknown): Allowance | undefined {
  if (!isObject(limit) || limit.kind !== 'weekly_scoped') return undefined
  const scope = limit.scope
  const model = isObject(scope) ? scope.model : undefined
  if (!isObject(model) || model.display_name !== 'Fable') return undefined
  const { percent, resets_at: resets } = limit
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return undefined
  if (typeof resets !== 'string' || !ISO_8601.test(resets)) return undefined
  const resetsAt = Date.parse(resets)
  return Number.isFinite(resetsAt) ? { percent, resetsAt } : undefined
}

/** What a response says, or `undefined` for a failed request: not status 200, or no `limits` array. */
export function readUsage(status: number, text: string): Usage | undefined {
  if (status !== 200) return undefined
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isObject(body) || !Array.isArray(body.limits)) return undefined
  for (const limit of body.limits) {
    const fable = allowanceOf(limit)
    if (fable !== undefined) return { fable }
  }
  return { fable: null }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** The kept result read back from the store, or `undefined` for anything not of its shape. */
export function readKept(value: unknown): Kept | undefined {
  if (!isObject(value) || !isNumber(value.at)) return undefined
  const { fable } = value
  if (fable === null) return { at: value.at, fable: null }
  if (!isObject(fable) || !isNumber(fable.percent) || !isNumber(fable.resetsAt)) return undefined
  return { at: value.at, fable: { percent: fable.percent, resetsAt: fable.resetsAt } }
}

export function isDue(kept: Kept | undefined, nowMs: number): boolean {
  return kept === undefined || nowMs - kept.at >= DUE_AFTER_MS
}

export function isStale(kept: Kept, nowMs: number): boolean {
  return nowMs - kept.at >= STALE_AFTER_MS
}
