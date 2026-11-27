// Reading what a mounted drawing shows, for view tests.
import type { RenderElement } from 'claude-code'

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
