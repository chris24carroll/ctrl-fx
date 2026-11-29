import {
  async,
  getLocation,
  log,
  noop,
  pushState,
  updateState,
  type Effect,
  type InternalLocation,
  type Lens,
} from '../effects'
import {
  isModifiedClick,
  makeDom,
  nodeGroup,
  type A,
  view,
  type Child,
  type Node,
  type NodeGroup,
  type View,
} from '../dom'
import type { AttrArg, AttrOrNodeIdArgs } from '../dom/attrs'
import type { NodeId } from '../dom/nodeid'
import type { EventActions } from '../dom/events'
import {
  formatLocation,
  parseFragment,
  parseInternalLocation,
  type QueryParam,
} from '../utils/url'
import { parseBasePath, stripBase, withBase, type BasePath } from './basepath'
import {
  builtinSegmentParsers,
  type SegmentParser,
  type SegmentParsers,
} from './segments'

export type { InternalLocation } from '../effects'

type Builtins = typeof builtinSegmentParsers

/** The parsers a route table can name: the built-ins, with `Custom` added or overriding. */
export type SegmentRegistry<Custom extends SegmentParsers> = Omit<
  Builtins,
  keyof Custom
> &
  Custom

/** How many values a param takes, and whether none is allowed. */
type Shape = 'one' | 'optional' | 'some' | 'many'

/** Stands in for a piece of a pattern that cannot be read, so the table can say which. */
type Malformed<Text extends string> = [name: '!', type: Text, shape: 'one']

type Unreadable<Text extends string> = Text extends
  `${string}<${string}` | `${string}>${string}`
  ? true
  : false

type SegmentParam<S extends string> = S extends `:${infer Name}<${infer Type}>`
  ? Type extends `${string}?` | `${string}[]${string}` | `${string}<${string}`
    ? [Malformed<S>]
    : [[name: Name, type: Type, shape: 'one']]
  : S extends `:${infer Name}`
    ? Unreadable<Name> extends true
      ? [Malformed<S>]
      : [[name: Name, type: 'string', shape: 'one']]
    : []

type PartParams<Part extends string> =
  Part extends `${infer Head}/${infer Tail}`
    ? [...SegmentParam<Head>, ...PartParams<Tail>]
    : SegmentParam<Part>

/** A query entry name the runtime would refuse: empty, or holding a bracket or `?`. */
type BadName<Name extends string> = Name extends ''
  ? true
  : Name extends `${string}${'<' | '>' | '[' | ']' | '?'}${string}`
    ? true
    : false

type QueryEntryParam<Name extends string, Spec extends string> =
  BadName<Name> extends true
    ? [Malformed<`${Name}=<${Spec}>`>]
    : Spec extends `${infer Type}[]?`
      ? [[name: Name, type: Type, shape: 'many']]
      : Spec extends `${infer Type}[]`
        ? [[name: Name, type: Type, shape: 'some']]
        : Spec extends `${infer Type}?`
          ? [[name: Name, type: Type, shape: 'optional']]
          : [[name: Name, type: Spec, shape: 'one']]

/** A literal entry has no params, but it can still be unreadable. */
type LiteralEntry<Entry extends string> = Entry extends `=${string}`
  ? [Malformed<Entry>]
  : Unreadable<Entry> extends true
    ? [Malformed<Entry>]
    : []

type QueryEntryParams<Entry extends string> =
  Entry extends `${infer Name}=<${infer Spec}>`
    ? Unreadable<Spec> extends true
      ? [Malformed<Entry>]
      : QueryEntryParam<Name, Spec>
    : LiteralEntry<Entry>

type QueryParams<Query extends string> =
  Query extends `${infer Head}&${infer Tail}`
    ? [...QueryEntryParams<Head>, ...QueryParams<Tail>]
    : QueryEntryParams<Query>

type MainPart<Pattern extends string> =
  Pattern extends `${infer Main}#${string}` ? Main : Pattern

type FragmentPart<Pattern extends string> =
  Pattern extends `${string}#${infer Fragment}` ? Fragment : ''

