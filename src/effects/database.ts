/**
 * Opening an IndexedDB database and running a transaction against it.
 *
 * The transaction's *contents* are a `DbEffect`, a separate small effect
 * language defined in `db/` -- these two builders are the bridge from the
 * application's effect type into it.
 *
 * `db/` is nested here rather than sitting as a peer because nothing outside
 * the effect system reaches it: a `DbEffect` can only be executed by
 * `runDbTransaction`, so these two functions are the only door in.
 */
import { suspend, type Effect } from './effect'
import type { DbEffect } from './db/effect'
import type { DbError } from './db/errors'
import type { DbName, DbVersion, ObjectStore } from './db/index'
import type { DbSetupEffect } from './db/setup'
import type { Result } from '../utils/result'

/** An effect describing an IndexedDB database open (or create), with `setup` applied for schema migrations. */
export function openDatabase<State, Event>(
  db: DbName,
  version: DbVersion,
  setup: (oldVersion: DbVersion) => DbSetupEffect<void>,
): Effect<State, Event, Result<void, DbError>> {
  return suspend({ _type: 'OpenDatabase', input: { db, version, setup } })
}

/** An effect describing an IndexedDB transaction containing `effect`. */
export function runDbTransaction<State, Event>(
  db: DbName,
  objectStores: readonly ObjectStore[],
  mode: 'readonly' | 'readwrite',
  effect: DbEffect<void>,
): Effect<State, Event, Result<void, DbError>> {
  return suspend({
    _type: 'RunDbTransaction',
    input: { db, objectStores, mode, effect },
  })
}
