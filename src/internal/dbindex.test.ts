import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  createIndex,
  createObjectStore,
  dbName,
  dbNoop,
  dbVersion,
  getAllFromIndex,
  getIndexNames,
  index,
  manualPath,
  multiIndexPath,
  objectStore,
  put,
  runDbEffect,
  singleIndexPath,
  type DbEffect,
  type DbSetupEffect,
  type IndexQuery,
  type JsonValue,
} from '../effects/db'
import { id, makeDom } from '../dom'
import { makeEffects } from '../effects'
import { newTestData, one, testApplication, click } from '../testing'
import { DbManager } from './dbmgr'

/**
 * Reading through an index (`getAllFromIndex`), run two ways over one
 * scenario: against the test interpreter's fake database, and against the
 * real `DbManager` on fake-indexeddb, which follows IndexedDB's own rules. The
 * two must agree, which is what makes the fake worth testing against.
 */

const STORE = objectStore('nodes')
const BY_PARENT = index('by_parent')
const BY_TAG = index('by_tag')
const BY_NAME = index('by_name')
const BY_STARRED = index('by_starred')

type Row = {
  id: string
  parentId: string | null
  position: string
  name: string
  tags: string[]
  starredHlc?: string
}

const rows: Row[] = [
  {
    id: 'a',
    parentId: 'p1',
    position: 'a0',
    name: 'Alpha',
    tags: ['x', 'y'],
    starredHlc: '005',
  },
  { id: 'b', parentId: 'p1', position: 'a1', name: 'Beta', tags: ['y'] },
  // Same position as b: ties come in primary-key order.
  {
    id: 'c',
    parentId: 'p1',
    position: 'a1',
    name: 'Gamma',
    tags: [],
    starredHlc: '009',
  },
  { id: 'd', parentId: 'p2', position: 'a0', name: 'Alpha', tags: ['x'] },
  // A null parent is not a valid key, so this row is not in by_parent.
  { id: 'e', parentId: null, position: 'a0', name: 'Top', tags: ['z'] },
  // Upper case sorts before lower case; a repeated tag is one entry.
  { id: 'f', parentId: 'p1', position: 'B0', name: 'beta', tags: ['x', 'x'] },
]

const setup = (): DbSetupEffect<void> =>
  createObjectStore(STORE, manualPath('id'))
    .flatMap(() =>
      createIndex(
        STORE,
        BY_PARENT,
        multiIndexPath('parentId', 'position', [], false),
        false,
      ),
    )
    .flatMap(() =>
      createIndex(STORE, BY_TAG, singleIndexPath('tags', true), false),
    )
    .flatMap(() => createIndex(STORE, BY_NAME, singleIndexPath('name'), false))
    // Only starred rows have the property, so only they are in this index.
    .flatMap(() =>
      createIndex(STORE, BY_STARRED, singleIndexPath('starredHlc'), false),
    )
    .flatMap(() =>
      runDbEffect(
        rows.reduce(
          (acc, r) => acc.flatMap(() => put(STORE, r as unknown as JsonValue)),
          dbNoop(),
        ),
      ),
    )

const children = (parent: string) => ({
  range: { lower: [parent, ''], upper: [parent, '￿'] },
})

const queries: Record<
  string,
  { index: typeof BY_PARENT; query: IndexQuery; expected: string[] }
> = {
  'the children of a parent, in position order': {
    index: BY_PARENT,
    query: children('p1'),
    expected: ['f', 'a', 'b', 'c'],
  },
  'the same, descending (ties reverse too)': {
    index: BY_PARENT,
    query: { ...children('p1'), direction: 'descending' },
    expected: ['c', 'b', 'a', 'f'],
  },
  'the last child': {
    index: BY_PARENT,
    query: { ...children('p1'), direction: 'descending', limit: 1 },
    expected: ['c'],
  },
  'the first two children': {
    index: BY_PARENT,
    query: { ...children('p1'), limit: 2 },
    expected: ['f', 'a'],
  },
  'a child by its exact key': {
    index: BY_PARENT,
    query: { equals: ['p1', 'a1'] },
    expected: ['b', 'c'],
  },
  'a limit of zero': { index: BY_PARENT, query: { limit: 0 }, expected: [] },
  'a parent with nothing in it': {
    index: BY_PARENT,
    query: children('nobody'),
    expected: [],
  },
  'every record under its tag': {
    index: BY_TAG,
    query: { equals: 'x' },
    expected: ['a', 'd', 'f'],
  },
  'another tag': {
    index: BY_TAG,
    query: { equals: 'y' },
    expected: ['a', 'b'],
  },
  'a tag nothing has': {
    index: BY_TAG,
    query: { equals: 'none' },
    expected: [],
  },
  'the whole index, by name': {
    index: BY_NAME,
    query: {},
    expected: ['a', 'd', 'b', 'c', 'e', 'f'],
  },
  'a closed range': {
    index: BY_NAME,
    query: { range: { lower: 'B', upper: 'Beta' } },
    expected: ['b'],
  },
  'an open lower bound': {
    index: BY_NAME,
    query: { range: { lower: 'Alpha', lowerOpen: true } },
    expected: ['b', 'c', 'e', 'f'],
  },
  'an open upper bound': {
    index: BY_NAME,
    query: { range: { upper: 'Beta', upperOpen: true } },
    expected: ['a', 'd'],
  },
  'only the rows that have the indexed property': {
    index: BY_STARRED,
    query: { direction: 'descending' },
    expected: ['c', 'a'],
  },
  'a range over those': {
    index: BY_STARRED,
    query: { range: { lower: '006' } },
    expected: ['c'],
  },
}

