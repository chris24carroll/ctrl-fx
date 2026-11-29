import type { ComponentElement } from './components'
import type { Element } from './elems'
import type { View } from './views'

/**
 * Text, as a node rather than a bare string.
 *
 * Strings are still what you write — every builder accepts them (see `Child`)
 * and wraps them here. Storing an object makes `Node` a flat union discriminated
 * on `_type`, so code that walks the tree is one exhaustive switch rather than
 * a `typeof` guard followed by a switch that only covers half the cases.
 */
export type TextNode = {
  readonly _type: 'Text'
  readonly text: string
}

/** Everything that can sit in a rendered tree. Four cases, one discriminant. */
export type Node<State, Event> =
  | Element<State, Event, string>
  | TextNode
  | View<State, Event>
  | ComponentElement<State, Event>

/**
 * What a *caller* may pass where a node is wanted.
 *
 * The only difference from `Node` is the bare string, which `toNode` wraps on
 * the way in. Parameters take `Child`, the tree stores `Node`, and nobody
 * writing a view ever constructs a `TextNode` by hand.
 */
export type Child<State, Event> = Node<State, Event> | string

export function text(value: string): TextNode {
  return { _type: 'Text', text: value }
}

/** The one place a string becomes a node. */
export function toNode<State, Event>(
  child: Child<State, Event>,
): Node<State, Event> {
  return typeof child === 'string' ? text(child) : child
}
