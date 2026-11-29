import { describe, expect, it } from 'vitest'
import { parseInternalLocation } from '../utils/url'
import { formatPattern, makeNavigation, matcher } from './routing'
import type { SegmentParser } from './segments'

describe('formatPattern', () => {
  it('writes a path with no params as it is', () => {
    expect(formatPattern('/users')).toBe('/users')
    expect(formatPattern('/')).toBe('/')
  })

  it('fills in path params', () => {
    expect(formatPattern('/users/:id<int>', { id: 42 })).toBe('/users/42')
    expect(
      formatPattern('/users/:id/posts/:postId', { id: 'a', postId: 'b' }),
    ).toBe('/users/a/posts/b')
  })

  it('fills in query entries, leaving an absent optional one out', () => {
    const pattern = '/users?tab=<string?>&sort=<string>'
    expect(formatPattern(pattern, { tab: 'posts', sort: 'name' })).toBe(
      '/users?tab=posts&sort=name',
    )
    expect(formatPattern(pattern, { tab: undefined, sort: 'name' })).toBe(
      '/users?sort=name',
    )
  })

  it('writes a literal query entry as given', () => {
    expect(formatPattern('/x?mode=edit')).toBe('/x?mode=edit')
  })

  it('writes a list param as repeated entries', () => {
    expect(formatPattern('/t?tag=<string[]>', { tag: ['a', 'b'] })).toBe(
      '/t?tag=a&tag=b',
    )
    expect(formatPattern('/t?tag=<string[]?>', { tag: [] })).toBe('/t')
  })

  it('writes a fragment, with its own path and query', () => {
    expect(formatPattern('/p#users/:id<int>', { id: 7 })).toBe('/p#users/7')
    expect(formatPattern('/p#frag?dark=<boolean>', { dark: true })).toBe(
      '/p#frag?dark=true',
    )
    expect(formatPattern('#section/:name', { name: 'x' })).toBe('#section/x')
  })

  it('encodes what would break the location', () => {
    expect(formatPattern('/u/:name', { name: 'a b/c' })).toBe('/u/a%20b%2Fc')
    expect(formatPattern('/u?q=<string>', { q: 'a&b=c' })).toBe(
      '/u?q=a%26b%3Dc',
    )
  })

  it('refuses a value the parser for its type would not accept', () => {
    expect(() => formatPattern('/u/:id<int>', { id: 1.5 })).toThrow(
      /cannot be written as "1.5"/,
    )
  })

  it('refuses a missing required param', () => {
    expect(() =>
      // @ts-expect-error id is required
      formatPattern('/u/:id<int>', {}),
    ).toThrow(/Missing param "id"/)
    expect(() =>
      formatPattern('/u?a=<int[]>', { a: [] as unknown as [number] }),
    ).toThrow(/Missing param "a"/)
  })

  it('refuses the fallback and a pattern with no / or #', () => {
    expect(() => formatPattern('*')).toThrow(/describes no location/)
    // @ts-expect-error a bare key names no part of the location
    expect(() => formatPattern('users')).toThrow(/must start with/)
  })

  describe('types', () => {
    it('takes the params the pattern captures, and no others', () => {
      expect(formatPattern('/u/:id<int>', { id: 1 })).toBe('/u/1')
      expect(() =>
        // @ts-expect-error id is a number
        formatPattern('/u/:id<int>', { id: 'x' }),
      ).toThrow()
      // Not run: an extra param is a type error, and harmless at run time.
      const _extra = () =>
        // @ts-expect-error no param named other
        formatPattern('/u/:id<int>', { id: 1, other: 2 })
      void _extra
    })

    it('needs no params for a pattern with none', () => {
      formatPattern('/u')
      formatPattern('/u', {})
    })

    it("refuses a bad pattern with the router's own message", () => {
      // @ts-expect-error unknown segment type
      expect(() => formatPattern('/u/:id<nope>')).toThrow(
        /Unknown segment type/,
      )
    })
  })
})

describe('what formatPattern writes, the matcher reads back', () => {
  const patterns = [
    ['/users/:id<int>', { id: 42 }],
    ['/users/:id<int>?tab=<string?>', { id: 42, tab: 'posts' }],
    ['/t?tag=<string[]>&n=<int>', { tag: ['a', 'b'], n: 3 }],
    ['/p#users/:id<int>?dark=<boolean>', { id: 7, dark: false }],
    ['/u/:name', { name: 'plain' }],
    ['/u/:name', { name: 'a b/c' }],
    ['/u/:name?q=<string>', { name: '100%', q: 'a&b=c' }],
    ['/p#section/:name', { name: 'x y' }],
  ] as const

  it.each(patterns)('%s', (pattern, params) => {
    const match = matcher<unknown>()({
      [pattern]: (p: unknown) => p,
    } as never)
    const written = formatPattern(pattern as string, params as never)
    expect(match(parseInternalLocation(written))).toEqual(params)
  })
})

describe('format from makeNavigation', () => {
  const slug: SegmentParser<string> = s => (/^[a-z-]+$/.test(s) ? s : undefined)
  const { format } = makeNavigation<unknown, never, { slug: typeof slug }>({
    parsers: { slug },
  })

  it("knows the app's own segment types", () => {
    expect(format('/posts/:s<slug>', { s: 'a-post' })).toBe('/posts/a-post')
    expect(() => format('/posts/:s<slug>', { s: 'No' })).toThrow(
      /cannot be written/,
    )
  })

  it('does not know the types of an app that has not named them', () => {
    // @ts-expect-error slug is not a built-in type
    expect(() => formatPattern('/posts/:s<slug>')).toThrow(
      /Unknown segment type/,
    )
  })
})

describe('href from makeNavigation', () => {
  it('includes the base path for a path, and leaves a fragment as it is', () => {
    const { href } = makeNavigation<unknown, never>({ basePath: '/app' })
    expect(href('/users/42?tab=posts')).toBe('/app/users/42?tab=posts')
    expect(href('#top')).toBe('#top')
  })

  it('is the root with no base path', () => {
    expect(makeNavigation<unknown, never>().href('/users')).toBe('/users')
  })
})
