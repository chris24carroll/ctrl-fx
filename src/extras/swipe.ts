import type { Dimensions } from '../dom/events'
import { getState, noop, pure, updateState, type Effect } from '../effects'
import type { Lens } from '../utils/lens'
import type { Element } from '../dom/elems'
import type { EventResult, TouchData } from '../dom/events'

/**
 * Where a swipe began, or `null` between gestures. Lives in application state
 * behind a `Lens` so the gesture is as inspectable and testable as anything
 * else in the app -- there is no hidden mutable corner of the library holding
 * it.
 */
export type SwipeState = {
  startX: number
  startY: number
  /**
   * The touch began on content that scrolls sideways: it can still go left (so
   * a swipe right is a scroll, not a gesture) or right (so a swipe left is).
   */
  scrollsLeft?: boolean
  scrollsRight?: boolean
} | null

/** How far a touch must travel before the matching action fires. */
export const DEFAULT_SWIPE_DISTANCE_THRESHOLD = 60

/**
 * How close to a screen edge a touch may start and still count as a swipe.
 *
 * Both mobile platforms reserve the screen edges for their own navigation
 * gestures -- iOS Safari's back/forward, Android's back (on *both* edges, with
 * a user-tunable inset of roughly 24-48dp). A touch that starts inside this
 * band is left entirely alone, so the OS gesture behaves normally instead of
 * also dragging whatever the app wired up. 40 splits the difference between
 * the two platforms' reserved widths.
 */
export const DEFAULT_SWIPE_EDGE_INSET = 40

export type SwipeDirection = 'up' | 'down' | 'left' | 'right'

export type SwipeActions<State, Event> = {
  right?: Effect<State, Event, void>
  left?: Effect<State, Event, void>
  up?: Effect<State, Event, void>
  down?: Effect<State, Event, void>
  /** Travel required before firing. Defaults to {@link DEFAULT_SWIPE_DISTANCE_THRESHOLD}. */
  distanceThreshold?: number
  /** Edge band to ignore. Defaults to {@link DEFAULT_SWIPE_EDGE_INSET}; pass 0 to claim the edges. */
  edgeInset?: number
  /**
   * Viewport size, needed only for the right and bottom edge bands -- touch
   * coordinates are viewport-relative, so the left and top bands are a plain
   * comparison against `edgeInset` and work without this. Omit it and only
   * those two edges are protected.
   */
  viewportSize?: Dimensions
}

function getSwipeState<State, Event>(
  lens: Lens<State, SwipeState>,
): Effect<State, Event, SwipeState> {
  return getState<State, Event>().map(state => lens.get(state))
}

function setSwipeState<State, Event>(
  lens: Lens<State, SwipeState>,
  data: SwipeState,
): Effect<State, Event, void> {
  return updateState(state => lens.set(state, data))
}

/**
 * Clear the origin, but only if there is one -- every touch in the app ends
 * with a touchend, and an unconditional write would cost a render pass on
 * taps that were never swipes.
 */
function clearSwipeState<State, Event>(
  lens: Lens<State, SwipeState>,
): Effect<State, Event, void> {
  return getSwipeState<State, Event>(lens).flatMap(current =>
    current === null
      ? noop<State, Event>()
      : setSwipeState<State, Event>(lens, null),
  )
}

function startsOnEdge(
  touch: TouchData,
  edgeInset: number,
  viewportSize: Dimensions | undefined,
): boolean {
  if (touch.clientX <= edgeInset || touch.clientY <= edgeInset) return true
  if (viewportSize === undefined) return false
  return (
    touch.clientX >= viewportSize.width - edgeInset ||
    touch.clientY >= viewportSize.height - edgeInset
  )
}

/**
 * Recognize swipes on an element, firing the matching action from
 * `actions` as soon as the distance threshold is crossed -- mid-drag, not on
 * lift, so the gesture feels immediate.
 *
 * Two properties are load-bearing and easy to break:
 *
 * - A touch that starts in the edge band never records an origin at all, so
 *   the subsequent moves no-op and never call `preventDefault`. Suppressing
 *   only the *action* would be too late: preventing the default on a move is
 *   itself what interferes with the platform's edge gesture.
 * - `preventDefault` is returned only when a handled direction is in play.
 *   With just `left`/`right` wired, a mostly-vertical drag resolves to
 *   `up`/`down`, finds no action, and passes through untouched -- which is
 *   what keeps the page scrolling normally.
 *
 * Multi-touch is ignored, and a second finger landing mid-gesture cancels it,
 * so pinch-zoom is unaffected.
 */
