import { describe, expect, it } from 'vitest'
import { makeDom } from '../dom/index'
import { updateState, type Effect, type InternalLocation } from '../effects'
import type { EventActions } from '../dom/events'
import {
  click,
  newTestData,
  one,
  testApplication,
  type DomNode,
} from '../testing'
import { formatLocation, parseInternalLocation } from '../utils/url'
import { parseBasePath, stripBase } from './basepath'
import {
  link,
  makeNavigation,
  makeRouting,
  matcher,
  navigate,
  routing,
} from './routing'
import type { SegmentParser } from './segments'

type State = { location: InternalLocation }

const { _, a, div, p } = makeDom<State, never>()
const { router } = makeRouting<State, never>({
  get: state => state.location,
  set: (state, location) => ({ ...state, location }),
})

const at = (path: string): State => ({ location: parseInternalLocation(path) })

const text = (node: DomNode): string =>
  typeof node === 'string' ? node : node.childNodes.map(text).join('')

const routes = {
  '/': () => p('home'),
  '/about': () => p('about'),
  '/users/:id': ({ id }: { id: string }) => p(`user ${id}`),
  '/users/:id/posts/:postId': ({
    id,
    postId,
  }: {
    id: string
    postId: string
  }) => p(`post ${postId} of ${id}`),
  '*': () => p('not found'),
}

describe('router', () => {
  it('renders the route whose pattern matches', () => {
    expect(
      text(testApplication(s => div(router(s, routes)), at('/about')).dom.body),
    ).toBe('about')
  })

  it('passes named segments to the handler', () => {
    const t = testApplication(
      s => div(router(s, routes)),
      at('/users/42/posts/7'),
    )
    expect(text(t.dom.body)).toBe('post 7 of 42')
  })

  it('matches static segments case-insensitively', () => {
    const t = testApplication(s => div(router(s, routes)), at('/ABOUT'))
    expect(text(t.dom.body)).toBe('about')
  })

  it("renders the '*' route when nothing matches", () => {
    const t = testApplication(s => div(router(s, routes)), at('/nowhere'))
    expect(text(t.dom.body)).toBe('not found')
  })

  it("renders nothing when nothing matches and there is no '*' route", () => {
    const t = testApplication(
      s => div(router(s, { '/': () => p('home') })),
      at('/nowhere'),
    )
    expect(t.findOne('div').childNodes).toEqual([])
  })

  it("does not let '*' shadow a later pattern", () => {
    const t = testApplication(
      s =>
        div(
          router(s, {
            '*': () => p('fallback'),
            '/about': () => p('about'),
          }),
        ),
      at('/about'),
    )
    expect(text(t.dom.body)).toBe('about')
  })
})

describe('router with the whole state', () => {
  it('reads the location from state through the lens', () => {
    const t = testApplication(s => div(router(s, routes)), at('/users/3'))
    expect(text(t.dom.body)).toBe('user 3')
  })
})

describe('routeAt', () => {
  type Counted = State & { n: number; theme: string }
  const { a, div, p } = makeDom<Counted, never>()
  const { routeAt } = makeRouting<Counted, never>({
    get: state => state.location,
    set: (state, location) => ({ ...state, location }),
  })
  const start = (path: string): Counted => ({
    ...at(path),
    n: 0,
    theme: 'dark',
  })

  const make = (key: (s: Counted) => unknown) => {
    let calls = 0
    const app = (s: Counted) =>
      div(
        a(['id', 'bump'])('bump').on(
          'click',
          updateState<Counted, never>(x => ({ ...x, n: x.n + 1 })),
        ),
        a(['id', 'theme'])('theme').on(
          'click',
          updateState<Counted, never>(x => ({ ...x, theme: 'light' })),
        ),
        routeAt(
          s.location,
          {
            '/': () => {
              calls++
              return p(`${s.theme} ${s.n}`)
            },
          },
          key(s),
        ),
      )
    return { app, calls: () => calls }
  }

  it('renders the matching route from a location', () => {
    const { app } = make(() => undefined)
    expect(text(testApplication(app, start('/')).dom.body)).toContain('dark 0')
  })

  // `run` mounts afresh and replays, so it renders once more than the first
  // mount; a run with no events is what the others are measured against.
  const callsAfter = (
    key: (s: Counted) => unknown,
    ...events: ReturnType<typeof click>[]
  ) => {
    const { app, calls } = make(key)
    const t = testApplication(app, start('/'))
    t.run(...events)
    return calls()
  }

  it('does not re-render when only unrelated state changes', () => {
    const baseline = callsAfter(s => s.theme)
    expect(callsAfter(s => s.theme, click(one('#bump')))).toBe(baseline)
  })

  it('re-renders, closing over the new values, when the key changes', () => {
    const baseline = callsAfter(s => s.theme)
    expect(callsAfter(s => s.theme, click(one('#theme')))).toBe(baseline + 1)
    const { app } = make(s => s.theme)
    const t = testApplication(app, start('/')).run(click(one('#theme')))
    expect(text(t.dom.body)).toContain('light 0')
  })

  it('re-renders on any state change when the key is the state', () => {
    const baseline = callsAfter(s => s)
    expect(callsAfter(s => s, click(one('#bump')))).toBe(baseline + 1)
  })
})

