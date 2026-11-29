import { describe, expect, it } from 'vitest'
import { parseFragment } from './fragment'
import { formatLocation, parseInternalLocation } from './location'

describe('parseFragment', () => {
  it('is undefined for an empty fragment', () => {
    expect(parseFragment('')).toBeUndefined()
    expect(parseFragment('#')).toBeUndefined()
    expect(parseFragment('  ')).toBeUndefined()
  })

  it('parses a path with no leading separator', () => {
    const fragment = parseFragment('#users/42')
    expect(fragment?.path.elems).toEqual(['users', '42'])
    expect(fragment?.queryParams).toEqual([])
  })

  it('keeps the leading empty element of a slash-prefixed fragment', () => {
    expect(parseFragment('#/users/42')?.path.elems).toEqual(['', 'users', '42'])
  })

  it('parses a query inside the fragment instead of throwing', () => {
    const fragment = parseFragment('#users/42?tab=2&flag')
    expect(fragment?.path.elems).toEqual(['users', '42'])
    expect(fragment?.queryParams.map(q => [q.name, q.value])).toEqual([
      ['tab', '2'],
      ['flag', undefined],
    ])
  })

  it('percent-decodes the fragment query like the main one', () => {
    expect(parseFragment('#x?code=4%2Fabc')?.queryParams[0].value).toBe('4/abc')
  })

  it('parses a fragment that is only a query', () => {
    const fragment = parseFragment('#?tab=2')
    expect(fragment?.queryParams.map(q => q.name)).toEqual(['tab'])
  })

  it('works with and without the leading #', () => {
    expect(parseFragment('users?x=1')?.path.elems).toEqual(['users'])
  })
})

describe('a location with a query in both places', () => {
  const text = '/books/42?sort=title#users/7?tab=2'

  it('keeps the two queries apart', () => {
    const loc = parseInternalLocation(text)
    expect(loc.queryParams.map(q => q.name)).toEqual(['sort'])
    expect(loc.fragment?.queryParams.map(q => q.name)).toEqual(['tab'])
  })

  it('roundtrips', () => {
    expect(formatLocation(parseInternalLocation(text))).toBe(text)
  })
})