type PathOf<Part extends string> = Part extends `${infer Path}?${string}`
  ? Path
  : Part

type QueryOf<Part extends string> = Part extends `${string}?${infer Query}`
  ? Query
  : ''

/**
 * The params of a pattern in order: path, query, then the fragment's path and
 * query. A pattern is `[/path][?query][#fragment[?query]]`.
 */
type PatternParams<Pattern extends string> = [
  ...PartParams<PathOf<MainPart<Pattern>>>,
  ...QueryParams<QueryOf<MainPart<Pattern>>>,
  ...PartParams<PathOf<FragmentPart<Pattern>>>,
  ...QueryParams<QueryOf<FragmentPart<Pattern>>>,
]

type ParsedAs<
  Parsers extends SegmentParsers,
  Type extends string,
> = Type extends keyof Parsers ? NonNullable<ReturnType<Parsers[Type]>> : never

type ValueOf<
  Parsers extends SegmentParsers,
  Type extends string,
  Kind extends Shape,
> = Kind extends 'one'
  ? ParsedAs<Parsers, Type>
  : Kind extends 'optional'
    ? ParsedAs<Parsers, Type> | undefined
    : Kind extends 'some'
      ? readonly [ParsedAs<Parsers, Type>, ...ParsedAs<Parsers, Type>[]]
      : readonly ParsedAs<Parsers, Type>[]

/**
 * What a pattern captures, as a record of parsed values: `:name` and
 * `:name<type>` segments, and `name=<type>` query entries, in the path, the
 * fragment, and both queries. A query entry's type says how many values it
 * takes: `<T>` exactly one, `<T?>` zero or one, `<T[]>` one or more, and
 * `<T[]?>` zero or more.
 */
export type ParamsOf<
  Pattern extends string,
  Parsers extends SegmentParsers = Builtins,
> = {
  readonly [Entry in PatternParams<Pattern>[number] as Entry[0]]: ValueOf<
    Parsers,
    Entry[1],
    Entry[2]
  >
}

type UnknownSegmentTypes<
  Pattern extends string,
  Parsers extends SegmentParsers,
> = Exclude<PatternParams<Pattern>[number][1], keyof Parsers>

type ParamNames<Params extends unknown[]> = Params extends [
  [infer Name, string, Shape],
  ...infer Rest,
]
  ? Name | ParamNames<Rest>
  : never

type HasDuplicateName<Params extends unknown[]> = Params extends [
  [infer Name, string, Shape],
  ...infer Rest,
]
  ? Name extends ParamNames<Rest>
    ? true
    : HasDuplicateName<Rest>
  : false

/** What is wrong with a pattern, as a message type, or `never` if nothing is. */
export type PatternProblem<
  Pattern extends string,
  Parsers extends SegmentParsers,
> = Pattern extends '*'
  ? never
  : Pattern extends `/${string}` | `#${string}`
    ? [Extract<PatternParams<Pattern>[number], Malformed<string>>] extends [
        never,
      ]
      ? [UnknownSegmentTypes<Pattern, Parsers>] extends [never]
        ? HasDuplicateName<PatternParams<Pattern>> extends true
          ? `Duplicate param name in route ${Pattern}`
          : never
        : `Unknown segment type: ${UnknownSegmentTypes<Pattern, Parsers>}`
      : `Malformed route pattern: ${Extract<PatternParams<Pattern>[number], Malformed<string>>[1]}`
    : `Route pattern must start with "/" or "#": ${Pattern}`

/**
 * A route table: each handler receives what its own pattern key captures and
 * returns `Out`. A key is `[/path][?query][#fragment[?query]]`, or `'*'`;
 * either side of the `#` may be left out, but the key must start with `/` or
 * `#`. A key with a problem is typed as a message saying what it is.
 */
export type RouteTableOf<
  Table,
  Out,
  Parsers extends SegmentParsers = Builtins,