describe('typed segments', () => {
  const render = (table: Parameters<typeof router>[1], path: string) =>
    text(testApplication(s => div(router(s, table)), at(path)).dom.body)

  it('parses an :int segment into a number', () => {
    const table = {
      '/users/:id<int>': ({ id }: { id: number }) =>
        p(`${typeof id} ${id + 1}`),
    }
    expect(render(table, '/users/41')).toBe('number 42')
  })

  it('types the handler param from the segment type', () => {
    router(at('/'), {
      '/users/:id<int>': ({ id }) => {
        const n: number = id
        // @ts-expect-error id is a number, not a string
        const s: string = id
        return p(`${n}${s}`)
      },
      '/files/:id<uuid>/:name': ({ id, name }) => {
        const both: [string, string] = [id, name]
        return p(both.join())
      },
    })
  })

  it.each(['/users/abc', '/users/1.5', '/users/12abc'])(
    "does not match %s, so the '*' route renders",
    path => {
      const table = {
        '/users/:id<int>': () => p('user'),
        '*': () => p('not found'),
      }
      expect(render(table, path)).toBe('not found')
    },
  )

  it('renders nothing for a bad segment when there is no * route', () => {
    const t = testApplication(
      s => div(router(s, { '/users/:id<int>': () => p('user') })),
      at('/users/abc'),
    )
    expect(t.findOne('div').childNodes).toEqual([])
  })

  it('lets a later pattern match what a typed one rejected', () => {
    const table = {
      '/users/:id<int>': ({ id }: { id: number }) => p(`id ${id}`),
      '/users/:name': ({ name }: { name: string }) => p(`name ${name}`),
    }
    expect(render(table, '/users/7')).toBe('id 7')
    expect(render(table, '/users/bob')).toBe('name bob')
  })

  it('parses a uuid segment', () => {
    const table = {
      '/items/:id<uuid>': ({ id }: { id: string }) => p(`item ${id}`),
      '*': () => p('not found'),
    }
    const id = '123e4567-e89b-12d3-a456-426614174000'
    expect(render(table, `/items/${id}`)).toBe(`item ${id}`)
    expect(render(table, '/items/nope')).toBe('not found')
  })

  it('treats an untyped :name as a string', () => {
    router(at('/'), {
      '/u/:name': ({ name }) => {
        const s: string = name
        return p(s)
      },
    })
  })

  it('rejects, at compile time, a segment type with no parser', () => {
    router(at('/'), {
      // @ts-expect-error no parser named nope
      '/x/:id<nope>': () => p('x'),
    })
  })

  it('throws at render when a route whose segment type has no parser is reached', () => {
    expect(() =>
      testApplication(
        s =>
          div(
            router(s, {
              // @ts-expect-error no parser named nope
              '/x/:id<nope>': () => p('x'),
            }),
          ),
        at('/x/1'),
      ),
    ).toThrow('Unknown segment type "nope" in route "/x/:id<nope>"')
  })
})

describe('custom segment parsers', () => {
  type UserId = number & { readonly _brand: 'UserId' }
  const userId: SegmentParser<UserId> = segment => {
    const n = Number(segment)
    return Number.isInteger(n) && n > 0 ? (n as UserId) : undefined
  }
  const parsers = { userId }
  const custom = makeRouting<State, never, typeof parsers>(
    {
      get: state => state.location,
      set: (state, location) => ({ ...state, location }),
    },
    { parsers },
  )

  it('applies a parser supplied to makeRouting', () => {
    const t = testApplication(
      s =>
        div(
          custom.router(s, {
            '/users/:id<userId>': ({ id }) => {
              const typed: UserId = id
              return p(`user ${typed}`)
            },
            '*': () => p('not found'),
          }),
        ),
      at('/users/12'),
    )
    expect(text(t.dom.body)).toBe('user 12')
  })

  it('treats a segment the custom parser rejects as no match', () => {
    const t = testApplication(
      s =>
        div(
          custom.router(s, {
            '/users/:id<userId>': () => p('user'),
            '*': () => p('not found'),
          }),
        ),
      at('/users/0'),
    )
    expect(text(t.dom.body)).toBe('not found')
  })

  it('keeps the built-ins available beside it', () => {
    const t = testApplication(
      s =>
        div(
          custom.router(s, {
            '/n/:n<int>': ({ n }) => p(`n ${n}`),
          }),
        ),
      at('/n/5'),
    )
    expect(text(t.dom.body)).toBe('n 5')
  })
})

describe('fragment patterns', () => {
  const render = (table: Parameters<typeof router>[1], path: string) =>
    text(testApplication(s => div(router(s, table)), at(path)).dom.body)

  const table = {
    '#users/:id<int>': ({ id }: { id: number }) => p(`user ${id + 1}`),
    '*': () => p('not found'),
  }

  it('matches the fragment whatever the path', () => {
    expect(render(table, '/anything/at/all#users/41')).toBe('user 42')
    expect(render(table, '/#users/1')).toBe('user 2')
  })

  it('does not match a location with no fragment', () => {
    expect(render(table, '/users/41')).toBe('not found')
  })

  it('parses typed segments in the fragment, and a bad one is no match', () => {
    expect(render(table, '/#users/abc')).toBe('not found')
  })

  it('ignores a query inside the fragment', () => {
    expect(render(table, '/#users/41?tab=2')).toBe('user 42')
  })

  it('matches a slash-prefixed fragment when the pattern says so', () => {
    const slashed = { '#/users/:id': ({ id }: { id: string }) => p(`u ${id}`) }
    expect(render(slashed, '/#/users/9')).toBe('u 9')
    expect(render(slashed, '/#users/9')).toBe('')
  })

  it('leaves a path pattern unaffected by a fragment', () => {
    const paths = { '/about': () => p('about') }
    expect(render(paths, '/about#section')).toBe('about')
  })

  it('matches static fragment segments case-insensitively', () => {
    expect(render({ '#About': () => p('about') }, '/#about')).toBe('about')
  })
})

