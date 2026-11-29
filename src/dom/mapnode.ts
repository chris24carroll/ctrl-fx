/**
 * Re-typing a rendered tree for a different context.
 *
 * `mapState` and `mapEvent` do this for one effect; a tree holds effects in
 * several places, and each of them has to be rewritten or the child's `State`
 * leaks into the parent. This walks the tree once, with whatever rewrite of an
 * effect it is given, so the three public functions below differ only in that.
 *
 * What it rewrites, and nothing else:
 *
 * - An element's listeners. The handler is either an effect, or a function of
 *   the decoded payload that returns one; an effect is never a function, so
 *   `typeof` tells them apart, as it does in the event manager.
 * - A node group's container listeners, the same way.
 * - A component element's `onEvent` listeners. The component itself is left
 *   alone: its state is its own, and never appears in the parent's type.
 * - A view's rendered group, lazily. `nodeId` and `params` are what the
 *   framework compares to skip a re-render, so they pass through untouched, and
 *   `render` is not called until the framework asks -- calling it here would
 *   run every memoized view on every parent render.
 */
import type { Effect } from '../effects/effect'
import { handleEvent, mapEvent, mapState } from '../effects/transform'
import type { Lens } from '../utils/lens'
import type { Element } from './elems'
import type { ContainerListener, Listener } from './events'
import type { Node } from './node'
import { isNodeGroup, type NodeGroup } from './views'

/** Rewrites an effect, whatever it returns, for a different context. */
export type EffectMapper<StateA, EventA, StateB, EventB> = <R>(
  effect: Effect<StateA, EventA, R>,
) => Effect<StateB, EventB, R>

// A handler is an effect or a function returning one, and its payload type is
// erased in storage, so the walk is untyped at the handler and typed at the
// edges.
type Handler = Effect<never, never, never> | ((payload: never) => unknown)

function mapHandler<StateA, EventA, StateB, EventB>(
  handler: unknown,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): unknown {
  return typeof handler === 'function'
    ? (payload: unknown) =>
        mapper(
          (handler as (payload: unknown) => Effect<StateA, EventA, never>)(
            payload,
          ),
        )
    : mapper(handler as Effect<StateA, EventA, never>)
}

function mapListener<StateA, EventA, StateB, EventB>(
  listener: Listener<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): Listener<StateB, EventB> {
  return {
    ...listener,
    handler: mapHandler<StateA, EventA, StateB, EventB>(
      listener.handler as Handler,
      mapper,
    ),
  } as unknown as Listener<StateB, EventB>
}

function mapContainerListener<StateA, EventA, StateB, EventB>(
  listener: ContainerListener<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): ContainerListener<StateB, EventB> {
  return {
    ...listener,
    handler: mapHandler<StateA, EventA, StateB, EventB>(
      listener.handler as Handler,
      mapper,
    ),
  } as unknown as ContainerListener<StateB, EventB>
}

function mapGroup<StateA, EventA, StateB, EventB>(
  group: NodeGroup<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): NodeGroup<StateB, EventB> {
  // Spread rather than rebuild, so the group's own methods come along.
  return {
    ...group,
    nodes: group.nodes.map(node => mapNode(node, mapper)),
    listeners: group.listeners.map(listener =>
      mapContainerListener(listener, mapper),
    ),
    watches: group.watches.map(watch => ({
      ...watch,
      effect: mapper(watch.effect),
    })),
  } as unknown as NodeGroup<StateB, EventB>
}

function mapNode<StateA, EventA, StateB, EventB>(
  node: Node<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): Node<StateB, EventB> {
  switch (node._type) {
    case 'Text': {
      return node
    }

    case 'Element': {
      const element: Element<StateA, EventA> = node
      return {
        ...element,
        listeners: element.listeners.map(listener =>
          mapListener(listener, mapper),
        ),
        children: element.children.map(child => mapNode(child, mapper)),
      } as unknown as Node<StateB, EventB>
    }

    case 'View': {
      return {
        ...node,
        render: () => mapGroup(node.render(), mapper),
      } as unknown as Node<StateB, EventB>
    }

    case 'Component': {
      return {
        ...node,
        onEvent: node.onEvent.map(
          listener => (event: unknown) => mapper(listener(event)),
        ),
      } as unknown as Node<StateB, EventB>
    }
  }
}

