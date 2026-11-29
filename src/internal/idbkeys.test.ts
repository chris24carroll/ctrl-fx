import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { compareKeys, isValidKey } from './idbkeys'

describe('isValidKey', () => {
  it('accepts numbers, strings, dates and arrays of those', () => {
    for (const key of [
      0,
      -1.5,
      '',
      'a',
      new Date(0),
      [],
      ['a', 1],
      [[1], 'b'],
    ]) {
      expect(isValidKey(key)).toBe(true)
    }
  })

  it('refuses everything else', () => {
    for (const bad of [
      NaN,
      new Date(NaN),
      true,
      null,
      undefined,
      {},
      ['a', NaN],
      ['a', true],
      [null],
    ]) {
      expect(isValidKey(bad)).toBe(false)
    }
  })
})

describe('compareKeys', () => {
  const keys: IDBValidKey[] = [
    -5,
    0,
    3.5,
    new Date(0),
    new Date(1000),
    '',
    'B',
    'a',
    'ab',
    'b',
    [],
    ['a'],
    ['a', ''],
    ['a', 'b'],
    ['b'],
    [1],
    [[1]],
  ]

  it("agrees with IndexedDB's own ordering on every pair", () => {
    for (const a of keys) {
      for (const b of keys) {
        expect(
          Math.sign(compareKeys(a, b)),
          `${String(a)} vs ${String(b)}`,
        ).toBe(Math.sign(indexedDB.cmp(a, b)))
      }
    }
  })

  it('orders number < date < string < array', () => {
    expect(compareKeys(1e9, new Date(0))).toBeLessThan(0)
    expect(compareKeys(new Date(1e15), 'a')).toBeLessThan(0)
    expect(compareKeys('zzz', [])).toBeLessThan(0)
  })

  it('orders arrays element by element, a prefix first', () => {
    expect(compareKeys(['a'], ['a', ''])).toBeLessThan(0)
    expect(compareKeys(['a', 'z'], ['b'])).toBeLessThan(0)
  })
})