describe('combined patterns', () => {
  const render = (table: Parameters<typeof router>[1], path: string) =>
    text(testApplication(s => div(router(s, table)), at(path)).dom.body)

  const table = {
    '/settings#profile': () => p('profile tab'),
    '/settings': () => p('settings'),
    '*': () => p('not found'),
  }

  it('requires both parts to match', () => {
    expect(render(table, '/settings#profile')).toBe('profile tab')
    expect(render(table, '/settings')).toBe('settings')
    expect(render(table, '/settings#other')).toBe('settings')
    expect(render(table, '/elsewhere#profile')).toBe('not found')
  })

  it('collects params from both parts', () => {
    const t = testApplication(
      s =>
        div(
          router(s, {
            '/users/:id<int>#posts/:page<int>': ({ id, page }) => {
              const both: [number, number] = [id, page]
              return p(both.join(','))
            },
          }),
        ),
      at('/users/7#posts/3'),
    )
    expect(text(t.dom.body)).toBe('7,3')
  })

  it('takes the first match in table order', () => {
    const general = {
      '/settings': () => p('general'),
      '/settings#profile': () => p('specific'),
    }
    expect(render(general, '/settings#profile')).toBe('general')
  })

  it('lets a fragment pattern before a path pattern win', () => {
    const t = {
      '#help': () => p('help'),
      '/about': () => p('about'),
    }
    expect(render(t, '/about#help')).toBe('help')
  })
})

describe('invalid patterns', () => {
  it('rejects, at compile time, a key with no / or # prefix', () => {
    router(at('/'), {
      // @ts-expect-error a bare key names no part of the location
      'users/:id': () => p('x'),
    })
  })

  it('rejects, at compile time, a param name used twice', () => {
    router(at('/'), {
      // @ts-expect-error id appears in both parts
      '/users/:id#posts/:id': () => p('x'),
    })
  })

  it('throws for a bare key whatever the location', () => {
    expect(() =>
      testApplication(
        s =>
          div(
            router(s, {
              // @ts-expect-error a bare key names no part of the location
              'users/:id': () => p('x'),
              '/': () => p('home'),
            }),
          ),
        at('/'),
      ),
    ).toThrow('Route pattern "users/:id" must start with "/" or "#"')
  })

  it('throws for a repeated param name', () => {
    expect(() =>
      testApplication(
        s =>
          div(
            router(s, {
              // @ts-expect-error id appears in both parts
              '/users/:id#posts/:id': () => p('x'),
            }),
          ),
        at('/'),
      ),
    ).toThrow('Duplicate param name "id" in route "/users/:id#posts/:id"')
  })
})

describe('navigate', () => {
  const startingAt = (path: string) => ({
    ...newTestData(),
    navigation: {
      ...newTestData().navigation,
      locationHistory: [parseInternalLocation(path)],
    },
  })

  const run = (
    target: string,
    from: string,
    make: (
      target: string,
    ) => Effect<State, never, void | EventActions> = navigate<State, never>,
  ) => {
    const app = (s: State) =>
      div(
        a(['id', 'go'])('go').on('click', make(target)),
        s.location.path.format(),
      )
    const t = testApplication(app, at(from), undefined, startingAt(from)).run(
      click(one('#go')),
    )
    const history = t.data.navigation.locationHistory
    return formatLocation(history[history.length - 1])
  }

  it('pushes a path target as given', () => {
    expect(run('/about?x=1#top', '/books/42')).toBe('/about?x=1#top')
  })

  it('keeps the current path and query for a fragment-only target', () => {
    expect(run('#users/7', '/books/42?sort=title')).toBe(
      '/books/42?sort=title#users/7',
    )
  })

  it('replaces the current fragment', () => {
    expect(run('#users/7', '/books/42#old')).toBe('/books/42#users/7')
  })

  it('keeps a query inside a fragment target', () => {
    expect(run('#users/7?tab=2', '/books')).toBe('/books#users/7?tab=2')
  })

  it('clears the fragment for a bare #', () => {
    expect(run('#', '/books/42#old')).toBe('/books/42')
  })

  it('link navigates the same way', () => {
    expect(run('#users/7', '/books/42', link<State, never>)).toBe(
      '/books/42#users/7',
    )
  })
})

describe('routing listeners', () => {
  const lens = {
    get: (state: State) => state.location,
    set: (state: State, location: InternalLocation) => ({ ...state, location }),
  }

  it('follows locationchange, popstate and hashchange', () => {
    const group = _('x').apply(routing<State, never>(lens))
    expect(group.listeners.map(l => l.type)).toEqual([
      'locationchange',
      'popstate',
      'hashchange',
    ])
  })
})

