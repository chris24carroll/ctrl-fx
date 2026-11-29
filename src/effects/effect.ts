import { applySupport } from '../utils/apply'
import type { Operation } from './operations'

/**
 * A description of work to be done, not the work itself.
 *
 * Three shapes: `Return` wraps a value, `Suspend` carries one operation for an
 * interpreter to perform, and `FlatMap` sequences an effect with a function
 * producing the next one. Building one runs nothing — an interpreter does that
 * later, which is what makes effects testable by inspection.
 */
export type Effect<State, Event, A> =
  Return<State, Event, A> | Suspend<State, Event, A> | FlatMap<State, Event, A>

type Combinators<State, Event, A> = {
  flatMap<B>(f: (a: A) => Effect<State, Event, B>): Effect<State, Event, B>
  and<B>(effect: Effect<State, Event, B>): Effect<State, Event, B>
  map<B>(f: (a: A) => B): Effect<State, Event, B>
  as<B>(b: B): Effect<State, Event, B>
  void(): Effect<State, Event, void>
  apply<B>(f: (effect: Effect<State, Event, A>) => B): B
  /**
   * `apply`, conditionally. Declared because `applySupport` provides it
   * alongside `apply` -- leaving it off the type would put a method on every
   * effect at runtime that no caller is allowed to see.
   */
  applyIf(
    condition: boolean,
    f: (effect: Effect<State, Event, A>) => Effect<State, Event, A>,
  ): Effect<State, Event, A>
}

export type Return<State, Event, A> = {
  readonly _type: 'Return'
  readonly value: A
} & Combinators<State, Event, A>

export type Suspend<State, Event, A> = {
  readonly _type: 'Suspend'
  readonly operation: Operation<State, Event>
} & Combinators<State, Event, A>

export type FlatMap<State, Event, A> = {
  readonly _type: 'FlatMap'
  // The intermediate type is existential -- whatever `effect` produces is fed
  // straight to `next`, and no caller can observe it.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly effect: Effect<State, Event, any>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly next: (a: any) => Effect<State, Event, A>
} & Combinators<State, Event, A>

/** An effect of any shape, for the shared methods that only touch `this`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEffect = Effect<any, any, any>

/**
 * Built once, at module load, and shared by every effect.
 *
 * They only ever touch `this`, so there is nothing to capture and nothing to
 * build per effect.
 *
 * `map` is implemented as the general case and reused for the `void` result
 * type: passing `undefined` to a function that ignores its argument is
 * harmless, so the two only differ in what the *type* promises.
 */
const combinators = {
  flatMap(this: AnyEffect, f: (a: unknown) => AnyEffect): AnyEffect {
    return flatMap(this, f)
  },
  and(this: AnyEffect, effect: AnyEffect): AnyEffect {
    return flatMap(this, () => effect)
  },
  map(this: AnyEffect, f: (a: unknown) => unknown): AnyEffect {
    return flatMap(this, a => pure(f(a)))
  },
  as(this: AnyEffect, b: unknown): AnyEffect {
    return flatMap(this, () => pure(b))
  },
  void(this: AnyEffect): AnyEffect {
    return flatMap(this, () => pure(undefined))
  },
  ...applySupport<AnyEffect>(),
}

/** An effect that performs nothing and yields `value`. */
export function pure<State, Event, A>(value: A): Effect<State, Event, A> {
  return {
    _type: 'Return',
    value,
    ...combinators,
  } as unknown as Effect<State, Event, A>
}

/**
 * The one place a `Suspend` is built. Every builder in `operations/` is a call
 * to this plus the operation it describes, which is why they are one line each.
 */
export function suspend<State, Event, A>(
  // `NoInfer` because most operations mention neither State nor Event -- a
  // `ReadClipboard` would otherwise pin `Event` to `undefined` from the
  // argument instead of taking it from the builder's declared return type.
  operation: NoInfer<Operation<State, Event>>,
): Effect<State, Event, A> {
  return {
    _type: 'Suspend',
    operation,
    ...combinators,
  } as unknown as Effect<State, Event, A>
}

export function flatMap<State, Event, A, B>(
  effect: Effect<State, Event, A>,
  next: (a: A) => Effect<State, Event, B>,
): Effect<State, Event, B> {
  return {
    _type: 'FlatMap',
    effect,
    next,
    ...combinators,
  } as unknown as Effect<State, Event, B>
}

/** Returns true if `value` is an Effect. */
export function isEffect(value: unknown): value is AnyEffect {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { _type?: unknown }
  switch (candidate._type) {
    case 'Return':
      return Object.prototype.hasOwnProperty.call(value, 'value')
    case 'Suspend':
      return Object.prototype.hasOwnProperty.call(value, 'operation')
    case 'FlatMap':
      return Object.prototype.hasOwnProperty.call(value, 'effect')
    default:
      return false
  }
}