> = {
  [Pattern in keyof Table & string]: [
    PatternProblem<Pattern, Parsers>,
  ] extends [never]
    ? (params: ParamsOf<Pattern, Parsers>) => Out
    : PatternProblem<Pattern, Parsers>
}

/** A route table whose handlers return nodes, for `router`. */
export type RouteTable<
  Table,
  State,
  Event,
  Parsers extends SegmentParsers = Builtins,
> = RouteTableOf<Table, Node<State, Event>, Parsers>

/** Where an app is served from; see `makeRouting`. */
export type BaseOptions = {
  /** The path the app is served under, such as `'/spoiler'`. Defaults to the root. */
  readonly basePath?: string
}

function routingFor<State, Event>(
  lens: Lens<State, InternalLocation>,
  base: BasePath,
) {
  const setLocation = (browserLocation: InternalLocation) => {
    const location = stripBase(browserLocation, base)
    const update = updateState<State, Event>(state => lens.set(state, location))

    return location.outsideBase
      ? log<State, Event>(
          `ctrl-fx: ${formatLocation(location)} is outside the base path /${base.join('/')}`,
        ).and(update)
      : update
  }

  return (view: NodeGroup<State, Event>): NodeGroup<State, Event> =>
    view
      .on('locationchange', setLocation)
      .on('popstate', info => setLocation(info.location))
      .on('hashchange', setLocation)
}

/**
 * Keeps the location in state, relative to `options.basePath`. A location
 * outside the base is stored flagged `outsideBase` and logged.
 */
export function routing<State, Event>(
  lens: Lens<State, InternalLocation>,
  options?: BaseOptions,
) {
  return routingFor<State, Event>(lens, parseBasePath(options?.basePath ?? ''))
}

/** The pattern that matches any location, tried after every other pattern. */
const fallbackPattern = '*'

type Handler = (params: never) => unknown

type Segment =
  | { readonly literal: string }
  | { readonly name: string; readonly parse: SegmentParser<unknown> }

/** One `name=...` entry of a query: a literal to require, or a param to capture. */
type QueryEntry =
  | { readonly name: string; readonly literal: string }
  | {
      readonly name: string
      readonly parse: SegmentParser<unknown>
      readonly shape: 'one' | 'optional' | 'some' | 'many'
    }

/** A path with the query that follows it; an absent path matches any. */
type Part = {
  readonly path: readonly Segment[] | undefined
  readonly query: readonly QueryEntry[]
}

/** A route with each part it names compiled; an absent fragment matches any. */
type CompiledRoute = {
  readonly main: Part
  readonly fragment: Part | undefined
  readonly handler: Handler
}

const paramSegment = /^:([^<>?[\]&=]+)(?:<([^<>]+)>)?$/

function malformed(pattern: string, detail: string): Error {
  return new Error(`Malformed route pattern "${pattern}": ${detail}`)
}

function lookup(
  typeName: string,
  pattern: string,
  parsers: SegmentParsers,
): SegmentParser<unknown> {
  const parse = parsers[typeName]
  if (!parse) {
    throw new Error(`Unknown segment type "${typeName}" in route "${pattern}"`)
  }
  return parse
}

function claim(name: string, pattern: string, names: Set<string>): void {
  if (names.has(name)) {
    throw new Error(`Duplicate param name "${name}" in route "${pattern}"`)
  }
  names.add(name)
}

function compileSegments(
  part: string,
  pattern: string,
  parsers: SegmentParsers,
  names: Set<string>,
): Segment[] {
  return part.split('/').map(text => {
    if (!text.startsWith(':')) return { literal: text }

    const param = paramSegment.exec(text)
    if (!param) throw malformed(pattern, `"${text}" is not a param`)

    const [, name, typeName = 'string'] = param
    claim(name, pattern, names)
    return { name, parse: lookup(typeName, pattern, parsers) }
  })
}