describe('query params', () => {
  const render = (table: Parameters<typeof router>[1], path: string) =>
    text(testApplication(s => div(router(s, table)), at(path)).dom.body)

  const fallback = { '*': () => p('not found') }

  describe('exactly one', () => {
    const table = {
      '/users/:id<int>?profile=<string>': ({
        id,
        profile,
      }: {
        id: number
        profile: string
      }) => p(`${id} ${profile}`),
      ...fallback,
    }

    it('captures the value beside the path params', () => {
      expect(render(table, '/users/7?profile=bob')).toBe('7 bob')
    })

    it('does not match when the param is absent', () => {
      expect(render(table, '/users/7')).toBe('not found')
    })

    it('ignores query params the pattern does not list', () => {
      expect(render(table, '/users/7?utm_source=x&profile=bob')).toBe('7 bob')
    })

    it('does not match several values', () => {
      expect(render(table, '/users/7?profile=a&profile=b')).toBe('not found')
    })

    it('percent-decodes the value', () => {
      expect(render(table, '/users/7?profile=a%20b')).toBe('7 a b')
    })

    it('keeps the case of a captured value', () => {
      expect(render(table, '/users/7?profile=BoB')).toBe('7 BoB')
    })

    it('does not match a value that fails to parse', () => {
      const typed = {
        '/p?n=<int>': ({ n }: { n: number }) => p(`n ${n}`),
        ...fallback,
      }
      expect(render(typed, '/p?n=3')).toBe('n 3')
      expect(render(typed, '/p?n=three')).toBe('not found')
    })
  })

  describe('zero or one', () => {
    const table = {
      '/x?dark=<boolean?>': ({ dark }: { dark: boolean | undefined }) =>
        p(`dark ${dark}`),
      ...fallback,
    }

    it('matches when absent, with undefined', () => {
      expect(render(table, '/x')).toBe('dark undefined')
    })

    it('parses a present value', () => {
      expect(render(table, '/x?dark=false')).toBe('dark false')
    })

    it('reads a flag with no value as an empty value', () => {
      expect(render(table, '/x?dark')).toBe('dark true')
    })

    it('does not match a present value that fails to parse', () => {
      expect(render(table, '/x?dark=maybe')).toBe('not found')
    })

    it('does not match several values', () => {
      expect(render(table, '/x?dark=true&dark=false')).toBe('not found')
    })
  })

  describe('one or more', () => {
    const table = {
      '/x?tag=<string[]>': ({ tag }: { tag: readonly [string, ...string[]] }) =>
        p(`${tag[0]}|${tag.join(',')}`),
      ...fallback,
    }

    it('does not match when absent', () => {
      expect(render(table, '/x')).toBe('not found')
    })

    it('captures every value, in URL order', () => {
      expect(render(table, '/x?tag=b&tag=a&tag=c')).toBe('b|b,a,c')
    })

    it('captures a single value as an array of one', () => {
      expect(render(table, '/x?tag=a')).toBe('a|a')
    })

    it('does not match if any element fails to parse', () => {
      const ints = {
        '/x?n=<int[]>': ({ n }: { n: readonly number[] }) => p(n.join(',')),
        ...fallback,
      }
      expect(render(ints, '/x?n=1&n=2')).toBe('1,2')
      expect(render(ints, '/x?n=1&n=two')).toBe('not found')
    })
  })

  describe('zero or more', () => {
    const table = {
      '/x?n=<int[]?>': ({ n }: { n: readonly number[] }) =>
        p(`[${n.join(',')}]`),
      ...fallback,
    }

    it('matches when absent, with an empty array', () => {
      expect(render(table, '/x')).toBe('[]')
    })

    it('captures every value', () => {
      expect(render(table, '/x?n=1&n=2')).toBe('[1,2]')
    })

    it('does not match if any element fails to parse', () => {
      expect(render(table, '/x?n=1&n=two')).toBe('not found')
    })
  })

  it('types each shape by how many values it takes', () => {
    router(at('/'), {
      '/x?one=<int>&opt=<int?>&some=<int[]>&many=<int[]?>': ({
        one,
        opt,
        some,
        many,
      }) => {
        const exactlyOne: number = one
        // @ts-expect-error opt may be absent
        const notOptional: number = opt
        const nonEmpty: readonly [number, ...number[]] = some
        // @ts-expect-error many may be empty
        const notNonEmpty: readonly [number, ...number[]] = many
        const maybeEmpty: readonly number[] = many
        return p(
          `${exactlyOne}${notOptional}${nonEmpty}${notNonEmpty}${maybeEmpty}`,
        )
      },
    })
  })

  describe('literals', () => {
    const table = {
      '/doc?mode=edit': () => p('editing'),
      '/doc?debug': () => p('debug'),
      '/doc': () => p('viewing'),
    }

    it('requires the value', () => {
      expect(render(table, '/doc?mode=edit')).toBe('editing')
      expect(render(table, '/doc?mode=view')).toBe('viewing')
      expect(render(table, '/doc')).toBe('viewing')
    })

    it('matches a bare name against a flag with no value', () => {
      expect(render(table, '/doc?debug')).toBe('debug')
      expect(render(table, '/doc?debug=')).toBe('debug')
      expect(render(table, '/doc?debug=1')).toBe('viewing')
    })

    it('does not match several values', () => {
      expect(render(table, '/doc?mode=edit&mode=edit')).toBe('viewing')
    })

    it('lets a more specific route win by coming first', () => {
      expect(render(table, '/doc?mode=edit&debug')).toBe('editing')
    })
  })

  describe('case', () => {
    it('ignores case in names and literal values', () => {
      const table = { '/doc?mode=edit': () => p('editing') }
      expect(render(table, '/doc?MODE=EDIT')).toBe('editing')
    })

    it('ignores case in the name of a captured param, keeping the declared spelling', () => {
      const table = {
        '/x?profileId=<string>': ({ profileId }: { profileId: string }) =>
          p(profileId),
      }
      expect(render(table, '/x?PROFILEID=Abc')).toBe('Abc')
    })
  })

  describe('in the fragment', () => {
    it('reads the fragment query, not the main one', () => {
      const table = {
        '#some-frag?dark=<boolean>': ({ dark }: { dark: boolean }) =>
          p(`dark ${dark}`),
        ...fallback,
      }
      expect(render(table, '/p#some-frag?dark=true')).toBe('dark true')
      expect(render(table, '/p?dark=true#some-frag')).toBe('not found')
    })

    it('treats an empty fragment path as any fragment', () => {
      const table = {
        '#?dark=<boolean?>': ({ dark }: { dark: boolean | undefined }) =>
          p(`dark ${dark}`),
        ...fallback,
      }
      expect(render(table, '/p#anything?dark=true')).toBe('dark true')
      expect(render(table, '/p#anything')).toBe('dark undefined')
      expect(render(table, '/p')).toBe('not found')
    })

    it('matches a bare # against any fragment', () => {
      const table = { '#': () => p('has fragment'), ...fallback }
      expect(render(table, '/p#x')).toBe('has fragment')
      expect(render(table, '/p')).toBe('not found')
    })
  })

  it('collects the path, both queries and both paths in one handler', () => {
    const t = testApplication(
      s =>
        div(
          router(s, {
            '/users/:id<int>?tab=<string>&flag=<boolean?>#posts/:page<int>?sort=<string[]?>':
              ({ id, tab, flag, page, sort }) => {
                const typed: [
                  number,
                  string,
                  boolean | undefined,
                  number,
                  readonly string[],
                ] = [id, tab, flag, page, sort]
                return p(JSON.stringify(typed))
              },
          }),
        ),
      at('/users/7?tab=bio#posts/3?sort=new&sort=top'),
    )
    expect(text(t.dom.body)).toBe('[7,"bio",null,3,["new","top"]]')
  })

  describe('invalid patterns', () => {
    it('rejects, at compile time and at run time, a path param marked optional', () => {
      router(at('/'), {
        // @ts-expect-error a path segment cannot be optional
        '/users/:id<int?>': () => p('x'),
      })
      expect(() =>
        testApplication(
          s =>
            div(
              router(s, {
                // @ts-expect-error a path segment cannot be optional
                '/users/:id<int?>': () => p('x'),
              }),
            ),
          at('/'),
        ),
      ).toThrow('Malformed route pattern')
    })

    it('rejects a name used in both the path and the query', () => {
      expect(() =>
        testApplication(
          s =>
            div(
              router(s, {
                // @ts-expect-error id appears twice
                '/users/:id?id=<int>': () => p('x'),
              }),
            ),
          at('/'),
        ),
      ).toThrow('Duplicate param name "id"')
    })

    it('rejects a name used in both queries', () => {
      expect(() =>
        testApplication(
          s =>
            div(
              router(s, {
                // @ts-expect-error tab appears twice
                '/x?tab=<string>#y?tab=<string>': () => p('x'),
              }),
            ),
          at('/'),
        ),
      ).toThrow('Duplicate param name "tab"')
    })

    it('rejects a query type with no parser', () => {
      expect(() =>
        testApplication(
          s =>
            div(
              router(s, {
                // @ts-expect-error no parser named nope
                '/x?a=<nope>': () => p('x'),
              }),
            ),
          at('/'),
        ),
      ).toThrow('Unknown segment type "nope"')
    })

    it('rejects an unclosed type', () => {
      expect(() =>
        testApplication(
          s =>
            div(
              router(s, {
                // @ts-expect-error the type is not closed
                '/x?a=<int': () => p('x'),
              }),
            ),
          at('/'),
        ),
      ).toThrow('Malformed route pattern')
    })

    it('rejects an entry with no name', () => {
      expect(() =>
        testApplication(
          s =>
            div(
              router(s, {
                // @ts-expect-error the entry has no name
                '/x?=<int>': () => p('x'),
              }),
            ),
          at('/'),
        ),
      ).toThrow('Malformed route pattern')
    })
  })
})

