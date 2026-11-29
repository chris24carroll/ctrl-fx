/**
 * Re-typing an effect for a different context.
 *
 * Both functions walk the effect tree. Most operations pass straight through --
 * an `Alert` says nothing about `State` or `Event`, so it needs no change. The
 * cases that are written out are the ones carrying a nested effect or a
 * handler, which have to be rebuilt around the mapped inner effect.
 *
 * The exhaustive `case` lists are deliberate rather than a `default`: adding an
 * operation that nests an effect and forgetting to map it would silently leak
 * the child's State or Event into the parent, and the compiler catches that
 * only if every operation must be named.
 */
import { flatMap, pure, type Effect } from './effect'
import { afterCommit, async, fireEvent, product, scheduleTask } from './control'
import { subscribeToBroadcastChannel } from './broadcast'
import { observeElementSize } from './elementsize'
import { subscribeToMediaQuery } from './mediaquery'
import { getState, updateState, updateStateWithViewTransition } from './state'
import type { Lens } from '../utils/lens'

/**
 * Transforms the `Event` type of an effect by mapping each fired event through `f`.
 * Used when composing components: a child component fires `EventA`, and the
 * parent needs to convert those into its own `EventB` before wiring them up.
 * You rarely need to call this directly — `ComponentElement.onEvent` handles it.
 */
export function mapEvent<State, EventA, EventB, R>(
  effect: Effect<State, EventA, R>,
  f: (eventA: EventA) => EventB,
): Effect<State, EventB, R> {
  return handleEvent(effect, eventA => fireEvent<State, EventB>(f(eventA)))
}

/**
 * Replaces each event the effect fires with the effect `f` returns for it.
 * `mapEvent` is this with `f` firing the mapped event again; use this directly
 * when the events should instead be dealt with where the effect runs -- by a
 * host that owns state the effect's author knows nothing about, say.
 */
export function handleEvent<State, EventA, EventB, R>(
  effect: Effect<State, EventA, R>,
  f: (eventA: EventA) => Effect<State, EventB, void>,
): Effect<State, EventB, R> {
  switch (effect._type) {
    case 'Return': {
      return pure(effect.value)
    }

    case 'FlatMap': {
      return flatMap(handleEvent(effect.effect, f), x => {
        return handleEvent(effect.next(x), f)
      })
    }

    case 'Suspend': {
      switch (effect.operation._type) {
        case 'Alert':
        case 'CancelTask':
        case 'ClearAppBadge':
        case 'ClearStorage':
        case 'Confirm':
        case 'CustomEffect':
        case 'Download':
        case 'FocusElement':
        case 'GenerateUuid':
        case 'RememberFocus':
        case 'RestoreFocus':
        case 'GetLocation':
        case 'GetNotificationPermission':
        case 'RequestNotificationPermission':
        case 'GetState':
        case 'GetStorageItem':
        case 'GetTime':
        case 'IsOnline':
        case 'GetViewportSize':
        case 'GetRandom':
        case 'Log':
        case 'PostBroadcastMessage':
        case 'Prompt':
        case 'MakeHttpRequest':
        case 'MatchesMediaQuery':
        case 'MeasureElement':
        case 'MeasureElements':
        case 'Go':
        case 'OpenDatabase':
        case 'PushState':
        case 'ReplaceState':
        case 'RemoveStorageItem':
        case 'ReadClipboard':
        case 'RunDbTransaction':
        case 'GetWindowScrollPosition':
        case 'ScrollElement':
        case 'ScrollIntoView':
        case 'ScrollWindow':
        case 'SetScrollRestoration':
        case 'SetAppBadge':
        case 'SetDocumentTitle':
        case 'SetStorageItem':
        case 'SetTimeout':
        case 'UpdateState':
        case 'PerformViewTransition':
        case 'WriteClipboard': {
          return effect as Effect<State, EventB, R>
        }

        case 'SubscribeToBroadcastChannel': {
          return subscribeToBroadcastChannel(
            effect.operation.input.channel,
            msg => handleEvent(effect.operation.input.handler(msg), f),
            effect.operation.input.taskId,
          ) as Effect<State, EventB, R>
        }

        case 'ObserveElementSize': {
          return observeElementSize(
            effect.operation.input.selector,
            size => handleEvent(effect.operation.input.handler(size), f),
            effect.operation.input.taskId,
          ) as Effect<State, EventB, R>
        }

        case 'SubscribeToMediaQuery': {
          return subscribeToMediaQuery(
            effect.operation.input.query,
            matches => handleEvent(effect.operation.input.handler(matches), f),
            effect.operation.input.taskId,
          ) as Effect<State, EventB, R>
        }

        case 'ScheduleTask': {
          return scheduleTask(
            handleEvent(effect.operation.input.task, f),
            effect.operation.input.initialDelayInMillis,
            effect.operation.input.repeatIntervalInMillis,
            effect.operation.input.taskId,
          ) as Effect<State, EventB, R>
        }

        case 'AfterCommit': {
          return afterCommit(handleEvent(effect.operation.input, f)) as Effect<
            State,
            EventB,
            R
          >
        }

        case 'Async': {
          return async(
            handleEvent(effect.operation.input.effect, f),
            effect.operation.input.delayInMillis,
          ) as Effect<State, EventB, R>
        }

        case 'Product': {
          return product(
            handleEvent(effect.operation.input[0], f),
            handleEvent(effect.operation.input[1], f),
          ) as Effect<State, EventB, R>
        }

        case 'FireEvent': {
          return f(effect.operation.input) as Effect<State, EventB, R>
        }
      }
    }
  }
}

