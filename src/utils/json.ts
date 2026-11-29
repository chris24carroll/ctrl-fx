/**
 * JSON: a type for it, and a small decoder that turns an unknown value into a
 * typed one.
 *
 * `JsonValue` describes what parsed JSON can be, and is what `db/` stores. The
 * rest is the decoder, grown from a sketch that sat commented out in the old
 * `json/index.ts`.
 *
 * Two things shape the design:
 *
 * A failure says *where* it happened, not just that it happened. `Invalid`
 * carries a path of steps from the root, so a bad field three levels down
 * reports `addresses[2].zip` rather than "bad input". Each combinator prepends
 * its own step as the failure travels back up.
 *
 * Decoding stops at the first failure rather than collecting every problem.
 * That keeps `Invalid` a single record instead of a list, which is the whole
 * reason this file stays short. Accumulating all failures is a real feature and
 * a different type -- worth adding deliberately, not by accident.
 *
 * No imports, by design: this is a leaf, like `lens.ts` and `result.ts`.
 */

/** The scalars JSON allows. */
export type JsonPrimitive = string | number | boolean | null

/** Any value that can appear in parsed JSON. */
export type JsonValue =
  JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }

// --- results ----------------------------------------------------------------

/** A step into a named field. */
export type DownField = { _tag: 'down_field'; value: string }

/** A step into an array position. */
export type DownArray = { _tag: 'down_array'; index: number }

/** One step of the route from the root of a document to a particular value. */
export type PathElem = DownField | DownArray

export type Valid<A> = {
  _tag: 'valid'
  value: A
}