export function onSwipe<State, Event>(
  lens: Lens<State, SwipeState>,
  actions: SwipeActions<State, Event>,
) {
  const edgeInset = actions.edgeInset ?? DEFAULT_SWIPE_EDGE_INSET

  return <T extends Element<State, Event>>(elem: T): T =>
    elem
      .on('touchstart', touches => {
        if (touches.length !== 1) return clearSwipeState<State, Event>(lens)
        const touch = touches[0]
        if (startsOnEdge(touch, edgeInset, actions.viewportSize)) {
          return clearSwipeState<State, Event>(lens)
        }
        return setSwipeState<State, Event>(lens, {
          startX: touch.clientX,
          startY: touch.clientY,
          ...(touch.scrollsSideways?.left === true
            ? { scrollsLeft: true }
            : {}),
          ...(touch.scrollsSideways?.right === true
            ? { scrollsRight: true }
            : {}),
        })
      })
      .on('touchmove', processTouchMoveEvent(lens, actions))
      .on('touchcancel', _ => clearSwipeState<State, Event>(lens))
      .on('touchend', _ => clearSwipeState<State, Event>(lens))
}

function processTouchMoveEvent<State, Event>(
  lens: Lens<State, SwipeState>,
  actions: SwipeActions<State, Event>,
): (touches: readonly TouchData[]) => Effect<State, Event, EventResult> {
  return (touches: readonly TouchData[]) => {
    if (touches.length !== 1) return noop<State, Event>()

    return getSwipeState<State, Event>(lens).flatMap(swipeState => {
      if (swipeState === null) return noop<State, Event>()

      const touch = touches[0]
      const xDistance = touch.clientX - swipeState.startX
      const yDistance = touch.clientY - swipeState.startY

      let direction: SwipeDirection
      let distance: number

      if (Math.abs(xDistance) >= Math.abs(yDistance)) {
        distance = Math.abs(xDistance)
        direction = xDistance >= 0 ? 'right' : 'left'
      } else {
        distance = Math.abs(yDistance)
        direction = yDistance >= 0 ? 'down' : 'up'
      }

      const effect = actions[direction]
      if (effect === undefined) return noop<State, Event>()
      // Content that scrolls sideways keeps the gesture: a swipe right is the
      // scroll's while it is not at its left end, a swipe left while it is not
      // at its right end.
      if (
        (direction === 'right' && swipeState.scrollsLeft === true) ||
        (direction === 'left' && swipeState.scrollsRight === true)
      )
        return noop<State, Event>()

      const threshold =
        actions.distanceThreshold ?? DEFAULT_SWIPE_DISTANCE_THRESHOLD

      if (distance >= threshold) {
        return setSwipeState<State, Event>(lens, null)
          .and(effect)
          .map<EventResult>(_ => ({ preventDefault: true }))
      }

      // Under threshold, but this is a direction we handle and the finger is
      // still down -- keep the default suppressed so the gesture can finish.
      return pure<State, Event, EventResult>({ preventDefault: true })
    })
  }
}

/**
 * `onSwipe` and per-direction shorthands with the lens already applied --
 * build once per application, then use them anywhere a view needs a gesture.
 */
export function makeSwipes<State, Event>(lens: Lens<State, SwipeState>) {
  return {
    onSwipe(actions: SwipeActions<State, Event>) {
      return onSwipe<State, Event>(lens, actions)
    },
    onSwipeRight(
      effect: Effect<State, Event, void>,
      options?: Omit<SwipeActions<State, Event>, SwipeDirection>,
    ) {
      return onSwipe<State, Event>(lens, { ...options, right: effect })
    },
    onSwipeLeft(
      effect: Effect<State, Event, void>,
      options?: Omit<SwipeActions<State, Event>, SwipeDirection>,
    ) {
      return onSwipe<State, Event>(lens, { ...options, left: effect })
    },
    onSwipeUp(
      effect: Effect<State, Event, void>,
      options?: Omit<SwipeActions<State, Event>, SwipeDirection>,
    ) {
      return onSwipe<State, Event>(lens, { ...options, up: effect })
    },
    onSwipeDown(
      effect: Effect<State, Event, void>,
      options?: Omit<SwipeActions<State, Event>, SwipeDirection>,
    ) {
      return onSwipe<State, Event>(lens, { ...options, down: effect })
    },
  }
}
