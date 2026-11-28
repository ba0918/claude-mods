// Reading what a mounted drawing shows, for view tests.
import type { RenderElement } from 'claude-code'
import { expect } from 'claude-code/testing'
import { cellWidth } from '../hooks/view/cells'

/** Every string the tree draws, in document order, joined by the given separator. */
export function textOf(node: unknown, separator = ''): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(child => textOf(child, separator)).join(separator)
  if (typeof node !== 'object' || node === null) return ''
  const element = node as { props?: Record<string, unknown>; children?: unknown }
  const label = typeof element.props?.label === 'string' ? element.props.label : ''
  const children = element.children ?? element.props?.children
  return label + textOf(children, separator)
}

/** The rows a column drawing shows: the text of each direct child of the outermost Box. */
export function rowsOf(tree: RenderElement): string[] {
  const element = tree as unknown as { children?: unknown[]; props?: { children?: unknown[] } }
  const children = element.children ?? element.props?.children ?? []
  return (Array.isArray(children) ? children : [children]).map(child => textOf(child))
}

type Drawn = { type?: string; key?: string; props?: Record<string, unknown>; children?: unknown }

/** An element's direct children, as drawn. */
export function childrenOf(node: unknown): unknown[] {
  if (typeof node !== 'object' || node === null) return []
  const element = node as Drawn
  const children = element.children ?? element.props?.children ?? []
  return Array.isArray(children) ? children.flat() : [children]
}

const keyOf = (node: unknown) => (typeof node === 'object' && node !== null ? ((node as Drawn).key ?? (node as Drawn).props?.key) : undefined)

/** The element whose direct children include the one keyed `key`: the row a Button sits in. */
export function parentOf(tree: unknown, key: string): Drawn | undefined {
  for (const child of childrenOf(tree)) {
    if (keyOf(child) === key) return tree as Drawn
    const found = parentOf(child, key)
    if (found !== undefined) return found
  }
  return undefined
}

/** The element that holds `node` as a direct child. */
export function holderOf(tree: unknown, node: unknown): Drawn | undefined {
  for (const child of childrenOf(tree)) {
    if (child === node) return tree as Drawn
    const found = holderOf(child, node)
    if (found !== undefined) return found
  }
  return undefined
}

/** A row's props and the text of its first and last parts, ignoring what was not drawn. */
export function partsOf(row: unknown): { props: Record<string, unknown>; left: string; right: string } {
  const parts = childrenOf(row).filter(child => typeof child === 'object' && child !== null)
  // A Button carries its children's text as its label too: read the children alone.
  const shows = (part: unknown) => (childrenOf(part).length > 0 ? textOf(childrenOf(part)) : textOf(part))
  return { props: (row as Drawn | undefined)?.props ?? {}, left: shows(parts[0]), right: parts.length > 1 ? shows(parts.at(-1)) : '' }
}

/** The row spans `width` cells, its right part ends at the right edge, and both parts fit in it. */
export function expectTableRow(row: ReturnType<typeof partsOf>, width: number): void {
  expect(row.props.width).toBe(width)
  expect(row.props.justifyContent).toBe('space-between')
  expect(row.right).toBe(row.right.trimEnd())
  expect(cellWidth(row.left) + cellWidth(row.right)).toBeLessThanOrEqual(width)
}

/** Each Text that holds a string directly, with its own props, in document order. */
export function runsOf(node: unknown): { text: string; props: Record<string, unknown> }[] {
  if (typeof node !== 'object' || node === null) return []
  if (Array.isArray(node)) return node.flatMap(runsOf)
  const element = node as Drawn
  const children = childrenOf(element)
  const own = children.filter(child => typeof child === 'string' || typeof child === 'number').join('')
  const runs = element.type === 'Text' && own !== '' ? [{ text: own, props: element.props ?? {} }] : []
  return [...runs, ...children.flatMap(runsOf)]
}

/** The first element, in document order, whose props satisfy `test`. */
export function findNode(node: unknown, test: (props: Record<string, unknown>) => boolean): Drawn | undefined {
  if (typeof node !== 'object' || node === null) return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findNode(child, test)
      if (found !== undefined) return found
    }
    return undefined
  }
  const element = node as Drawn
  if (test(element.props ?? {})) return element
  return findNode(childrenOf(element), test)
}