describe('under a base path', () => {
  const lens = {
    get: (state: State) => state.location,
    set: (state: State, location: InternalLocation) => ({ ...state, location }),
  }
  const under = makeRouting<State, never>(lens, { basePath: '/spoiler' })
  const { a: plainA } = makeDom<State, never>()

  const table = {
    '/': () => p('home'),
    '/users/:id<int>': ({ id }: { id: number }) => p(`user ${id}`),
    '*': () => p('not found'),
  }

  const startingAt = (path: string) => ({
    ...newTestData(),
    navigation: {
      ...newTestData().navigation,
      locationHistory: [parseInternalLocation(path)],
    },
  })

  const lastPushed = (t: { data: ReturnType<typeof newTestData> }) => {
    const history = t.data.navigation.locationHistory
    return formatLocation(history[history.length - 1])
  }

  describe('getLocation', () => {
    it('is the location without the base', () => {
      const t = testApplication(
        s => div(s.location.path.format()),
        under.getLocation().map((location): State => ({ location })),
        undefined,
        startingAt('/spoiler/users/7?a=1'),
      )
      expect(t.state.location.path.format()).toBe('/users/7')
      expect(t.state.location.queryParams.map(q => q.name)).toEqual(['a'])
    })

    it('flags a location outside the base', () => {
      const t = testApplication(
        s => div(s.location.path.format()),
        under.getLocation().map((location): State => ({ location })),
        undefined,
        startingAt('/other'),
      )
      expect(t.state.location.outsideBase).toBe(true)
    })
  })

  describe('navigate and link', () => {
    const push = (
      make: (target: string) => Effect<State, never, unknown>,
      target: string,
      from: string,
    ) => {
      const app = (s: State) =>
        div(
          plainA(['id', 'go'])('go').on(
            'click',
            make(target) as Effect<State, never, void | EventActions>,
          ),
          s.location.path.format(),
        )
      return testApplication(app, at(from), undefined, startingAt(from)).run(
        click(one('#go')),
      )
    }

    it('puts the base in front of a path target', () => {
      expect(
        lastPushed(push(under.navigate, '/users/7?a=1#f', '/spoiler/')),
      ).toBe('/spoiler/users/7?a=1#f')
    })

    it('puts the base in front of the root', () => {
      expect(lastPushed(push(under.link, '/', '/spoiler/users/7'))).toBe(
        '/spoiler/',
      )
    })

    it('keeps the full current path for a fragment target', () => {
      expect(
        lastPushed(push(under.navigate, '#top', '/spoiler/users/7?a=1')),
      ).toBe('/spoiler/users/7?a=1#top')
    })

    it('adds nothing when there is no base', () => {
      const none = makeRouting<State, never>(lens)
      expect(lastPushed(push(none.navigate, '/users/7', '/'))).toBe('/users/7')
    })
  })

  describe('anchor', () => {
    const app = (s: State) =>
      div(
        under.anchor('/users/7?a=1', 'profile'),
        under.anchor('#top', 'top'),
        s.location.path.format(),
      )

    const anchors = () => testApplication(app, at('/')).findOneOrMore('a')

    it('writes an href that includes the base', () => {
      expect(anchors()[0].attrs).toContainEqual({
        name: 'href',
        value: '/spoiler/users/7?a=1',
      })
    })

    it('keeps a fragment href as it is', () => {
      expect(anchors()[1].attrs).toContainEqual({ name: 'href', value: '#top' })
    })

    it('takes its children', () => {
      expect(anchors().map(el => text(el))).toEqual(['profile', 'top'])
    })

    it('takes attributes first, like the other builders', () => {
      const t = testApplication(
        s =>
          div(
            under.anchor(['id', 'profile'], ['class', 'link'])(
              '/users/7',
              'go',
            ),
            s.location.path.format(),
          ),
        at('/'),
      )
      const anchor = t.findOne('#profile')
      expect(anchor.attrs).toContainEqual({ name: 'class', value: 'link' })
      expect(anchor.attrs).toContainEqual({
        name: 'href',
        value: '/spoiler/users/7',
      })
    })

    it('replaces an href passed as an attribute', () => {
      const t = testApplication(
        s =>
          div(
            under.anchor(['id', 'x'], ['href', '/wrong'])('/users/7', 'go'),
            s.location.path.format(),
          ),
        at('/'),
      )
      expect(
        t.findOne('#x').attrs.filter(attr => attr.name === 'href'),
      ).toEqual([{ name: 'href', value: '/spoiler/users/7' }])
    })

    it.each([
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
    ])('leaves a click with %j to the browser', modifiers => {
      const t = testApplication(
        s => div(under.anchor('/users/7', 'go'), s.location.path.format()),
        at('/'),
        undefined,
        startingAt('/spoiler/'),
      ).run(click(one('a'), modifiers))
      expect(lastPushed(t)).toBe('/spoiler/')
    })

    it('still navigates on a plain click', () => {
      const t = testApplication(
        s => div(under.anchor('/users/7', 'go'), s.location.path.format()),
        at('/'),
        undefined,
        startingAt('/spoiler/'),
      ).run(click(one('a')))
      expect(lastPushed(t)).toBe('/spoiler/users/7')
    })

    it('pushes the target with the base when clicked', () => {
      const t = testApplication(
        s => div(under.anchor('/users/7', 'go'), s.location.path.format()),
        at('/'),
        undefined,
        startingAt('/spoiler/'),
      ).run(click(one('a')))
      expect(lastPushed(t)).toBe('/spoiler/users/7')
    })

    it('pushes a fragment target keeping the full current path', () => {
      const t = testApplication(
        s => div(under.anchor('#top', 'go'), s.location.path.format()),
        at('/'),
        undefined,
        startingAt('/spoiler/users/7'),
      ).run(click(one('a')))
      expect(lastPushed(t)).toBe('/spoiler/users/7#top')
    })
  })

  describe('routing', () => {
    const group = _('x').apply(under.routing)
    const handlerFor = (type: string) =>
      group.listeners.find(listener => listener.type === type)!.handler as (
        location: InternalLocation,
      ) => Effect<State, never, void>

    const stateAfter = (type: string, browserPath: string) => {
      const app = (s: State) =>
        div(
          plainA(['id', 'go'])('go').on(
            'click',
            handlerFor(type)(parseInternalLocation(browserPath)),
          ),
          s.location.path.format(),
        )
      return testApplication(app, at('/')).run(click(one('#go'))).state.location
    }

    it.each(['locationchange', 'hashchange'])(
      'stores the location without the base on %s',
      type => {
        const location = stateAfter(type, '/spoiler/users/7?a=1')
        expect(formatLocation(location)).toBe('/users/7?a=1')
        expect(location.outsideBase).toBeUndefined()
      },
    )

    it('stores a flagged location for a path outside the base', () => {
      const location = stateAfter('locationchange', '/other/x')
      expect(location.outsideBase).toBe(true)
      expect(formatLocation(location)).toBe('/other/x')
    })

    it('strips the base from the location a popstate carries', () => {
      const handler = handlerFor('popstate') as unknown as (info: {
        location: InternalLocation
      }) => Effect<State, never, void>
      const app = (s: State) =>
        div(
          plainA(['id', 'go'])('go').on(
            'click',
            handler({ location: parseInternalLocation('/spoiler/users/9') }),
          ),
          s.location.path.format(),
        )
      const t = testApplication(app, at('/')).run(click(one('#go')))
      expect(formatLocation(t.state.location)).toBe('/users/9')
    })
  })

  describe('matching', () => {
    const render = (location: InternalLocation) =>
      text(
        testApplication(s => div(under.router(s, table)), {
          location,
        }).dom.body,
      )

    it('matches a stripped location', () => {
      expect(render(parseInternalLocation('/users/7'))).toBe('user 7')
    })

    it("renders nothing for a location outside the base, not even the '*' route", () => {
      const outside = stripBase(
        parseInternalLocation('/users/7'),
        parseBasePath('/spoiler'),
      )
      expect(outside.outsideBase).toBe(true)
      expect(render(outside)).toBe('')
    })

    it('renders nothing outside the base through the state form too', () => {
      const outside = stripBase(
        parseInternalLocation('/'),
        parseBasePath('/spoiler'),
      )
      const t = testApplication(s => div(under.router(s, table)), {
        location: outside,
      })
      expect(t.findOne('div').childNodes).toEqual([])
    })
  })
})

