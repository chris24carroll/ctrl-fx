/** Reading and updating the application state. */
import { suspend, type Effect } from './effect'

/**
 * An effect describing a read of the current application state. Because state updates are
 * themselves effects sequenced in order, the value produced reflects all
 * `updateState` effects that appear earlier in the same effect chain.
 */
export function getState<State, Event>(): Effect<State, Event, State> {
  return suspend({ _type: 'GetState', input: undefined })
}

/** An effect describing a state update via `f`. */
export function updateState<State, Event>(
  f: (state: State) => State,
): Effect<State, Event, void> {
  return suspend({ _type: 'UpdateState', input: f })
}

/**
 * `updateState`, but the resulting DOM commit runs inside
 * `document.startViewTransition`, so the browser crossfades (or animates, per
 * your `::view-transition-old`/`::view-transition-new` CSS) between the old and
 * new DOM. Falls back to an ordinary synchronous commit in browsers that don't
 * support it.
 *
 * The state itself still updates synchronously -- `getState` and the rest of
 * the effect chain see the new value immediately. Only the DOM lags, by the one
 * frame the browser takes to snapshot the old view. So an effect sequenced after
 * this one that *reads or touches the DOM* -- `focusElement`, `scrollElement`,
 * measurement -- sees the pre-update DOM; wrap it in `afterCommit` to have it
 * run once the new DOM is in place. `onRender` is unaffected: it fires inside
 * the transition, once the new DOM exists.
 *
 * Further updates to the same component arriving during that frame are
 * coalesced into the same transition and committed from the latest state, so a
 * burst of updates animates once.
 */
export function updateStateWithViewTransition<State, Event>(
  f: (state: State) => State,
): Effect<State, Event, void> {
  return suspend({ _type: 'PerformViewTransition', input: f })
}
