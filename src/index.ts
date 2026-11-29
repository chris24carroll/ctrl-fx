/** The framework's entry point. */
import { isNodeGroup, nodeGroup, type NodeGroup } from './dom/views'
import type { Node } from './dom/node'
import type { Component } from './dom/components'
import { isEffect, pure, type Effect } from './effects'
import { manageComponent } from './internal/cmpmgr'
import { domInterpreter } from './internal/dominterpreter'
import type { RealWindow } from './internal/realdom'
import { realStyleRegistry } from './internal/styleregistry'

export {
  composeLenses,
  lensFromPath,
  lensFromProp,
  type Lens,
  type PathValue,
} from './utils/lens'

/** True when `effectOrState` is a plain state value rather than an `Effect`. */
export function isState<State>(
  effectOrState: Effect<State, never, State> | State,
): effectOrState is State {
  return !isEffect(effectOrState)
}

/**
 * Converts a plain view function and initial state into a `Component`.
 *
 * Used by the application entry points; prefer `component()` from
 * `ctrl-fx/dom` in application code.
 */
export function toComponent<State>(
  app: (state: State) => Node<State, never> | NodeGroup<State, never>,
  initialState: State | Effect<State, never, State>,
): Component<State, void, never> {
  const initialStateEffect = isState(initialState)
    ? pure<State, never, State>(initialState)
    : initialState

  const adjustedApp = (state: State) => {
    const rendered = app(state)
    return isNodeGroup<State, never>(rendered) ? rendered : nodeGroup(rendered)
  }

  return {
    _type: 'Component',
    params: undefined,
    view: adjustedApp,
    initialState() {
      return initialStateEffect
    },
  }
}

/**
 * Mounts an application into the element with id `mountId` and starts the
 * runtime. The returned `runEffect` runs an effect against the root
 * component from outside the framework -- a service worker message, say.
 *
 * @param mountId The id of the mount element. Defaults to `'app'`.
 */
export function manageApplication<State>(
  app: (state: State) => Node<State, never> | NodeGroup<State, never>,
  initialState: State | Effect<State, never, State>,
  mountId: string = 'app',
): { runEffect: (effect: Effect<State, never, void>) => void } {
  return manageComponent<State, void, never>(
    toComponent(app, initialState),
    mountId,
    globalThis.window as RealWindow,
    domInterpreter,
    realStyleRegistry(),
  )
}