describe('matcher', () => {
  type Route =
    | { _tag: 'home' }
    | { _tag: 'user'; id: number; tab: string | undefined }
    | { _tag: 'tagged'; tags: readonly string[] }
    | { _tag: 'frag'; section: string }
    | { _tag: 'notFound' }

  const loc = (path: string) => parseInternalLocation(path)

  const match = matcher<Route>()({
    '/': () => ({ _tag: 'home' }),
    '/users/:id<int>?tab=<string?>': ({ id, tab }) => ({
      _tag: 'user',
      id,
      tab,
    }),
    '/tagged?tag=<string[]?>': ({ tag }) => ({ _tag: 'tagged', tags: tag }),
    '#section/:name': ({ name }) => ({ _tag: 'frag', section: name }),
    '*': () => ({ _tag: 'notFound' }),
  })

  it('returns what the matching handler returns', () => {
    expect(match(loc('/'))).toEqual({ _tag: 'home' })
  })

  it('passes the captured params, typed', () => {
    expect(match(loc('/users/7?tab=bio'))).toEqual({
      _tag: 'user',
      id: 7,
      tab: 'bio',
    })
    expect(match(loc('/users/7'))).toEqual({
      _tag: 'user',
      id: 7,
      tab: undefined,
    })
  })

  it('reads repeated query params', () => {
    expect(match(loc('/tagged?tag=a&tag=b'))).toEqual({
      _tag: 'tagged',
      tags: ['a', 'b'],
    })
  })

  it('matches a fragment pattern', () => {
    expect(match(loc('/anywhere#section/intro'))).toEqual({
      _tag: 'frag',
      section: 'intro',
    })
  })

  it("falls to the '*' route when nothing else matches", () => {
    expect(match(loc('/users/abc'))).toEqual({ _tag: 'notFound' })
    expect(match(loc('/nowhere'))).toEqual({ _tag: 'notFound' })
  })

  it("is undefined when nothing matches and there is no '*' route", () => {
    const strict = matcher<string>()({ '/': () => 'home' })
    expect(strict(loc('/nowhere'))).toBeUndefined()
  })

  it("is undefined outside the base path even with a '*' route", () => {
    const outside = stripBase(loc('/users/7'), parseBasePath('/spoiler'))
    expect(outside.outsideBase).toBe(true)
    expect(match(outside)).toBeUndefined()
  })

  it('takes the first match in table order', () => {
    const ordered = matcher<string>()({
      '/x': () => 'first',
      '/x#y': () => 'second',
    })
    expect(ordered(loc('/x#y'))).toBe('first')
  })

  it('calls the handler on each match, not once', () => {
    let calls = 0
    const counting = matcher<number>()({ '/': () => ++calls })
    counting(loc('/'))
    counting(loc('/'))
    expect(calls).toBe(2)
  })

  it('types the result as Out or undefined', () => {
    const route: Route | undefined = match(loc('/'))
    // @ts-expect-error the result may be undefined
    const definitely: Route = match(loc('/'))
    expect([route, definitely]).toHaveLength(2)
  })

  it('checks each handler return against Out', () => {
    matcher<Route>()({
      // @ts-expect-error not a Route
      '/': () => ({ _tag: 'nope' }),
    })
  })

  it('types handler params from the key', () => {
    matcher<string>()({
      '/users/:id<int>': ({ id }) => {
        // @ts-expect-error id is a number
        const s: string = id
        return s
      },
    })
  })

  it('checks the table once, when it is defined', () => {
    expect(() =>
      matcher<string>()({
        // @ts-expect-error a bare key names no part of the location
        'users/:id': () => 'x',
      }),
    ).toThrow('Route pattern "users/:id" must start with "/" or "#"')
    expect(() =>
      matcher<string>()({
        // @ts-expect-error no parser named nope
        '/x/:id<nope>': () => 'x',
      }),
    ).toThrow('Unknown segment type "nope"')
  })

  it("uses an app's custom parsers through makeRouting", () => {
    type UserId = number & { readonly _brand: 'UserId' }
    const userId: SegmentParser<UserId> = segment => {
      const n = Number(segment)
      return Number.isInteger(n) && n > 0 ? (n as UserId) : undefined
    }
    const parsers = { userId }
    const routing_ = makeRouting<State, never, typeof parsers>(
      {
        get: state => state.location,
        set: (state, location) => ({ ...state, location }),
      },
      { parsers },
    )
    const byId = routing_.matcher<UserId | 'none'>()({
      '/users/:id<userId>': ({ id }) => id,
      '*': () => 'none',
    })
    expect(byId(loc('/users/12'))).toBe(12)
    expect(byId(loc('/users/0'))).toBe('none')
  })

  it('takes parsers directly too', () => {
    const even: SegmentParser<number> = segment => {
      const n = Number(segment)
      return Number.isInteger(n) && n % 2 === 0 ? n : undefined
    }
    const parsers = { even }
    const evens = matcher<number | string, typeof parsers>({ parsers })({
      '/n/:n<even>': ({ n }) => n,
      '*': () => 'odd',
    })
    expect(evens(loc('/n/4'))).toBe(4)
    expect(evens(loc('/n/3'))).toBe('odd')
  })
})

