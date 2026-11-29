import type { IndexQuery } from '../effects/db/effect'
import type { TestIndex } from '../effects/db/testdb'
import type { IndexKeyPath } from '../effects/db/keypath'
import type { JsonValue } from '../utils/json'
import { compareKeys, isValidKey } from './idbkeys'

/**
 * Reads through an index in the test interpreter's fake database. The fake
 * keeps no index of its own: it works out each record's index keys when asked,
 * with IndexedDB's rules, so a record is found exactly where the real database
 * would find it and in the order it would come.
 */

function valueAt(record: JsonValue, path: string): unknown {
  let current: unknown = record
  for (const part of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

function indexKeys(record: JsonValue, keyPath: IndexKeyPath): IDBValidKey[] {
  if (keyPath._type === 'MultiIndex') {
    const parts = [keyPath.first, keyPath.second, ...keyPath.rest].map(p =>
      valueAt(record, p),
    )
    return isValidKey(parts) ? [parts] : []
  }
  const value = valueAt(record, keyPath.value)
  if (keyPath.multiEntry && Array.isArray(value)) {
    // One entry per distinct valid element.
    const keys: IDBValidKey[] = []
    for (const element of value) {
      if (isValidKey(element) && !keys.some(k => compareKeys(k, element) === 0))
        keys.push(element)
    }
    return keys
  }
  return isValidKey(value) ? [value] : []
}

function inRange(key: IDBValidKey, query: IndexQuery): boolean {
  if (query.equals !== undefined) return compareKeys(key, query.equals) === 0
  const { lower, upper, lowerOpen, upperOpen } = query.range ?? {}
  if (lower !== undefined) {
    const c = compareKeys(key, lower)
    if (lowerOpen ? c <= 0 : c < 0) return false
  }
  if (upper !== undefined) {
    const c = compareKeys(key, upper)
    if (upperOpen ? c >= 0 : c > 0) return false
  }
  return true
}

/** `records` is the store's map, keyed by the primary key in JSON. */
export function queryIndex(
  records: ReadonlyMap<string, JsonValue>,
  index: TestIndex,
  query: IndexQuery,
): JsonValue[] {
  const entries: {
    key: IDBValidKey
    primary: IDBValidKey
    record: JsonValue
  }[] = []
  for (const [serialized, record] of records) {
    const primary = JSON.parse(serialized) as IDBValidKey
    for (const key of indexKeys(record, index.keyPath)) {
      if (inRange(key, query)) entries.push({ key, primary, record })
    }
  }
  // Index key first, then primary key; descending is exactly the reverse.
  entries.sort(
    (a, b) => compareKeys(a.key, b.key) || compareKeys(a.primary, b.primary),
  )
  if (query.direction === 'descending') entries.reverse()
  const limited =
    query.limit === undefined
      ? entries
      : entries.slice(0, Math.max(0, query.limit))
  return limited.map(e => e.record)
}
