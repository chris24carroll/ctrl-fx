import { isEffect, pure, type Effect } from '../effects'
import type { Child } from './node'
import type { NodeId } from './nodeid'
import { isNodeGroup, nodeGroup, type NodeGroup } from './views'

/**
 * A subtree with state of its own.
 */
export type Component<State, Params, Event> = {
  readonly _type: 'Component'
  readonly params: Params
  /**
   * Styles injected once, the first time any instance of this component is
   * mounted. A function when the CSS depends on the params.
   */
  readonly css?: string | ((params: Params) => string)
  readonly view: (state: State, params: Params) => NodeGroup<State, Event>
  /** The state the component starts with, as an effect that produces it. */
  readonly initialState: (params: Params) => Effect<State, Event, State>
}

/**
 * A component placed in a parent's tree.
 *
 * Only the *parent's* State and Event appear. The component's own three
 * parameters are erased, for the same reason `View` has no `Params`: they
 * occur in argument position inside `onEvent` and `view`, which makes the
 * whole type contravariant, and a `ComponentElement<…, never>` then fails to
 * fit a union of components. `componentElem` types them precisely at the call
 * site, which is the only place they can be checked usefully, and erases them
 * on the way in — the same accepts-versus-stored split the children and text
 * use.
 */
export type ComponentElement<State, Event> = {
  readonly _type: 'Component'
  readonly nodeId: NodeId
  readonly component: Component<unknown, unknown, unknown>
  readonly onEvent: readonly ((event: unknown) => Effect<State, Event, void>)[]
}

/**
 * A component with no params.
 *
 * The common case, and the reason for the overload: a component that takes
 * nothing should not have to write `() => state` and a trailing `undefined`.
 */
export function component<State, Event>(
  view: (state: State) => NodeGroup<State, Event> | Child<State, Event>,
  initialState: State | Effect<State, Event, State>,
  css?: string,
): Component<State, void, Event>

/** A component parameterised by `params`. */
export function component<State, Params, Event>(
  view: (
    state: State,
    params: Params,
  ) => NodeGroup<State, Event> | Child<State, Event>,
  initialState: (params: Params) => State | Effect<State, Event, State>,
  params: Params,
  css?: string | ((params: Params) => string),
): Component<State, Params, Event>

export function component<State, Params, Event>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  view: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialState: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  paramsOrCss?: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  maybeCss?: any,
): Component<State, Params, Event> {
  // The two forms are told apart by `initialState`: a function means it is
  // being given params to read. An `Effect` is an object, and a bare state
  // that is itself callable would be pathological.
  const hasParams = typeof initialState === 'function'

  const params = hasParams ? paramsOrCss : undefined
  const css = hasParams ? maybeCss : paramsOrCss
  const initialStateFor = hasParams
    ? (p: Params) => initialState(p)
    : () => initialState

  return {
    _type: 'Component',
    params,
    css,
    initialState: p => {
      // The cast is unavoidable: `State` is generic, so the compiler cannot
      // rule out a state that is itself Effect-shaped, which `isEffect` would
      // misread.
      const initial = initialStateFor(p)
      return isEffect(initial)
        ? (initial as unknown as Effect<State, Event, State>)
        : pure<State, Event, State>(initial as State)
    },
    view: (state, p) => {
      const rendered = view(state, p)
      return isNodeGroup<State, Event>(rendered)
        ? rendered
        : nodeGroup<State, Event>(rendered)
    },
  }
}

/**
 * Creates a Component node.
 *
 * `onEvent` is an argument rather than a chained method so that the component's
 * event type can be checked here, where it is known, without appearing in the
 * stored type. Nothing reads it back out except the runtime, which calls it.
 */
export function componentElem<
  State,
  Event,
  ComponentState,
  Params,
  ComponentEvent,
>(
  component: Component<ComponentState, Params, ComponentEvent>,
  nodeId: NodeId,
  params?: Params,
  ...onEvent: readonly ((event: ComponentEvent) => Effect<State, Event, void>)[]
): ComponentElement<State, Event> {
  return {
    _type: 'Component',
    nodeId,
    component: (params !== undefined
      ? { ...component, params }
      : component) as unknown as Component<unknown, unknown, unknown>,
    onEvent: onEvent as readonly ((
      event: unknown,
    ) => Effect<State, Event, void>)[],
  }
}