const ids = (found: readonly JsonValue[]) =>
  found.map(r => (r as unknown as Row).id)

type Results = Record<string, string[]>

/** One transaction that runs every query, collecting the ids each one finds. */
function readAll(into: Results): DbEffect<void> {
  return Object.entries(queries).reduce(
    (acc, [name, { index: idx, query }]) =>
      acc.flatMap(() =>
        getAllFromIndex(STORE, idx, query).map(found => {
          into[name] = ids(found)
        }),
      ),
    dbNoop(),
  )
}

const expected: Results = Object.fromEntries(
  Object.entries(queries).map(([name, q]) => [name, q.expected]),
)

describe('getAllFromIndex', () => {
  describe('in the test interpreter', () => {
    type State = { results: Results; indexNames: readonly string[] }
    const dom = makeDom<State, never>()
    const fx = makeEffects<State, never>()
    const NAME = dbName('fake')

    const run = fx.openDatabase(NAME, dbVersion(1), setup).flatMap(opened => {
      expect(opened._tag).toBe('success')
      const results: Results = {}
      return fx
        .runDbTransaction(NAME, [STORE], 'readonly', readAll(results))
        .flatMap(() => fx.updateState(s => ({ ...s, results })))
    })

    const start = () =>
      testApplication<State>(
        s =>
          dom.div(
            dom.button(id('go'))('go').on('click', run),
            dom.p(`${Object.keys(s.results).length}`),
          ),
        { results: {}, indexNames: [] },
        undefined,
        newTestData(),
      )

    it('finds what the real database does', () => {
      const t = start().run(click(one('#go')))
      expect(t.state.results).toEqual(expected)
    })

    it('records the indexes it was given', () => {
      const t = start().run(click(one('#go')))
      expect(t.data.db.indexNames(NAME, STORE)).toEqual([
        'by_parent',
        'by_tag',
        'by_name',
        'by_starred',
      ])
    })

    it('says which index is missing', () => {
      const other = dbName('fake-2')
      const bad = fx
        .openDatabase(other, dbVersion(1), () =>
          createObjectStore(STORE, manualPath('id')),
        )
        .flatMap(() =>
          fx.runDbTransaction(
            other,
            [STORE],
            'readonly',
            getAllFromIndex(STORE, BY_TAG, {}).void(),
          ),
        )
        .void()
      const t = testApplication<State>(
        () => dom.button(id('bad'))('bad').on('click', bad),
        { results: {}, indexNames: [] },
        undefined,
        newTestData(),
      )
      expect(() => t.run(click(one('#bad')))).toThrow(
        /Index 'by_tag' not found/,
      )
    })
  })

  describe('in the real DbManager (on fake-indexeddb)', () => {
    const open = (manager: DbManager, name: string) =>
      new Promise<void>((resolve, reject) =>
        manager.open(dbName(name), dbVersion(1), setup, r =>
          r._tag === 'success'
            ? resolve()
            : reject(new Error(JSON.stringify(r))),
        ),
      )

    const transact = (
      manager: DbManager,
      name: string,
      effect: DbEffect<void>,
    ) =>
      new Promise<unknown>(resolve =>
        manager.runTransaction(
          dbName(name),
          [STORE],
          'readonly',
          effect,
          resolve,
        ),
      )

    it('finds what the test interpreter does', async () => {
      const manager = new DbManager()
      await open(manager, 'real')
      const results: Results = {}
      await transact(manager, 'real', readAll(results))
      expect(results).toEqual(expected)
    })

    it('fails the transaction, with a NotFoundError, for an index that is not there', async () => {
      const manager = new DbManager()
      await open(manager, 'real-2')
      const result = (await transact(
        manager,
        'real-2',
        getAllFromIndex(STORE, index('nope'), {}).void(),
      )) as { _tag: string; error?: { _type: string } }
      expect(result._tag).toBe('failure')
      expect(result.error?._type).toBe('NotFoundError')
    })

    it('creates the indexes it is asked to, the multi-entry one included', async () => {
      const manager = new DbManager()
      let names: readonly string[] = []
      await new Promise<void>((resolve, reject) =>
        manager.open(
          dbName('real-3'),
          dbVersion(1),
          () =>
            setup()
              .flatMap(() => getIndexNames(STORE))
              .map(found => {
                names = found
              }),
          r =>
            r._tag === 'success'
              ? resolve()
              : reject(new Error(JSON.stringify(r))),
        ),
      )
      expect([...names].sort()).toEqual([
        'by_name',
        'by_parent',
        'by_starred',
        'by_tag',
      ])
    })
  })
})
