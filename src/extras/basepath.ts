import { parsePath, type InternalLocation } from '../utils/url'

/** The segments of the path an app is served under; empty at the root. */
export type BasePath = readonly string[]

/** `''`, `'/'`, `'/app'` and `'/app/'` are read alike, so a substituted value need not be exact. */
export function parseBasePath(text: string): BasePath {
  return text.split('/').filter(segment => segment.length > 0)
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * The location relative to `base`. A location that is not under the base is
 * returned with `outsideBase` set and its path untouched; nothing can match it.
 * The query and fragment carry over unchanged.
 */
export function stripBase(
  location: InternalLocation,
  base: BasePath,
): InternalLocation {
  if (base.length === 0 || location.outsideBase) return location

  const elems = location.path.elems
  const underBase =
    elems[0] === '' &&
    base.every((segment, i) => sameText(segment, elems[i + 1] ?? ''))
  // A base segment missing from the path reads as '' above, which no
  // non-empty base segment equals.
  if (!underBase) return { ...location, outsideBase: true }

  return {
    ...location,
    path: parsePath('/' + elems.slice(base.length + 1).join('/')),
  }
}

/**
 * The location as it appears in the browser under `base`. A path that does not
 * start with `/` is left as it is.
 */
export function withBase(
  location: InternalLocation,
  base: BasePath,
): InternalLocation {
  const elems = location.path.elems
  if (base.length === 0 || elems[0] !== '') return location

  return {
    ...location,
    path: parsePath('/' + [...base, ...elems.slice(1)].join('/')),
  }
}
