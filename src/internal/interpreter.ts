import type { Effect } from '../effects'
import type { TaskRegistry } from './taskreg'

export type SetStateOptions = {
  /** Commit the resulting DOM change inside a view transition. See `updateStateWithViewTransition` in effects.ts. */
  readonly transition?: boolean
}

export type Callbacks<State, Event, A> = {
  onComplete: (a: A) => void
  onFireEvent: (event: Event) => void
  getState: () => State
  setState: (state: State, options?: SetStateOptions) => void
  /**
   * Runs `effect` once the DOM reflects the current state. See `afterCommit`
   * in effects/control.ts.
   */
  afterCommit: (effect: Effect<State, Event, void>) => void
}

export type Interpreter = <State, Event, A>(
  effect: Effect<State, Event, A>,
  callbacks: Callbacks<State, Event, A>,
  taskRegistry: TaskRegistry,
) => void