function compileQuery(
  query: string,
  pattern: string,
  parsers: SegmentParsers,
  names: Set<string>,
): QueryEntry[] {
  return query
    .split('&')
    .filter(entry => entry.length > 0)
    .map(entry => {
      const equals = entry.indexOf('=')
      const name = equals < 0 ? entry : entry.slice(0, equals)
      const value = equals < 0 ? '' : entry.slice(equals + 1)

      if (name === '' || /[<>[\]?]/.test(name)) {
        throw malformed(pattern, `"${entry}" has no usable name`)
      }
      if (!value.startsWith('<')) {
        if (/[<>]/.test(value)) {
          throw malformed(pattern, `"${entry}" is not a literal or a param`)
        }
        return { name, literal: value }
      }
      if (!value.endsWith('>') || /[<>]/.test(value.slice(1, -1))) {
        throw malformed(pattern, `"${entry}" is not a param`)
      }

      const spec = value.slice(1, -1)
      const [typeName, shape] = spec.endsWith('[]?')
        ? ([spec.slice(0, -3), 'many'] as const)
        : spec.endsWith('[]')
          ? ([spec.slice(0, -2), 'some'] as const)
          : spec.endsWith('?')
            ? ([spec.slice(0, -1), 'optional'] as const)
            : ([spec, 'one'] as const)

      claim(name, pattern, names)
      return { name, parse: lookup(typeName, pattern, parsers), shape }
    })
}

/** Splits `path?query` at the first `?`. An empty path is not constrained. */
function compilePart(
  text: string,
  pattern: string,
  parsers: SegmentParsers,
  names: Set<string>,
): Part {
  const question = text.indexOf('?')
  const path = question < 0 ? text : text.slice(0, question)
  const query = question < 0 ? '' : text.slice(question + 1)

  return {
    path:
      path === '' ? undefined : compileSegments(path, pattern, parsers, names),
    query: compileQuery(query, pattern, parsers, names),
  }
}

