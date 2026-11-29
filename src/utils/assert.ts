/**
 * Helpers that stop the program, or convince the compiler something holds.
 *
 * All three are about the gap between what the types say and what is actually
 * known: `todo` marks a branch not written yet, `assertDefined` narrows away a
 * null the caller knows cannot happen, and `exhaustivenessCheck` fails to
 * compile when a union grows a case a switch does not handle.
 */

export const todo: () => never = () => {
  throw new Error('Unimplemented')
}

export function assertDefined<A>(
  value: A,
  msg: string | undefined = undefined,
): asserts value is NonNullable<A> {
  if (value === null || value === undefined) {
    throw new Error(msg ? msg : 'assertDefined failed')
  }
}

export function exhaustivenessCheck(value: never): never {
  throw new Error(`Unhandled: ${value}`)
}
