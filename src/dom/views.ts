import { toNode, type Child, type Node } from './node'
import type {
  ContainerEventName,
  ContainerHandlers,
  ContainerListener,
  EventOptions,
} from './events'
import { nodeId as makeNodeId, type NodeId } from './nodeid'
import type { Effect } from '../effects'

/**
 * A sequence of nodes with no element wrapping them, plus any window or
 * document events the view wants to hear about.
 *
 * What a view or a component renders: zero or more siblings. The container
 * listeners hang off the group rather than off a node because they are not
 * about any one node -- they are the view saying "while I am mounted, tell me
 * when the window resizes". That is what lets a reusable view carry its own
 * wiring instead of being hooked up by whatever embeds it.
 */
/**
 * An effect that runs when `key` changes, registered with `whenChanged`.
 * `key` is erased for the same reason an event payload is.
 */
export type Watch<State, Event> = {
  readonly key: unknown
  readonly effect: Effect<State, Event, void>
}

export type NodeGroup<State, Event> = {
  readonly _type: 'NodeGroup'
  readonly nodes: readonly Node<State, Event>[]
  readonly listeners: readonly ContainerListener<State, Event>[]
  readonly watches: readonly Watch<State, Event>[]

  /**
   * Listen for a window or document event. The name selects both the payload
   * type and which of the two this attaches to -- see `containerDecoders`.
   */
  on<K extends ContainerEventName>(
    type: K,
    handler: ContainerHandlers<State, Event>[K],
    options?: EventOptions,
  ): NodeGroup<State, Event>

  /**
   * Run `effect` when this group is first mounted, and again each time `key`
   * has changed (compared structurally, as a view's params are) by a later
   * render. Where `on('mount', ...)` runs once however the group is
   * re-rendered, this is for work that follows a value: loading what a page
   * shows when the thing it shows changes.
   *
   * `key` must hold everything the effect depends on. Nothing checks that, and
   * a missing part means a stale result. A group that is not re-rendered, such
   * as a view whose params are equal, never compares its key.
   */
  whenChanged(
    key: unknown,
    effect: Effect<State, Event, void>,
  ): NodeGroup<State, Event>

  /** Left-to-right application, the house convention: `group.apply(f)` is `f(group)`. */
  apply<B>(f: (group: NodeGroup<State, Event>) => B): B
}

/** An unparameterised group, for the shared method that only touches `this`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNodeGroup = NodeGroup<any, any>

/** Built once and spread into every group, as the element methods are. */
const nodeGroupMethods = {
  on(
    this: AnyNodeGroup,
    type: ContainerEventName,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: any,
    options: EventOptions = {},
  ): AnyNodeGroup {
    return {
      ...this,
      listeners: [...this.listeners, { type, handler, options }],
    }
  },

  whenChanged(
    this: AnyNodeGroup,
    key: unknown,
    effect: Effect<unknown, unknown, void>,
  ): AnyNodeGroup {
    return { ...this, watches: [...this.watches, { key, effect }] }
  },

  apply<B>(this: AnyNodeGroup, f: (group: AnyNodeGroup) => B): B {
    return f(this)
  },
}

export function nodeGroup<State, Event>(
  ...children: readonly Child<State, Event>[]
): NodeGroup<State, Event> {
  return {
    _type: 'NodeGroup',
    nodes: children.map(toNode),
    listeners: [],
    watches: [],
    ...nodeGroupMethods,
  } as NodeGroup<State, Event>
}

/** Shorthand for `nodeGroup`. */
export const _ = nodeGroup

export function isNodeGroup<State, Event>(
  value: unknown,
): value is NodeGroup<State, Event> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as NodeGroup<State, Event>)._type === 'NodeGroup'
  )
}

/**
 * A memoized subtree: re-rendered only when `params` change.
 *
 * There is no `Params` type parameter. `render` is built closed over the
 * params it was given, so nothing downstream calls it with different ones, and
 * naming `Params` here would make `View<S, unknown, E>` reject a
 * `View<S, string, E>` — a function is contravariant in its argument.
 *
 * `params` is still carried, as `unknown`: the differ compares it structurally
 * to decide whether to re-render.
 *
 * A view is not an element, and that is the point. It carries `_type: 'View'`,
 * so a union that admits views still rejects a `div` — which is what lets `ul`
 * accept "list items, or something standing in for one" without accepting
 * everything.
 */
export type View<State, Event> = {
  readonly _type: 'View'
  readonly nodeId: NodeId
  readonly params: unknown
  readonly render: () => NodeGroup<State, Event>
}

export function view<State, Params, Event>(
  id: string | NodeId,
  nodes: (params: Params) => NodeGroup<State, Event> | Child<State, Event>,
): (params: Params) => View<State, Event> {
  const resolved = typeof id === 'string' ? makeNodeId(id) : id
  return (params: Params) => ({
    _type: 'View',
    nodeId: resolved,
    params,
    render: () => {
      const rendered = nodes(params)
      return isNodeGroup<State, Event>(rendered)
        ? rendered
        : nodeGroup<State, Event>(rendered)
    },
  })
}

/** A view whose content never varies — memoized on nothing. */
export function fixedView<State, Event>(
  id: string | NodeId,
): (
  content: NodeGroup<State, Event> | Child<State, Event>,
) => View<State, Event> {
  return content => view<State, void, Event>(id, () => content)(undefined)
}
