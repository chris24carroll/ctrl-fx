/**
 * Type-level helpers, and the runtime constructors that go with them.
 *
 * `Integer` is a branded number, so `int()` is the only way to make one and a
 * function taking an `Integer` cannot be handed an arbitrary float. The rest
 * are pure type machinery.
 */

export type Integer = number & { __brand: 'Integer' }

export function int(n: number): Integer {
  if (Number.isInteger(n)) return n as Integer
  else throw new Error(`Not an integer: ${n}`)
}

export function stringToInt(s: string): number | undefined {
  const result = Number.parseInt(s)
  if (Number.isNaN(result)) {
    return undefined
  } else {
    return result
  }
}

// returns false but lets us narrow types
export function isNever<A>(): [A] extends [never] ? true : false {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return false as any
}

export type NonEmptyArray<A> = [A, ...A[]]

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export type DeepReadonly<T> = T extends Function
  ? T
  : T extends Array<infer U>
    ? ReadonlyArray<DeepReadonly<U>>
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T
