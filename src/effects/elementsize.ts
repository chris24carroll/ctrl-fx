/**
 * Element sizes: reading one, and hearing about it changing.
 *
 * The same pair as `matchesMediaQuery` and `subscribeToMediaQuery`, for the
 * same reason. A subscription reports *changes* and says nothing about the
 * present -- the browser's own first notification is dropped -- so an app that
 * needs a size before the first change reads it with `measureElement`.
 *
 * The scroll sizes are there so that "does this overflow its box" is one
 * comparison (`scrollWidth > width`) rather than a second measurement. The
 * element is found by selector, as `scrollElement` finds it.
 */
import { suspend, type Effect } from './effect'
import type { TaskId } from './platform'
import type { Result } from '../utils/result'

/** An element's laid-out size, in CSS pixels. */
export type ElementSize = {
  /** The width of the element's box. */
  width: number
  /** The height of the element's box. */
  height: number
  /** The width of the element's content, which exceeds `width` on overflow. */
  scrollWidth: number
  /** The height of the element's content, which exceeds `height` on overflow. */
  scrollHeight: number
}

export type ElementSizeError = {
  _type: 'ElementSizeError'
  cause: 'ElementNotFound'
  selector: string
}

export function elementSizeError(selector: string): ElementSizeError {
  return { _type: 'ElementSizeError', cause: 'ElementNotFound', selector }
}

/**
 * An effect describing a read of the size of the element matching `selector`,
 * or `undefined` if there is none.
 */
export function measureElement<State, Event>(
  selector: string,
): Effect<State, Event, ElementSize | undefined> {
  return suspend({ _type: 'MeasureElement', input: selector })
}

/** Where an element is laid out: its box in viewport pixels, and its `id` ('' if it has none). */
export type ElementRect = {
  readonly id: string
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

/**
 * An effect describing a read of the position and size of every element
 * matching `selector`, in document order. A drag reads the rows it can be
 * dropped between once, as it starts, and works out the rest from the pointer.
 */
export function measureElements<State, Event>(
  selector: string,
): Effect<State, Event, readonly ElementRect[]> {
  return suspend({ _type: 'MeasureElements', input: selector })
}

/**
 * An effect describing a subscription to the size of the element matching
 * `selector`, calling `handler` with its new size each time that changes.
 *
 * Fails with `ElementNotFound`, as `scrollElement` does, if nothing matches
 * when it runs -- so subscribe once the element is on the page, for instance
 * from a `mount` listener. The element is observed for as long as it is the
 * one found, and not looked up again.
 *
 * Returns the `TaskId` the subscription is registered under; pass one in to
 * replace an existing subscription rather than add a second. Cancel it with
 * `cancelTask`.
 */
export function observeElementSize<State, Event>(
  selector: string,
  handler: (size: ElementSize) => Effect<State, Event, void>,
  taskId: TaskId | undefined = undefined,
): Effect<State, Event, Result<TaskId, ElementSizeError>> {
  return suspend({
    _type: 'ObserveElementSize',
    input: { selector, handler, taskId },
  })
}
