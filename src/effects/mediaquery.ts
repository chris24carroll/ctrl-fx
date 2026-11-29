/**
 * CSS media queries: reading one, and hearing about it changing.
 *
 * A media query is not a container event, because it is not one event -- it is
 * a family of them, each named by a query string. The container decoder table
 * is keyed on event name alone and has nowhere to put that string, so this
 * takes the shape `subscribeToBroadcastChannel` already uses: a subscription
 * that returns a `TaskId`, torn down with `cancelTask`.
 *
 * The pair is deliberate. A subscription reports changes and says nothing
 * about the present, so an app that needs to render before the first change
 * reads the current answer with `matchesMediaQuery`.
 */
import { suspend, type Effect } from './effect'
import type { TaskId } from './platform'

/** An effect describing a read of whether `query` currently matches. */
export function matchesMediaQuery<State, Event>(
  query: string,
): Effect<State, Event, boolean> {
  return suspend({ _type: 'MatchesMediaQuery', input: query })
}

/**
 * An effect describing a subscription to `query`, calling `handler` with
 * whether it matches each time that changes.
 *
 * Returns the `TaskId` the subscription is registered under; pass one in to
 * replace an existing subscription rather than add a second.
 */
export function subscribeToMediaQuery<State, Event>(
  query: string,
  handler: (matches: boolean) => Effect<State, Event, void>,
  taskId: TaskId | undefined = undefined,
): Effect<State, Event, TaskId> {
  return suspend({
    _type: 'SubscribeToMediaQuery',
    input: { query, handler, taskId },
  })
}
