/**
 * The two helpers that belong to no larger subject.
 *
 * Kept together and named rather than left in a general `utils` file, so that
 * adding a third means deciding where it goes.
 */

export function identity<A>(value: A): A {
  return value
}

export function filterNot<A>(
  value: A | undefined,
  f: (a: A) => boolean,
): A | undefined {
  if (value !== undefined) {
    return f(value) ? undefined : value
  } else {
    return undefined
  }
}