/**
 * Adapts an effect written against a sub-state `StateA` so it can run in a
 * parent context with state `StateB`. The lens provides the `get`/`set`
 * functions that translate between the two state shapes.
 * Used when composing components whose effects operate on a slice of a larger state.
 */
export function mapState<StateA, StateB, Event, R>(
  effect: Effect<StateA, Event, R>,
  lens: Lens<StateB, StateA>,
): Effect<StateB, Event, R> {
  switch (effect._type) {
    case 'Return': {
      return pure(effect.value)
    }

    case 'FlatMap': {
      return flatMap(mapState(effect.effect, lens), x => {
        return mapState(effect.next(x), lens)
      })
    }

    case 'Suspend': {
      switch (effect.operation._type) {
        case 'Alert':
        case 'CancelTask':
        case 'ClearAppBadge':
        case 'ClearStorage':
        case 'Confirm':
        case 'CustomEffect':
        case 'Download':
        case 'FireEvent':
        case 'FocusElement':
        case 'GenerateUuid':
        case 'RememberFocus':
        case 'RestoreFocus':
        case 'GetLocation':
        case 'GetNotificationPermission':
        case 'RequestNotificationPermission':
        case 'PostBroadcastMessage':
        case 'Prompt':
        case 'GetStorageItem':
        case 'GetTime':
        case 'IsOnline':
        case 'GetViewportSize':
        case 'GetRandom':
        case 'Log':
        case 'MakeHttpRequest':
        case 'MatchesMediaQuery':
        case 'MeasureElement':
        case 'MeasureElements':
        case 'Go':
        case 'OpenDatabase':
        case 'PushState':
        case 'ReplaceState':
        case 'RemoveStorageItem':
        case 'ReadClipboard':
        case 'RunDbTransaction':
        case 'GetWindowScrollPosition':
        case 'ScrollElement':
        case 'ScrollIntoView':
        case 'ScrollWindow':
        case 'SetScrollRestoration':
        case 'SetAppBadge':
        case 'SetDocumentTitle':
        case 'SetStorageItem':
        case 'SetTimeout':
        case 'WriteClipboard': {
          return effect as Effect<StateB, Event, R>
        }

        case 'SubscribeToBroadcastChannel': {
          return subscribeToBroadcastChannel(
            effect.operation.input.channel,
            msg => mapState(effect.operation.input.handler(msg), lens),
            effect.operation.input.taskId,
          ) as Effect<StateB, Event, R>
        }

        case 'ObserveElementSize': {
          return observeElementSize(
            effect.operation.input.selector,
            size => mapState(effect.operation.input.handler(size), lens),
            effect.operation.input.taskId,
          ) as Effect<StateB, Event, R>
        }

        case 'SubscribeToMediaQuery': {
          return subscribeToMediaQuery(
            effect.operation.input.query,
            matches => mapState(effect.operation.input.handler(matches), lens),
            effect.operation.input.taskId,
          ) as Effect<StateB, Event, R>
        }

        case 'AfterCommit': {
          return afterCommit(mapState(effect.operation.input, lens)) as Effect<
            StateB,
            Event,
            R
          >
        }

        case 'Async': {
          return async(
            mapState(effect.operation.input.effect, lens),
            effect.operation.input.delayInMillis,
          ) as Effect<StateB, Event, R>
        }

        case 'ScheduleTask': {
          return scheduleTask(
            mapState(effect.operation.input.task, lens),
            effect.operation.input.initialDelayInMillis,
            effect.operation.input.repeatIntervalInMillis,
            effect.operation.input.taskId,
          ) as Effect<StateB, Event, R>
        }

        case 'Product': {
          return product(
            mapState(effect.operation.input[0], lens),
            mapState(effect.operation.input[1], lens),
          ) as Effect<StateB, Event, R>
        }

        // These two rebuild the operation rather than passing it through,
        // which is why each names its own builder: the effect that goes in
        // decides the one that comes out, and a case left unhandled is a
        // compile error rather than an update that quietly stops animating.
        case 'UpdateState': {
          const stateAUpdate = effect.operation.input as (
            stateA: StateA,
          ) => StateA
          return updateState((stateB: StateB) =>
            lens.set(stateB, stateAUpdate(lens.get(stateB))),
          ) as Effect<StateB, Event, R>
        }

        case 'PerformViewTransition': {
          const stateAUpdate = effect.operation.input as (
            stateA: StateA,
          ) => StateA
          return updateStateWithViewTransition((stateB: StateB) =>
            lens.set(stateB, stateAUpdate(lens.get(stateB))),
          ) as Effect<StateB, Event, R>
        }

        case 'GetState': {
          return getState<StateB, Event>().map(b =>
            lens.get(b),
          ) as unknown as Effect<StateB, Event, R>
        }
      }
    }
  }
}
