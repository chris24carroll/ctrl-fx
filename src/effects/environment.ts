/**
 * The reads that would otherwise make a function impure: the clock, the random
 * source, the UUID generator and whether the browser is online. Describing them
 * as effects is what lets a test supply all four.
 */
import { suspend, type Effect } from './effect'
import type { Dimensions } from '../dom/events'
import type { Uuid } from './platform'

/** An effect describing a read of the current time. */
export function getTime<State, Event>(): Effect<State, Event, Date> {
  return suspend({ _type: 'GetTime', input: undefined })
}

/** An effect describing a random number in [0, 1), equivalent to Math.random(). */
export function getRandom<State, Event>(): Effect<State, Event, number> {
  return suspend({ _type: 'GetRandom', input: undefined })
}

/** An effect describing a UUID v4 generation. */
export function generateUuid<State, Event>(): Effect<State, Event, Uuid> {
  return suspend({ _type: 'GenerateUuid', input: undefined })
}

/**
 * An effect describing a read of whether the browser believes it is online
 * (`navigator.onLine`). A subscription to the `online` and `offline` container
 * events reports changes; this is the present, which an app that starts
 * offline needs before any change arrives.
 */
export function isOnline<State, Event>(): Effect<State, Event, boolean> {
  return suspend({ _type: 'IsOnline', input: undefined })
}

/**
 * An effect describing a read of the viewport's size, in CSS pixels. A
 * subscription to the `resize` container event reports changes; this is the
 * present, which an app that needs the size before the first resize --
 * a gesture's edge band, say -- has no other way to get.
 */
export function getViewportSize<State, Event>(): Effect<
  State,
  Event,
  Dimensions
> {
  return suspend({ _type: 'GetViewportSize', input: undefined })
}
