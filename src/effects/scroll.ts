/**
 * Scrolling: the window, or one element.
 *
 * `ScrollOptions` is the framework's own, not `lib.dom`'s -- the platform type
 * of that name carries only `behavior`, so relying on the global would quietly
 * drop `top` and `left` from every call.
 */
import { suspend, type Effect } from './effect'
import type { Result } from '../utils/result'

export type ScrollOptions = {
  top?: number
  left?: number
  behavior?: 'smooth' | 'instant' | 'auto'
}

/**
 * A scroll offset. Accepted wherever `ScrollOptions` is, so a position read
 * back from `getWindowScrollPosition` can be handed straight to
 * `scrollWindow`.
 */
export type ScrollPosition = {
  top: number
  left: number
}

/**
 * The key the framework records a history entry's scroll offset under, inside
 * that entry's history state object. Namespaced so an app storing its own
 * values there is unaffected.
 */
export const scrollStateKey = 'ctrl-fx:scroll'

/**
 * Returns `state` with `position` recorded on it, for writing back as a
 * history entry's state object. Anything already on `state` is kept; a `state`
 * that is not an object is replaced.
 */
export function withSavedScroll(
  state: unknown,
  position: ScrollPosition,
): unknown {
  const base =
    typeof state === 'object' && state !== null
      ? (state as Record<string, unknown>)
      : {}
  return { ...base, [scrollStateKey]: { ...position } }
}

/**
 * Reads the scroll offset the framework recorded on a history entry, given
 * that entry's history state object.
 *
 * Returns undefined for anything that is not a recorded offset: a `null`
 * state, an entry pushed before the app opted in, or a state object written by
 * something other than ctrl-fx.
 */
export function savedScrollFrom(state: unknown): ScrollPosition | undefined {
  if (typeof state !== 'object' || state === null) return undefined
  const value = (state as Record<string, unknown>)[scrollStateKey]
  if (typeof value !== 'object' || value === null) return undefined
  const { top, left } = value as Record<string, unknown>
  if (typeof top !== 'number' || typeof left !== 'number') return undefined
  return { top, left }
}

export type ScrollElementError = {
  _type: 'ScrollElementError'
  cause: 'ElementNotFound'
  selector: string
}

export function scrollElementError(selector: string): ScrollElementError {
  return { _type: 'ScrollElementError', cause: 'ElementNotFound', selector }
}

/** An effect describing a window scroll. */
export function scrollWindow<State, Event>(
  options: ScrollOptions,
): Effect<State, Event, void> {
  return suspend({ _type: 'ScrollWindow', input: options })
}

/** An effect describing a read of the window's current scroll offset. */
export function getWindowScrollPosition<State, Event>(): Effect<
  State,
  Event,
  ScrollPosition
> {
  return suspend({ _type: 'GetWindowScrollPosition', input: undefined })
}

/**
 * An effect describing a scroll that brings the element matching `selector`
 * into view, moving whatever scrolls it as little as it takes by default
 * (`nearest`), so an element already in view stays where it is.
 */
export function scrollIntoView<State, Event>(
  selector: string,
  block: 'start' | 'center' | 'end' | 'nearest' = 'nearest',
): Effect<State, Event, Result<void, ScrollElementError>> {
  return suspend({ _type: 'ScrollIntoView', input: { selector, block } })
}

/** An effect describing a scroll of the element matching `selector`. */
export function scrollElement<State, Event>(
  selector: string,
  options: ScrollOptions,
): Effect<State, Event, Result<void, ScrollElementError>> {
  return suspend({ _type: 'ScrollElement', input: { selector, options } })
}
