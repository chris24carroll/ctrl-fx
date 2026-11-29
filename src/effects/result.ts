/**
 * Chaining over an effect whose result is a `Result`.
 *
 * Without this, every step in a chain of fallible effects has to unwrap the
 * `Result` and re-wrap it, and the short-circuit on failure is written out by
 * hand each time. `ResultTransformer` does that once: its `flatMap` runs on the
 * success branch and passes a failure straight through, and `errorFlatMap` does
 * the mirror image.
 */
import { pure, type Effect } from './effect'
import { log } from './browser'
import { failure, success, type Result } from '../utils/result'

/**
 * Wraps an `Effect<State, Event, Result<A, E>>` to allow chaining on the
 * success and error branches without manually unwrapping the `Result` at each
 * step. Methods like `flatMap` and `errorFlatMap` short-circuit on the other
 * branch. Call `.value` to get the underlying effect back.
 */
export class ResultTransformer<State, Event, A, E> {
  /** The underlying wrapped effect. */
  readonly value: Effect<State, Event, Result<A, E>>

  constructor(value: Effect<State, Event, Result<A, E>>) {
    this.value = value
  }

  /** Transforms the success value. */
  map<B>(f: (a: A) => B): ResultTransformer<State, Event, B, E> {
    return new ResultTransformer(
      this.value.map(res => {
        return res.map(f)
      }),
    )
  }

  /** Replaces the success value with `b`. */
  as<B>(b: B): ResultTransformer<State, Event, B, E> {
    return new ResultTransformer(
      this.value.map(res => {
        return res.map(_ => b)
      }),
    )
  }

  /** Discards the success value. */
  void(): ResultTransformer<State, Event, void, E> {
    return new ResultTransformer(
      this.value.map(res => {
        return res.map(_ => {})
      }),
    )
  }

  /** Discards the error value. */
  errorVoid(): ResultTransformer<State, Event, A, void> {
    return this.errorMap(_ => {})
  }

  /** Chains on success, short-circuits on failure. */
  flatMap<B>(
    f: (a: A) => Effect<State, Event, Result<B, E>>,
  ): ResultTransformer<State, Event, B, E> {
    return new ResultTransformer<State, Event, B, E>(
      this.value.flatMap<Result<B, E>>(res => {
        switch (res._tag) {
          case 'failure':
            return pure(failure(res.error))

          case 'success':
            return f(res.value)
        }
      }),
    )
  }

  /** Like `flatMap` but `f` returns an unwrapped Effect rather than an Effect of Result. */
  semiFlatMap<B>(
    f: (a: A) => Effect<State, Event, B>,
  ): ResultTransformer<State, Event, B, E> {
    return new ResultTransformer<State, Event, B, E>(
      this.value.flatMap<Result<B, E>>(res => {
        switch (res._tag) {
          case 'failure':
            return pure(failure(res.error))

          case 'success':
            return f(res.value).map(b => success<B, E>(b))
        }
      }),
    )
  }

  /** Sequences on success, short-circuits on failure. */
  and<B>(
    effect: Effect<State, Event, Result<B, E>>,
  ): ResultTransformer<State, Event, B, E> {
    return new ResultTransformer<State, Event, B, E>(
      this.value.flatMap<Result<B, E>>(res => {
        switch (res._tag) {
          case 'failure':
            return pure(failure(res.error))

          case 'success':
            return effect
        }
      }),
    )
  }

  /** Unwraps the Result, returning either the success value or the error. */
  merge(): Effect<State, Event, A | E> {
    return this.value.map(res => res.merge())
  }

  /** Logs the error to the console without changing the Result. */
  logError(): ResultTransformer<State, Event, A, E> {
    return this.errorFlatMap<E>(e => log<State, Event>(e).map(_ => e))
  }

  /** Logs the error and converts it to void. */
  logAndDropError(): ResultTransformer<State, Event, A, void> {
    return this.logError().errorVoid()
  }

  /** Transforms the error value. */
  errorMap<EE>(f: (error: E) => EE): ResultTransformer<State, Event, A, EE> {
    return new ResultTransformer(this.value.map(res => res.errorMap(f)))
  }

  /** Chains on failure, short-circuits on success. */
  errorFlatMap<EE>(
    f: (error: E) => Effect<State, Event, EE>,
  ): ResultTransformer<State, Event, A, EE> {
    return new ResultTransformer<State, Event, A, EE>(
      this.value.flatMap<Result<A, EE>>(res => {
        switch (res._tag) {
          case 'failure':
            return f(res.error).map(e => failure<A, EE>(e))
          case 'success':
            return pure(success(res.value))
        }
      }),
    )
  }
}

/**
 * Lifts an `Effect<State, Event, Result<A, E>>` into a `ResultTransformer` for
 * chaining. Equivalent to `new ResultTransformer(effect)`.
 */
export function resultT<State, Event, A, E>(
  effect: Effect<State, Event, Result<A, E>>,
): ResultTransformer<State, Event, A, E> {
  return new ResultTransformer(effect)
}