/**
 * Rewrites every effect a node or node group holds with `mapper`. The building
 * block for the functions below; reach for it directly only to make a rewrite
 * they don't cover.
 */
export function mapNodeEffects<StateA, EventA, StateB, EventB>(
  group: NodeGroup<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): NodeGroup<StateB, EventB>
export function mapNodeEffects<StateA, EventA, StateB, EventB>(
  node: Node<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): Node<StateB, EventB>
export function mapNodeEffects<StateA, EventA, StateB, EventB>(
  nodeOrGroup: Node<StateA, EventA> | NodeGroup<StateA, EventA>,
  mapper: EffectMapper<StateA, EventA, StateB, EventB>,
): Node<StateB, EventB> | NodeGroup<StateB, EventB> {
  return isNodeGroup<StateA, EventA>(nodeOrGroup)
    ? mapGroup(nodeOrGroup, mapper)
    : mapNode(nodeOrGroup, mapper)
}

/**
 * Adapts a tree written against a sub-state `StateA` so it can be placed in a
 * parent tree with state `StateB`: every effect it holds goes through
 * `mapState` with `lens`.
 *
 * Views stay memoized -- they are mapped lazily and keep their `params` -- but
 * a memoized view keeps the handlers it was last rendered with, so `lens` must
 * not depend on anything that changes between renders.
 */
export function mapNodeState<StateA, StateB, Event>(
  group: NodeGroup<StateA, Event>,
  lens: Lens<StateB, StateA>,
): NodeGroup<StateB, Event>
export function mapNodeState<StateA, StateB, Event>(
  node: Node<StateA, Event>,
  lens: Lens<StateB, StateA>,
): Node<StateB, Event>
export function mapNodeState<StateA, StateB, Event>(
  nodeOrGroup: Node<StateA, Event> | NodeGroup<StateA, Event>,
  lens: Lens<StateB, StateA>,
): Node<StateB, Event> | NodeGroup<StateB, Event> {
  return mapNodeEffects(
    nodeOrGroup as Node<StateA, Event>,
    <R>(effect: Effect<StateA, Event, R>) => mapState(effect, lens),
  )
}

/** `mapEvent` for every effect in a tree: its events become `EventB`. */
export function mapNodeEvent<State, EventA, EventB>(
  group: NodeGroup<State, EventA>,
  f: (event: EventA) => EventB,
): NodeGroup<State, EventB>
export function mapNodeEvent<State, EventA, EventB>(
  node: Node<State, EventA>,
  f: (event: EventA) => EventB,
): Node<State, EventB>
export function mapNodeEvent<State, EventA, EventB>(
  nodeOrGroup: Node<State, EventA> | NodeGroup<State, EventA>,
  f: (event: EventA) => EventB,
): Node<State, EventB> | NodeGroup<State, EventB> {
  return mapNodeEffects(
    nodeOrGroup as Node<State, EventA>,
    <R>(effect: Effect<State, EventA, R>) => mapEvent(effect, f),
  )
}

/**
 * `handleEvent` for every effect in a tree: each event it fires is replaced by
 * the effect `f` returns. For a host that deals with a tree's events itself
 * rather than passing them on.
 */
export function handleNodeEvent<State, EventA, EventB>(
  group: NodeGroup<State, EventA>,
  f: (event: EventA) => Effect<State, EventB, void>,
): NodeGroup<State, EventB>
export function handleNodeEvent<State, EventA, EventB>(
  node: Node<State, EventA>,
  f: (event: EventA) => Effect<State, EventB, void>,
): Node<State, EventB>
export function handleNodeEvent<State, EventA, EventB>(
  nodeOrGroup: Node<State, EventA> | NodeGroup<State, EventA>,
  f: (event: EventA) => Effect<State, EventB, void>,
): Node<State, EventB> | NodeGroup<State, EventB> {
  return mapNodeEffects(
    nodeOrGroup as Node<State, EventA>,
    <R>(effect: Effect<State, EventA, R>) => handleEvent(effect, f),
  )
}
