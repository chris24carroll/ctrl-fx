import { parseFragment, type Fragment } from './fragment'
import { emptyPath, parsePath, type Path } from './path'
import type { QueryParam } from './queryparam'
import { formatQueryString, parseAllQueryParams } from './queryparam'
import { filterNot } from '../fn'
import { stringToInt } from '../types'

/**
 * Where the app is, relative to the base path it is served under.
 *
 * `outsideBase` is set only on a location that was not under the base path, in
 * which case `path` is the browser's full path and no route may match it.
 */
export interface InternalLocation {
  readonly path: Path
  readonly queryParams: readonly QueryParam[]
  readonly fragment?: Fragment
  readonly outsideBase?: true
}

export function formatLocation(loc: InternalLocation): string {
  return `${loc.path.format()}${formatQueryString(loc.queryParams)}${loc.fragment != null ? '#' + loc.fragment.format : ''}`
}

export function parseInternalLocation(s: string): InternalLocation {
  const fragStart = s.indexOf('#')

  let pathAndParams, fragment: Fragment | undefined

  if (fragStart < 0) {
    pathAndParams = s
    fragment = undefined
  } else {
    pathAndParams = s.substring(0, fragStart)
    fragment = parseFragment(s.substring(fragStart + 1))
  }

  let path, queryParams: readonly QueryParam[]
  const paramsStart = pathAndParams.indexOf('?')
  if (paramsStart < 0) {
    path = parsePath(pathAndParams)
    queryParams = []
  } else {
    path = parsePath(pathAndParams.substring(0, paramsStart))
    queryParams = parseAllQueryParams(pathAndParams.substring(paramsStart + 1))
  }

  return {
    path,
    queryParams,
    fragment,
  }
}

export interface Location {
  readonly protocol?: string
  readonly hostname?: string
  readonly port?: number
  readonly path: Path
  readonly queryParams: readonly QueryParam[]
  readonly fragment?: Fragment
}

export function internalLocationFromLocation(
  location: Location,
): InternalLocation {
  return {
    path: location.path,
    queryParams: location.queryParams,
    fragment: location.fragment,
  }
}

export const emptyLocation: InternalLocation = parseInternalLocation('')

/**
 * The browser's `location`, structurally — the six strings it exposes.
 *
 * Declared here rather than in the DOM shims because it is a URL concern, and
 * because `dom/events.ts` needs it to type the decoder for history events. Url
 * is a leaf; having the DOM layer depend on it keeps the arrow pointing the
 * right way.
 */
export type RawLocation = {
  readonly protocol: string
  readonly hostname: string
  readonly port: string
  readonly pathname: string
  readonly search: string
  readonly hash: string
}

/** Parses the browser's raw location strings into a `Location`. */
export function locationFromRaw(raw: RawLocation): Location {
  return {
    protocol: filterNot(raw.protocol?.trim(), p => p.length <= 0),
    hostname: filterNot(raw.hostname?.trim(), h => h.length <= 0),
    port: raw.port ? stringToInt(raw.port.trim()) : undefined,
    path: raw.pathname ? parsePath(raw.pathname) : emptyPath,
    queryParams: raw.search?.trim()
      ? parseAllQueryParams(raw.search.trim())
      : [],
    fragment: raw.hash ? parseFragment(raw.hash) : undefined,
  }
}
