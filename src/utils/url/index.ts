/**
 * URLs: parsing them, formatting them, and the pieces they are made of.
 *
 * Under `utils/` rather than at the top level, because parsing a URL is not a
 * ctrl-fx concept -- it is generic string handling, like `lens` and `result`
 * beside it. The top level of `src/` is for what the framework *is*.
 *
 * Not under `effects/`, though: the router and the DOM layer's popstate
 * handling both need to talk about locations and paths, and neither should have
 * to depend on the effect system to do it.
 */
export { parsePath, emptyPath, type Path } from './path'
export { parseFragment, type Fragment } from './fragment'
export {
  parseAllQueryParams,
  formatQueryString,
  type QueryParam,
} from './queryparam'
export {
  parseInternalLocation,
  formatLocation,
  type InternalLocation,
} from './location'