describe('makeNavigation', () => {
  const nav = makeNavigation<State, never>({ basePath: '/spoiler' })

  it('strips the base from a browser location', () => {
    const location = nav.fromBrowser(
      parseInternalLocation('/spoiler/users/7?a=1'),
    )
    expect(formatLocation(location)).toBe('/users/7?a=1')
    expect(location.outsideBase).toBeUndefined()
  })

  it('flags a browser location outside the base', () => {
    expect(nav.fromBrowser(parseInternalLocation('/other')).outsideBase).toBe(
      true,
    )
  })

  it('needs no lens, and matches what makeRouting would', () => {
    const match = nav.matcher<string>()({
      '/users/:id<int>': ({ id }) => `u${id}`,
    })
    expect(
      match(nav.fromBrowser(parseInternalLocation('/spoiler/users/7'))),
    ).toBe('u7')
    expect(
      match(nav.fromBrowser(parseInternalLocation('/users/7'))),
    ).toBeUndefined()
  })

  it('writes anchor hrefs with the base', () => {
    const t = testApplication(() => div(nav.anchor('/users/7', 'go')), at('/'))
    expect(t.findOne('a').attrs).toContainEqual({
      name: 'href',
      value: '/spoiler/users/7',
    })
  })

  it('is included in makeRouting', () => {
    const full = makeRouting<State, never>(
      {
        get: state => state.location,
        set: (state, location) => ({ ...state, location }),
      },
      { basePath: '/spoiler' },
    )
    expect(
      formatLocation(full.fromBrowser(parseInternalLocation('/spoiler/x'))),
    ).toBe('/x')
  })
})

