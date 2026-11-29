/**
 * Sequencing, concurrency and scheduling -- the effects that are *about* other
 * effects rather than about the outside world.
 */
import { pure, suspend, type Effect } from './effect'
import type { TaskId } from './platform'

/** An Effect that does nothing. */
export function noop<State, Event>(): Effect<State, Event, void> {
  return pure(undefined)
}

/**
 * An effect describing fire-and-forget async dispatch of `effect`.
 * The chain continues without waiting for `effect` to complete.
 * Use `scheduleTask` instead if you need cancellation or debounce/repeat behaviour.
 */
export function async<State, Event>(
  effect: Effect<State, Event, void>,
  delayInMillis: number = 0,
): Effect<State, Event, void> {
  return suspend({ _type: 'Async', input: { effect, delayInMillis } })
}

/**
 * An effect describing `effect` to be run once the DOM reflects the current
 * state -- immediately if it already does, otherwise at the end of the redraw
 * that is in progress or waiting on a view transition. The chain continues
 * without waiting for `effect`.
 *
 * Use it for anything that acts on the rendered page -- scrolling, focusing,
 * measuring -- after `updateStateWithViewTransition`, whose DOM change has not
 * happened yet when the next effect in the chain runs.
 */
export function afterCommit<State, Event>(
  effect: Effect<State, Event, void>,
): Effect<State, Event, void> {
  return suspend({ _type: 'AfterCommit', input: effect })
}

/** An effect describing a delay of `delayInMilliseconds` ms before continuing the chain. */
export function setTimeout<State, Event>(
  delayInMilliseconds: number,
): Effect<State, Event, void> {
  return suspend({ _type: 'SetTimeout', input: delayInMilliseconds })
}

/**
 * An effect describing the scheduling of `task` to run after `initialDelayInMillis` milliseconds.
 *
 * If `taskId` is provided and a task with that id is already pending, the
 * pending task is cancelled and replaced. This makes `scheduleTask` the
 * idiomatic way to implement debouncing: use the same `taskId` on
 * every keystroke and only the final one will fire.
 *
 * @param repeatIntervalInMillis If provided, the task repeats on this interval
 *   indefinitely after the initial delay. Cancel with `cancelTask`.
 * @param taskId Stable identifier used to cancel-and-reschedule. Create one
 *   with `taskId('name')` and store it as a module-level constant.
 * @returns The TaskId of the newly scheduled task.
 */
export function scheduleTask<State, Event>(
  task: Effect<State, Event, void>,
  initialDelayInMillis: number,
  repeatIntervalInMillis: number | undefined,
  taskId: TaskId | undefined,
): Effect<State, Event, TaskId> {
  return suspend({
    _type: 'ScheduleTask',
    input: { task, initialDelayInMillis, repeatIntervalInMillis, taskId },
  })
}

/** An effect describing the cancellation of a previously scheduled task. */
export function cancelTask<State, Event>(
  taskId: TaskId,
): Effect<State, Event, void> {
  return suspend({ _type: 'CancelTask', input: taskId })
}

/**
 * An effect describing two concurrent sub-effects, returning both results as a tuple `[A, B]`.
 * Both effects share the same initial state snapshot; neither sees state
 * changes made by the other. Use `flatMap` instead when the second effect
 * must observe state updates from the first.
 */
export function product<State, Event, A, B>(
  effectA: Effect<State, Event, A>,
  effectB: Effect<State, Event, B>,
): Effect<State, Event, [A, B]> {
  return suspend({ _type: 'Product', input: [effectA, effectB] })
}

/**
 * Maps each element of `as` to an effect and runs them in sequence, collecting
 * all results into an array. Each effect runs after the previous one completes,
 * so state changes from earlier effects are visible to later ones.
 */
export function traverse<State, Event, A, B>(
  as: readonly A[],
  f: (a: A) => Effect<State, Event, B>,
): Effect<State, Event, readonly B[]> {
  const effects = as.map(f)
  if (effects.length === 0) {
    return pure([])
  }

  return effects.reduce(
    (acc, effect) => {
      return product(acc, effect).map(bsAndB => {
        return [...bsAndB[0], bsAndB[1]]
      })
    },
    pure([] as B[]),
  )
}

/**
 * An effect describing a typed component event to be delivered to any `onEvent` listener
 * registered by the parent that mounted this component. Has no effect when
 * used in a top-level application (which has no parent).
 */
export function fireEvent<State, Event>(
  event: Event,
): Effect<State, Event, void> {
  return suspend({ _type: 'FireEvent', input: event })
}
