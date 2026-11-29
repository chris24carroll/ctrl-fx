import { describe, expect, it } from 'vitest'
import { formatLocation, parseInternalLocation } from '../utils/url'
import { parseBasePath, stripBase, withBase } from './basepath'

const strip = (location: string, base: string) =>
  stripBase(parseInternalLocation(location), parseBasePath(base))

const withBaseOf = (location: string, base: string) =>
  formatLocation(withBase(parseInternalLocation(location), parseBasePath(base)))

describe('parseBasePath', () => {
  it.each(['', '/'])('reads %j as the root', text => {
    expect(parseBasePath(text)).toEqual([])
  })

  it.each(['/app', '/app/', 'app', 'app/'])('reads %j alike', text => {
    expect(parseBasePath(text)).toEqual(['app'])
  })

  it('keeps several segments', () => {
    expect(parseBasePath('/a/b/')).toEqual(['a', 'b'])
  })
})

describe('stripBase', () => {
  it('removes the base from the path', () => {
    const location = strip('/spoiler/users/42', '/spoiler')
    expect(formatLocation(location)).toBe('/users/42')
    expect(location.outsideBase).toBeUndefined()
  })

  it.each(['/spoiler', '/spoiler/'])('reads %j as the root', url => {
    expect(formatLocation(strip(url, '/spoiler'))).toBe('/')
  })

  it('keeps the query and the fragment', () => {
    expect(
      formatLocation(strip('/spoiler/x?a=1&b=2#frag?c=3', '/spoiler')),
    ).toBe('/x?a=1&b=2#frag?c=3')
  })

  it('removes a base of several segments', () => {
    expect(formatLocation(strip('/a/b/c', '/a/b'))).toBe('/c')
  })

  it('compares the base without regard to case', () => {
    expect(formatLocation(strip('/SPOILER/x', '/spoiler'))).toBe('/x')
  })

  it('leaves a root base alone', () => {
    const location = strip('/users/42', '')
    expect(formatLocation(location)).toBe('/users/42')
    expect(location.outsideBase).toBeUndefined()
  })

  it.each(['/other/x', '/', '/spoiler-x/y', '/spoile', '/a'])(
    'flags %j as outside, leaving the path as it was',
    url => {
      const location = strip(url, '/spoiler')
      expect(location.outsideBase).toBe(true)
      expect(formatLocation(location)).toBe(url)
    },
  )

  it('flags a path that does not reach the end of a longer base', () => {
    expect(strip('/a', '/a/b').outsideBase).toBe(true)
  })

  it('keeps a location that is already outside flagged', () => {
    const once = strip('/other', '/spoiler')
    expect(stripBase(once, parseBasePath('/spoiler'))).toBe(once)
  })

  it('keeps the flag on a fragment-only location outside the base', () => {
    expect(strip('/other#x', '/spoiler').outsideBase).toBe(true)
  })
})

describe('withBase', () => {
  it('puts the base in front of the path', () => {
    expect(withBaseOf('/users/42?a=1#f', '/spoiler')).toBe(
      '/spoiler/users/42?a=1#f',
    )
  })

  it('maps the root to the base with a trailing slash', () => {
    expect(withBaseOf('/', '/spoiler')).toBe('/spoiler/')
  })

  it('leaves the path alone at the root base', () => {
    expect(withBaseOf('/users/42', '')).toBe('/users/42')
  })

  it('leaves a path that does not start with / alone', () => {
    expect(withBaseOf('users/42', '/spoiler')).toBe('users/42')
  })

  it('undoes stripBase', () => {
    const original = '/spoiler/users/42?a=1#f'
    const base = parseBasePath('/spoiler')
    const roundTrip = withBase(
      stripBase(parseInternalLocation(original), base),
      base,
    )
    expect(formatLocation(roundTrip)).toBe(original)
  })
})
