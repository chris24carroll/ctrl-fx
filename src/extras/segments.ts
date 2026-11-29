/**
 * Turns one path segment into a value, or returns `undefined` when the segment
 * is not a valid one. A route whose segment fails to parse does not match.
 */
export type SegmentParser<T> = (segment: string) => T | undefined

/** Segment parsers by the name a route pattern uses for them: `:id<int>`. */
export type SegmentParsers = Record<string, SegmentParser<unknown>>

const integerPattern = /^-?\d+$/
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A base-10 integer within the safe range. `"12abc"` and `"1.5"` do not parse. */
export const int: SegmentParser<number> = segment => {
  if (!integerPattern.test(segment)) return undefined
  const value = Number(segment)
  return Number.isSafeInteger(value) ? value : undefined
}

/** A canonically formatted UUID, returned as given. */
export const uuid: SegmentParser<string> = segment =>
  uuidPattern.test(segment) ? segment : undefined

/** The segment as it appears in the path; what an untyped `:name` uses. */
export const string: SegmentParser<string> = segment => segment

/**
 * `true`, `false`, or an empty value, which is how a flag like `?dark` reaches
 * a parser. Compared without regard to case.
 */
export const boolean: SegmentParser<boolean> = segment => {
  switch (segment.toLowerCase()) {
    case '':
    case 'true':
      return true
    case 'false':
      return false
    default:
      return undefined
  }
}

export const builtinSegmentParsers = { int, uuid, string, boolean }
