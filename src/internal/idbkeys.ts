/**
 * IndexedDB's key ordering and validity rules, for the test interpreter's fake
 * indexes. Binary keys are left out: values here are JSON.
 */

/** Valid keys: numbers (not NaN), strings, valid dates, and arrays of valid keys. */
export function isValidKey(value: unknown): value is IDBValidKey {
  if (typeof value === 'number') return !Number.isNaN(value)
  if (typeof value === 'string') return true
  if (value instanceof Date) return !Number.isNaN(value.getTime())
  if (Array.isArray(value)) return value.every(isValidKey)
  return false
}

// Keys of different types order: number < date < string < binary < array.
function rank(key: IDBValidKey): number {
  if (typeof key === 'number') return 1
  if (key instanceof Date) return 2
  if (typeof key === 'string') return 3
  return 5
}

/** Negative, zero or positive, as IndexedDB orders `a` and `b`. */
export function compareKeys(a: IDBValidKey, b: IDBValidKey): number {
  const ra = rank(a)
  const rb = rank(b)
  if (ra !== rb) return ra < rb ? -1 : 1

  if (typeof a === 'number' && typeof b === 'number') {
    return a < b ? -1 : a > b ? 1 : 0
  }
  if (a instanceof Date && b instanceof Date) {
    return compareKeys(a.getTime(), b.getTime())
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return a < b ? -1 : a > b ? 1 : 0
  }
  const xs = a as readonly IDBValidKey[]
  const ys = b as readonly IDBValidKey[]
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const c = compareKeys(xs[i]!, ys[i]!)
    if (c !== 0) return c
  }
  return xs.length < ys.length ? -1 : xs.length > ys.length ? 1 : 0
}