describe('percent-encoded path segments', () => {
  const match = matcher<unknown>()({
    '/u/:name': ({ name }) => ({ name }),
    '/n/:id<int>': ({ id }) => ({ id }),
    '/a b': () => 'literal',
    '/p#frag/:name': ({ name }) => ({ name }),
    '*': () => 'none',
  })
  const at = (path: string) => match(parseInternalLocation(path))

  it('decodes a segment before it is parsed', () => {
    expect(at('/u/a%20b')).toEqual({ name: 'a b' })
    expect(at('/n/%34%32')).toEqual({ id: 42 })
  })

  it('keeps an encoded slash inside one segment', () => {
    expect(at('/u/a%2Fb')).toEqual({ name: 'a/b' })
    expect(at('/u/a/b')).toBe('none')
  })

  it('compares a literal with the decoded text', () => {
    expect(at('/a%20b')).toBe('literal')
    expect(at('/A%20B')).toBe('literal')
  })

  it('decodes the path of a fragment too', () => {
    expect(at('/p#frag/x%20y')).toEqual({ name: 'x y' })
  })

  it('takes text that is not valid encoding as it is', () => {
    expect(at('/u/100%')).toEqual({ name: '100%' })
    expect(at('/u/%E0%A4')).toEqual({ name: '%E0%A4' })
  })

  it('does not decode what the location keeps', () => {
    expect(parseInternalLocation('/u/a%20b').path.elems).toEqual([
      '',
      'u',
      'a%20b',
    ])
  })
})
