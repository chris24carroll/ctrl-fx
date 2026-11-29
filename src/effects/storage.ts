/**
 * Web Storage, both areas.
 *
 * Eight builders over one helper: `local` and `session` differ only in which
 * area the operation names, so the pairs are the same call with a different
 * first argument.
 */
import { suspend, type Effect } from './effect'
import type { StorageTarget } from './platform'

function storageEffect<State, Event, A>(
  storage: StorageTarget,
  key: string,
  value: string | undefined,
  tag:
    'GetStorageItem' | 'SetStorageItem' | 'RemoveStorageItem' | 'ClearStorage',
): Effect<State, Event, A> {
  switch (tag) {
    case 'SetStorageItem':
      return suspend({ _type: tag, input: { storage, key, value: value! } })
    case 'ClearStorage':
      return suspend({ _type: tag, input: { storage } })
    default:
      return suspend({ _type: tag, input: { storage, key } })
  }
}

/** An effect describing a localStorage read for `key`. */
export function getLocalStorageItem<State, Event>(
  key: string,
): Effect<State, Event, string | null> {
  return storageEffect('local', key, undefined, 'GetStorageItem')
}

/** An effect describing a localStorage write of `value` for `key`. */
export function setLocalStorageItem<State, Event>(
  key: string,
  value: string,
): Effect<State, Event, void> {
  return storageEffect('local', key, value, 'SetStorageItem')
}

/** An effect describing the removal of `key` from localStorage. */
export function removeLocalStorageItem<State, Event>(
  key: string,
): Effect<State, Event, void> {
  return storageEffect('local', key, undefined, 'RemoveStorageItem')
}

/** An effect describing a localStorage clear. */
export function clearLocalStorage<State, Event>(): Effect<State, Event, void> {
  return storageEffect('local', '', undefined, 'ClearStorage')
}

/** An effect describing a sessionStorage read for `key`. */
export function getSessionStorageItem<State, Event>(
  key: string,
): Effect<State, Event, string | null> {
  return storageEffect('session', key, undefined, 'GetStorageItem')
}

/** An effect describing a sessionStorage write of `value` for `key`. */
export function setSessionStorageItem<State, Event>(
  key: string,
  value: string,
): Effect<State, Event, void> {
  return storageEffect('session', key, value, 'SetStorageItem')
}

/** An effect describing the removal of `key` from sessionStorage. */
export function removeSessionStorageItem<State, Event>(
  key: string,
): Effect<State, Event, void> {
  return storageEffect('session', key, undefined, 'RemoveStorageItem')
}

/** An effect describing a sessionStorage clear. */
export function clearSessionStorage<State, Event>(): Effect<
  State,
  Event,
  void
> {
  return storageEffect('session', '', undefined, 'ClearStorage')
}
