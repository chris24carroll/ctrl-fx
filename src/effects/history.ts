/** Reading and changing the browser's location and history stack. */
import { suspend, type Effect } from './effect'
import {
  parseInternalLocation,
  type InternalLocation,
} from '../utils/url/location'

/** An effect describing a read of the current browser location. */
export function getLocation<State, Event>(): Effect<
  State,
  Event,
  InternalLocation
> {
  return suspend({ _type: 'GetLocation', input: undefined })
}

/** Who restores the scroll position on a history traversal. */
export type ScrollRestoration = 'auto' | 'manual'

/**
 * An effect describing a write of `history.scrollRestoration`.
 *
 * `'auto'`, the browser default, has the browser restore the scroll position
 * itself on a traversal. In an application that renders its pages from state
 * that is not there yet when the traversal happens, that restore lands on the
 * wrong content, so an application restoring scroll itself sets `'manual'` --
 * typically once, from an `onMount` handler.
 *
 * `'manual'` is also what makes the framework record a scroll offset on each
 * history entry it pushes, which `onPopState` then reports as `savedScroll`.
 */
export function setScrollRestoration<State, Event>(
  mode: ScrollRestoration,
): Effect<State, Event, void> {
  return suspend({ _type: 'SetScrollRestoration', input: mode })
}

/** An effect describing a browser history navigation of `delta` steps. */
export function go<State, Event>(delta: number): Effect<State, Event, void> {
  return suspend({ _type: 'Go', input: delta })
}

/** An effect describing a `history.pushState` to `location`. */
export function pushState<State, Event>(
  location: InternalLocation | string,
): Effect<State, Event, void> {
  return suspend({ _type: 'PushState', input: toLocation(location) })
}

/** An effect describing a `history.replaceState` with `location`. */
export function replaceState<State, Event>(
  location: InternalLocation | string,
): Effect<State, Event, void> {
  return suspend({ _type: 'ReplaceState', input: toLocation(location) })
}

const toLocation = (location: InternalLocation | string): InternalLocation =>
  typeof location === 'string' ? parseInternalLocation(location) : location