export type Invalid = {
  _tag: 'invalid'
  path: PathElem[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any
  expectedType: string
  reason: string
}

export type ValidationResult<A> = Valid<A> | Invalid

export function valid<A>(value: A): Valid<A> {
  return { _tag: 'valid', value }
}

export function invalid(
  path: PathElem[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any,
  expectedType: string,
  reason: string,
): Invalid {
  return { _tag: 'invalid', path, value, expectedType, reason }
}

/** Wraps a field name as a single-step path. */
export function fieldToPath(field: string): PathElem[] {
  return [{ _tag: 'down_field', value: field }]
}

/** Renders a path the way it would be written in code: `a.b[2].c`. */
export function formatPath(path: readonly PathElem[]): string {
  return path
    .map(elem =>
      elem._tag === 'down_field' ? `.${elem.value}` : `[${elem.index}]`,
    )
    .join('')
    .replace(/^\./, '')
}

/** What to call a value in an error message. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function typeName(value: any): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

// --- the validator ----------------------------------------------------------

export interface Validator<A> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run(value: any): ValidationResult<A>

  map<B>(f: (a: A) => B): Validator<B>

  andThen<B>(f: (a: A) => ValidationResult<B>): Validator<B>
}

/** A validator of any type, for the shared methods that only touch `this`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyValidator = Validator<any>

/**
 * Built once, at module load, and spread into every validator -- the same
 * arrangement the effects use. Both methods read `this.run` and capture
 * nothing, so there is no reason to rebuild them per validator.
 */
const validatorMethods = {
  map(this: AnyValidator, f: (a: unknown) => unknown): AnyValidator {
    // The arrow captures `this` from the call, so the methods stay shareable
    // without an alias.
    return validator(value => {
      const result = this.run(value)
      return result._tag === 'valid' ? valid(f(result.value)) : result
    })
  },

  andThen(
    this: AnyValidator,
    f: (a: unknown) => ValidationResult<unknown>,
  ): AnyValidator {
    return validator(value => {
      const result = this.run(value)
      return result._tag === 'valid' ? f(result.value) : result
    })
  },
}

/** Builds a validator from the one function that does the work. */
export function validator<A>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run: (value: any) => ValidationResult<A>,
): Validator<A> {
  return { run, ...validatorMethods } as Validator<A>
}

/** A validator for one primitive, checked with `typeof`. */
function primitive<A>(expected: string, ok: (value: unknown) => boolean) {
  return validator<A>(value =>
    ok(value)
      ? valid(value as A)
      : invalid(
          [],
          value,
          expected,
          `expected ${expected}, got ${typeName(value)}`,
        ),
  )
}

export const stringValidator = primitive<string>(
  'string',
  value => typeof value === 'string',
)

export const numberValidator = primitive<number>(
  'number',
  value => typeof value === 'number' && Number.isFinite(value),
)

export const booleanValidator = primitive<boolean>(
  'boolean',
  value => typeof value === 'boolean',
)

export const nullValidator = primitive<null>('null', value => value === null)

export const undefinedValidator = primitive<undefined>(
  'undefined',
  value => value === undefined,
)

export const intValidator = primitive<number>('int', value =>
  Number.isInteger(value),
)

// --- combinators ------------------------------------------------------------

/**
 * Accepts whatever either alternative accepts.
 *
 * On failure it reports both expectations, because neither branch is the one
 * that "should" have matched -- saying only `string` when `string | undefined`
 * was wanted would misdescribe the contract.
 */
export function or<L, R>(
  left: Validator<L>,
  right: Validator<R>,
): Validator<L | R> {
  return validator<L | R>(value => {
    const leftResult = left.run(value)
    if (leftResult._tag === 'valid') return leftResult

    const rightResult = right.run(value)
    if (rightResult._tag === 'valid') return rightResult

    const expected = `${leftResult.expectedType} | ${rightResult.expectedType}`
    return invalid(
      [],
      value,
      expected,
      `expected ${expected}, got ${typeName(value)}`,
    )
  })
}

/** Accepts an array whose every element `item` accepts. */
export function arrayValidator<A>(item: Validator<A>): Validator<A[]> {
  return validator(value => {
    if (!Array.isArray(value)) {
      return invalid(
        [],
        value,
        'array',
        `expected array, got ${typeName(value)}`,
      )
    }

    const decoded: A[] = []

    for (let index = 0; index < value.length; index++) {
      const result = item.run(value[index])
      if (result._tag === 'invalid') {
        return {
          ...result,
          path: [{ _tag: 'down_array', index }, ...result.path],
        }
      }
      decoded.push(result.value)
    }

    return valid(decoded)
  })
}

/** One named field of an object, and what its value has to be. */
export type FieldValidator<K extends string, A> = {
  readonly field: K
  readonly validator: Validator<A>
}

/** Pairs a field name with a validator, for `objectValidator`. */
export function downField<K extends string, A>(
  field: K,
  validator: Validator<A>,
): FieldValidator<K, A> {
  return { field, validator }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFieldValidator = FieldValidator<string, any>

type FieldTypes<Fs extends readonly AnyFieldValidator[]> = {
  [F in Fs[number] as F['field']]: F extends FieldValidator<string, infer A>
    ? A
    : never
}

/** Flattens an intersection into one object type, keeping optionality. */
type Flatten<T> = { [K in keyof T]: T[K] }

/**
 * The object type a list of field validators decodes to.
 *
 * A field whose validator admits `undefined` becomes *optional* rather than
 * required-and-possibly-undefined. That is what makes the obvious spelling,
 * `downField('c', or(stringValidator, undefinedValidator))`, produce `c?: string`
 * instead of `c: string | undefined`.
 */
export type Decoded<Fs extends readonly AnyFieldValidator[]> = Flatten<
  {
    [
      K in keyof FieldTypes<Fs> as undefined extends FieldTypes<Fs>[K]
        ? never
        : K
    ]: FieldTypes<Fs>[K]
  } & {
    [
      K in keyof FieldTypes<Fs> as undefined extends FieldTypes<Fs>[K]
        ? K
        : never
    ]?: FieldTypes<Fs>[K]
  }
>

/** Accepts an object with the given fields, and decodes it to a typed one. */
export function objectValidator<Fs extends readonly AnyFieldValidator[]>(
  ...fields: Fs
): Validator<Decoded<Fs>> {
  return validator(value => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return invalid(
        [],
        value,
        'object',
        `expected object, got ${typeName(value)}`,
      )
    }

    const record = value as Record<string, unknown>
    const decoded: Record<string, unknown> = {}

    for (const { field, validator: fieldValidator } of fields) {
      const result = fieldValidator.run(record[field])

      if (result._tag === 'invalid') {
        return { ...result, path: [...fieldToPath(field), ...result.path] }
      }

      // An absent optional field stays absent. Writing `undefined` in would
      // make `{}` decode to `{ c: undefined }`, which is a different value and
      // compares unequal.
      if (result.value !== undefined) {
        decoded[field] = result.value
      }
    }

    return valid(decoded as Decoded<Fs>)
  })
}

// --- the entry point --------------------------------------------------------

/**
 * Parses `text` as JSON and decodes it with `validator`.
 *
 * A syntax error comes back as an `Invalid` with an empty path, so a caller has
 * one failure shape to handle rather than a thrown exception on one path and a
 * result on the other.
 *
 * ```ts
 * const bookValidator = objectValidator(
 *   downField('title', stringValidator),
 *   downField('pages', intValidator),
 *   downField('subtitle', or(stringValidator, undefinedValidator)),
 * )
 *
 * const result = parseJson(body, bookValidator)
 *
 * switch (result._tag) {
 *   case 'valid':
 *     // { title: string; pages: number; subtitle?: string }
 *     return result.value.title
 *
 *   case 'invalid':
 *     // 'pages: expected int, got string'
 *     return `${formatPath(result.path)}: ${result.reason}`
 * }
 * ```
 */
export function parseJson<A>(
  text: string,
  validator: Validator<A>,
): ValidationResult<A> {
  let parsed: unknown

  try {
    parsed = JSON.parse(text)
  } catch (err) {
    return invalid(
      [],
      text,
      'json',
      err instanceof Error ? err.message : `${err}`,
    )
  }

  return validator.run(parsed)
}