/** Validates every pattern up front, so a bad one fails whatever the location. */
function compileRoutes(
  routes: Readonly<Record<string, unknown>>,
  parsers: SegmentParsers,
): { compiled: CompiledRoute[]; fallback: Handler | undefined } {
  const compiled: CompiledRoute[] = []
  let fallback: Handler | undefined

  for (const [pattern, handler] of Object.entries(routes)) {
    if (pattern === fallbackPattern) {
      fallback = handler as Handler
      continue
    }
    if (!pattern.startsWith('/') && !pattern.startsWith('#')) {
      throw new Error(`Route pattern "${pattern}" must start with "/" or "#"`)
    }

    const hash = pattern.indexOf('#')
    const names = new Set<string>()

    compiled.push({
      main: compilePart(
        hash < 0 ? pattern : pattern.slice(0, hash),
        pattern,
        parsers,
        names,
      ),
      fragment:
        hash < 0
          ? undefined
          : compilePart(pattern.slice(hash + 1), pattern, parsers, names),
      handler: handler as Handler,
    })
  }

  return { compiled, fallback }
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * A path element as the person meant it. The location keeps the text as it
 * was written, so `a%20b` is decoded here, where it is compared and parsed --
 * after the path was split on `/`, so `%2F` stays inside one segment. Text
 * that is not valid encoding, a stray `%`, is taken as it is, as it is for a
 * query value.
 */
function decodeSegment(elem: string): string {
  try {
    return decodeURIComponent(elem)
  } catch {
    return elem
  }
}

function matchSegments(
  segments: readonly Segment[],
  elems: readonly string[],
  params: Record<string, unknown>,
): boolean {
  if (segments.length !== elems.length) return false

  return segments.every((segment, i) => {
    const elem = decodeSegment(elems[i])
    if ('literal' in segment) return sameText(segment.literal, elem)

    const value = segment.parse(elem)
    if (value === undefined) return false
    params[segment.name] = value
    return true
  })
}

/**
 * A value that is present and does not parse is not a match, and neither are
 * several values for a param that takes one. A flag with no value is read as
 * the empty string.
 */
function matchQuery(
  entries: readonly QueryEntry[],
  queryParams: readonly QueryParam[],
  params: Record<string, unknown>,
): boolean {
  return entries.every(entry => {
    const values = queryParams
      .filter(queryParam => sameText(queryParam.name, entry.name))
      .map(queryParam => queryParam.value ?? '')

    if ('literal' in entry) {
      return values.length === 1 && sameText(values[0], entry.literal)
    }

    const parsed = values.map(entry.parse)
    if (parsed.some(value => value === undefined)) return false

    if (entry.shape === 'one') {
      if (parsed.length !== 1) return false
      params[entry.name] = parsed[0]
    } else if (entry.shape === 'optional') {
      if (parsed.length > 1) return false
      params[entry.name] = parsed[0]
    } else if (entry.shape === 'some') {
      if (parsed.length === 0) return false
      params[entry.name] = parsed
    } else {
      params[entry.name] = parsed
    }
    return true
  })
}

function matchPart(
  part: Part,
  path: readonly string[],
  queryParams: readonly QueryParam[],
  params: Record<string, unknown>,
): boolean {
  if (part.path && !matchSegments(part.path, path, params)) return false
  return matchQuery(part.query, queryParams, params)
}

type CompiledRoutes = ReturnType<typeof compileRoutes>

/** A flagged location is outside the app, so nothing matches it, `'*'` included. */
function matchCompiled(
  location: InternalLocation,
  { compiled, fallback }: CompiledRoutes,
): unknown {
  if (location.outsideBase) return undefined

  for (const route of compiled) {
    const params: Record<string, unknown> = {}

    if (
      !matchPart(route.main, location.path.elems, location.queryParams, params)
    ) {
      continue
    }

    if (route.fragment) {
      const fragment = location.fragment
      if (
        !fragment ||
        !matchPart(
          route.fragment,
          fragment.path.elems,
          fragment.queryParams,
          params,
        )
      ) {
        continue
      }
    }

    return route.handler(params as never)
  }

  return fallback?.({} as never)
}

/** A group of the matched route's node, or an empty group when nothing matches. */
function matchedGroup<State, Event>(
  location: InternalLocation,
  routes: Readonly<Record<string, unknown>>,
  parsers: SegmentParsers,
): NodeGroup<State, Event> {
  const matched = matchCompiled(location, compileRoutes(routes, parsers)) as
    Node<State, Event> | undefined
  return matched ? nodeGroup(matched) : nodeGroup()
}

const registry = (custom?: SegmentParsers): SegmentParsers => ({
  ...builtinSegmentParsers,
  ...custom,
})

function matcherFor<Out, Custom extends SegmentParsers>(custom?: Custom) {
  const parsers = registry(custom)

  return <const Table>(
    routes: RouteTableOf<Table, Out, SegmentRegistry<Custom>>,
  ) => {
    const compiled = compileRoutes(routes, parsers)
    return (location: InternalLocation): Out | undefined =>
      matchCompiled(location, compiled) as Out | undefined
  }
}

/**
 * A route table that returns data, for an app that keeps the matched route in
 * its state and chooses what to render from it. Call it twice: the first call
 * names `Out`, which a handler's return is then checked against, so a tagged
 * union keeps its literal tags; the second takes the table.
 *
 * ```ts
 * const match = matcher<Route>()({
 *   '/': () => ({ _tag: 'home' }),
 *   '/users/:id<int>': ({ id }) => ({ _tag: 'user', id }),
 *   '*': () => ({ _tag: 'notFound' }),
 * })
 * match(location) // Route | undefined
 * ```
 *
 * The result is `undefined` for a location no route matches, and for any
 * location outside the base path, whether or not there is a `'*'` route. The
 * table is checked once, when it is defined, so a bad pattern throws there.
 * Name `Custom` (`typeof parsers`) with `Out` when passing `parsers`.
 */
export function matcher<
  Out,
  Custom extends SegmentParsers = Record<never, never>,
>(options?: { readonly parsers?: Custom }) {
  return matcherFor<Out, Custom>(options?.parsers)
}

/**
 * Renders the node of the first route whose pattern matches `location`, or the
 * `'*'` route if none does, or nothing. A `:name<type>` segment is parsed by
 * the parser of that name, and a segment that does not parse is not a match.
 *
 * The view re-renders only when the location or `key` changes. A handler may
 * close over anything, but whatever it captures besides its params must be in
 * `key`, or it will show stale values. `key` is compared deeply, ignoring
 * functions.
 */
export function routeAt<
  State,
  Event,
  const Table,
  Custom extends SegmentParsers = Record<never, never>,
>(
  location: InternalLocation,
  routes: RouteTable<Table, State, Event, SegmentRegistry<Custom>>,
  key?: unknown,
  parsers?: Custom,
): View<State, Event> {
  return view<State, { location: string; key: unknown }, Event>('router', () =>
    matchedGroup<State, Event>(location, routes, registry(parsers)),
  )({ location: formatLocation(location), key })
}

/**
 * `routeAt` for the location in `state`, read through `lens`, with `state` as
 * the key: the view re-renders whenever `state` does, so handlers may close
 * over it. Use `routeAt` to depend on less than the whole state.
 */
export function router<
  State,
  Event,
  Custom extends SegmentParsers = Record<never, never>,
>(lens: Lens<State, InternalLocation>, parsers?: Custom) {
  return <const Table>(
    state: State,
    routes: RouteTable<Table, State, Event, SegmentRegistry<Custom>>,
  ): View<State, Event> =>
    routeAt<State, Event, Table, Custom>(
      lens.get(state),
      routes,
      state,
      parsers,
    )
}

/** What `formatPattern` takes for a pattern: its params, or what is wrong with it. */
type FormatArgs<Pattern extends string, Parsers extends SegmentParsers> = [
  PatternProblem<Pattern, Parsers>,
] extends [never]
  ? keyof ParamsOf<Pattern, Parsers> extends never
    ? [params?: ParamsOf<Pattern, Parsers>]
    : [params: ParamsOf<Pattern, Parsers>]
  : [problem: PatternProblem<Pattern, Parsers>]

function formatValue(
  name: string,
  type: SegmentParser<unknown>,
  value: unknown,
  pattern: string,
): string {
  const text = String(value)
  if (type(text) === undefined) {
    throw new Error(
      `Param "${name}" of route "${pattern}" cannot be written as "${text}": the parser for its type does not accept that`,
    )
  }
  return encodeURIComponent(text)
}

function formatPart(
  part: Part,
  pattern: string,
  params: Readonly<Record<string, unknown>>,
): string {
  const path = part.path
    ? part.path
        .map(segment => {
          if ('literal' in segment) return segment.literal
          const value = params[segment.name]
          if (value === undefined) {
            throw new Error(
              `Missing param "${segment.name}" for route "${pattern}"`,
            )
          }
          return formatValue(segment.name, segment.parse, value, pattern)
        })
        .join('/')
    : ''

  const entries = part.query.flatMap(entry => {
    if ('literal' in entry) {
      return [`${entry.name}=${encodeURIComponent(entry.literal)}`]
    }
    const value = params[entry.name]
    if (value === undefined) {
      if (entry.shape === 'one' || entry.shape === 'some') {
        throw new Error(`Missing param "${entry.name}" for route "${pattern}"`)
      }
      return []
    }
    const values = Array.isArray(value) ? value : [value]
    if (entry.shape === 'some' && values.length === 0) {
      throw new Error(`Missing param "${entry.name}" for route "${pattern}"`)
    }
    return values.map(
      one =>
        `${entry.name}=${formatValue(entry.name, entry.parse, one, pattern)}`,
    )
  })

  return entries.length > 0 ? `${path}?${entries.join('&')}` : path
}

function formatWith(
  parsers: SegmentParsers,
  pattern: string,
  params: Readonly<Record<string, unknown>> | undefined,
): string {
  if (pattern === fallbackPattern) {
    throw new Error(`The pattern "*" describes no location to write out`)
  }
  if (!pattern.startsWith('/') && !pattern.startsWith('#')) {
    throw new Error(`Route pattern "${pattern}" must start with "/" or "#"`)
  }

  const { compiled } = compileRoutes({ [pattern]: noop }, parsers)
  const [route] = compiled
  const values = params ?? {}

  const main = formatPart(route.main, pattern, values)
  const fragment = route.fragment
    ? `#${formatPart(route.fragment, pattern, values)}`
    : ''
  return `${main}${fragment}`
}

/** `formatPattern` for patterns that name `Custom` segment types as well. */
function formatterFor<Custom extends SegmentParsers>(custom?: Custom) {
  const parsers = registry(custom)
  return <const Pattern extends string>(
    pattern: Pattern,
    ...args: FormatArgs<Pattern, SegmentRegistry<Custom>>
  ): string => formatWith(parsers, pattern, args[0] as Record<string, unknown>)
}

/**
 * The location a pattern describes, written out: the inverse of what a route
 * table's matching does. Path segments and query entries are filled in from
 * `params`, which is typed from the pattern just as a handler's is, and the
 * result is a target for `navigate`, `link` or an `href`.
 *
 * ```ts
 * formatPattern('/users/:id<int>?tab=<string?>', { id: 42, tab: 'posts' })
 * // '/users/42?tab=posts'
 * ```
 *
 * An optional entry that is absent is left out. A value the parser for its
 * type would not accept is an error, so a number that is not an integer is
 * not written as an `<int>`. A missing required param is an error too. Only
 * the built-in segment types are known here; `makeNavigation` and
 * `makeRouting` return a `format` that knows the app's own.
 */
export const formatPattern = formatterFor<Record<never, never>>()

function navigateFor<State, Event>(base: BasePath) {
  return (target: string): Effect<State, Event, void> => {
    if (!target.startsWith('#')) {
      return pushState<State, Event>(
        withBase(parseInternalLocation(target), base),
      )
    }

    const fragment = parseFragment(target)
    return getLocation<State, Event>().flatMap(current =>
      pushState<State, Event>({ ...current, fragment }),
    )
  }
}

function linkFor<State, Event>(base: BasePath) {
  const navigateTo = navigateFor<State, Event>(base)
  return (target: string): Effect<State, Event, EventActions> =>
    async(navigateTo(target), 0).as({ preventDefault: true })
}

/**
 * An effect describing a `history.pushState` to `target`. A target starting
 * with `#` replaces only the fragment, keeping the current path and query.
 */
export function navigate<State, Event>(
  target: string,
): Effect<State, Event, void> {
  return navigateFor<State, Event>([])(target)
}

/**
 * `navigate` to `target`, as a click handler on an `<a>`. Produces
 * `{ preventDefault: true }` to suppress the browser's own navigation.
 */
export function link<State, Event>(
  target: string,
): Effect<State, Event, EventActions> {
  return linkFor<State, Event>([])(target)
}

export type RoutingOptions<Custom extends SegmentParsers> = BaseOptions & {
  /** Segment types for this app's route tables, beside the built-ins. */
  readonly parsers?: Custom
}

/**
 * `anchor`, told apart by its first argument as the element builders are: a
 * string is the target, and an attribute or a `NodeId` starts the attributes.
 */
type AnchorBuilder<State, Event> = {
  (target: string, ...children: Child<State, Event>[]): A<State, Event>
  (
    first: AttrArg | NodeId,
    ...rest: (AttrArg | NodeId)[]
  ): (target: string, ...children: Child<State, Event>[]) => A<State, Event>
}

/**
 * Binds an app's navigation to its `State`, `Event` and options, once, with no
 * location in state. Everything returned reads and writes locations relative
 * to `options.basePath`, so the app deals only in paths that do not include
 * it. Name `Custom` explicitly (`typeof parsers`) when also naming `State` and
 * `Event`, since TypeScript does not infer a trailing type argument then.
 *
 * - `matcher<Out>()(table)`: `matcher`, with this app's `parsers`.
 * - `getLocation`: the initial location, for the app's initial state.
 * - `fromBrowser(location)`: the location a `locationchange`, `popstate` or
 *   `hashchange` handler receives, relative to the base. Flagged `outsideBase`
 *   if it is not under it.
 * - `href(target)`: the `href` an `anchor` to `target` has, base path included.
 * - `format(pattern, params)`: `formatPattern`, knowing this app's `parsers`.
 * - `navigate`, `link`: push `target`, a path (`'/users/42'`) or a fragment
 *   (`'#top'`). Targets are written without the base path.
 * - `anchor(target, ...children)`, or `anchor(...attrs)(target, ...children)`
 *   with attributes: an `<a>` whose `href` includes the base path and whose
 *   click navigates without leaving the page. Its `href` replaces any in
 *   `attrs`. A click the browser would treat as something else (a new tab for
 *   ctrl or cmd, a new window for shift, a download for alt) is left to it.
 *
 * Elements built with plain `a(['href', ...])` are untouched, which is what a
 * link out of the app wants.
 *
 * An app that keeps the location in its state uses `makeRouting`, which adds
 * what needs somewhere to put it.
 */
export function makeNavigation<
  State,
  Event,
  Custom extends SegmentParsers = Record<never, never>,
>(options?: RoutingOptions<Custom>) {
  const base = parseBasePath(options?.basePath ?? '')
  const { a } = makeDom<State, Event>()
  const linkTo = linkFor<State, Event>(base)

  const hrefOf = (target: string) =>
    target.startsWith('#')
      ? target
      : formatLocation(withBase(parseInternalLocation(target), base))

  const anchorWith =
    (attrs: AttrOrNodeIdArgs) =>
    (target: string, ...children: Child<State, Event>[]) =>
      a(
        ['href', hrefOf(target)],
        ...attrs.filter(attr => !(Array.isArray(attr) && attr[0] === 'href')),
      )(...children).on('click', click =>
        isModifiedClick(click) || click.defaultPrevented
          ? noop<State, Event>()
          : linkTo(target),
      )

  const anchor = ((...args: readonly unknown[]) => {
    const [first] = args
    return typeof first === 'string'
      ? anchorWith([])(first, ...(args.slice(1) as Child<State, Event>[]))
      : anchorWith(args as AttrOrNodeIdArgs)
  }) as AnchorBuilder<State, Event>

  return {
    matcher: <Out>() => matcherFor<Out, Custom>(options?.parsers),
    getLocation: () =>
      getLocation<State, Event>().map(current => stripBase(current, base)),
    fromBrowser: (location: InternalLocation) => stripBase(location, base),
    format: formatterFor<Custom>(options?.parsers),
    href: hrefOf,
    navigate: navigateFor<State, Event>(base),
    link: linkTo,
    anchor,
  }
}

/**
 * `makeNavigation` for an app that keeps the current location in its state,
 * reached through `lens`: it adds what reads and writes that location.
 *
 * - `routing`: a decorator for the root view that keeps the location in state
 *   as the browser's changes, relative to the base. A location outside the
 *   base is stored flagged `outsideBase` and logged.
 * - `router(state, table)`: render the node of the route that matches the
 *   location in `state`, or nothing.
 * - `routeAt(location, table, key?)`: the same for a location, re-rendering
 *   only when it or `key` changes. A location outside the base renders
 *   nothing, not even the `'*'` route.
 */
export function makeRouting<
  State,
  Event,
  Custom extends SegmentParsers = Record<never, never>,
>(lens: Lens<State, InternalLocation>, options?: RoutingOptions<Custom>) {
  const base = parseBasePath(options?.basePath ?? '')
  const parsers = options?.parsers

  return {
    ...makeNavigation<State, Event, Custom>(options),
    routing: routingFor<State, Event>(lens, base),
    router: router<State, Event, Custom>(lens, parsers),
    routeAt<const Table>(
      location: InternalLocation,
      routes: RouteTable<Table, State, Event, SegmentRegistry<Custom>>,
      key?: unknown,
    ) {
      return routeAt<State, Event, Table, Custom>(
        location,
        routes,
        key,
        parsers,
      )
    },
  }
}
