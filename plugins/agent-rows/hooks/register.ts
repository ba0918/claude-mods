import type { Register } from 'claude-code'

import { layoutOf, partsOf, rowSpans, sameLayout } from './model/row'
import type { Layout } from './model/row'
import { keepListed, onScreen, readElapsed } from './model/screen'
import type { Stopwatch } from './model/screen'
import { toSgr } from './model/sgr'

export const register: Register = on => {
  // Kept in the module, not in `$.state`: a write there would redraw the rows
  // that read it. A reload starts both over.
  let watch: Stopwatch = new Map()
  let lastLayout: Layout | undefined

  const elapsedOf = (agent: Parameters<typeof readElapsed>[1], now: number) => {
    const read = readElapsed(watch, agent, now)
    watch = read.watch
    return read.ms
  }

  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    const row = e.props
    if (row.columns === undefined || row.parentId !== undefined) return next(e)

    const [listed, now] = await Promise.all([$.agent.list(), $.clock.now()])
    watch = keepListed(watch, [...listed, row])
    // Every row reads every agent from one listing, read as it draws, so that the
    // rows agree on the widths; the props stand in only for an agent not listed.
    // The label is taken from the props, the one field a hook above may rewrite.
    const shown = onScreen(listed, row.rowIds)
    const listing = listed.find(agent => agent.id === row.id)
    const self = listing === undefined ? row : { ...listing, label: row.label }
    const isShown = shown.some(agent => agent.id === row.id)
    const own = partsOf(self, elapsedOf(self, now))
    const others = shown.filter(agent => agent.id !== row.id).map(agent => partsOf(agent, elapsedOf(agent, now)))
    const layout = layoutOf(isShown || others.length === 0 ? [own, ...others] : others, row.columns)

    // Only a row on screen sets the widths every row uses: a finished agent is
    // still asked for, and its widths would never settle with the others'.
    if (isShown) {
      const changed = lastLayout !== undefined && !sameLayout(lastLayout, layout)
      lastLayout = layout
      if (changed) $.ui.invalidate('ui.render')
    }

    return next({ ...e, props: { ...row, body: toSgr(rowSpans(own, layout)) } })
  })
}
