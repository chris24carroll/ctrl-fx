import { makeDom } from 'ctrl-fx/dom'
import { makeEffects, type InternalLocation } from 'ctrl-fx/effects'
import { makeNavigation } from 'ctrl-fx/extras'

// --- Routes ---

type Route =
  { _tag: 'list' } | { _tag: 'item'; id: string } | { _tag: 'notFound' }

// This example keeps the matched route in its state, not the location, and
// listens for location changes itself: it has to, because which updates
// animate is the point. `makeNavigation` is the routing that needs no location
// in state. `basePath` is where the example is served from.
const { matcher, anchor, getLocation, fromBrowser } = makeNavigation<
  State,
  never
>({ basePath: '/12-view-transitions' })

const match = matcher<Route>()({
  '/': () => ({ _tag: 'list' }),
  '/items/:id': ({ id }) => ({ _tag: 'item', id }),
})

const notFound: Route = { _tag: 'notFound' }

const routeKey = (route: Route) => JSON.stringify(route)

/** How deep the route sits. Going shallower is "back". */
const depth = (route: Route) => (route._tag === 'item' ? 1 : 0)

/**
 * Which way a navigation went, so the CSS can pick a direction. A real app
 * with more than two levels usually keeps a stack of the entries it pushed and
 * asks whether the destination is behind the current page; comparing depth is
 * the smallest thing that works here.
 */
export function directionBetween(
  from: Route,
  to: Route,
): 'forward' | 'backward' {
  return depth(to) < depth(from) ? 'backward' : 'forward'
}

// --- State ---

export type State = {
  route: Route
  /** Rendered as `data-nav`, which is all the CSS needs to pick a direction. */
  navDirection: 'forward' | 'backward' | null
}

// --- App ---

const { _, div, p, h2, ul, li, nav } = makeDom<State, never>()
const { getState, noop, updateState, updateStateWithViewTransition } =
  makeEffects<State, never>()

/**
 * `uaAlreadyAnimated` is `hasUAVisualTransition` from the popstate event.
 * Safari drags its own page snapshot during a trackpad back/forward swipe; run
 * a view transition on top of that and the navigation animates twice. Keyboard
 * and button traversals don't set it, so those still get our slide. It is
 * false in browsers that never report it, which is the safe direction.
 *
 * `fromBrowser` makes the location relative to the base path, as `match`
 * expects. A location outside it matches nothing.
 */
const setRoute = (
  browserLocation: InternalLocation,
  uaAlreadyAnimated = false,
) =>
  getState().flatMap(state => {
    const next = match(fromBrowser(browserLocation)) ?? notFound

    // A popstate runs this twice: ctrl-fx calls the `popstate` listener, then
    // re-dispatches 'locationchange', which calls the other. Without this guard
    // the second pass starts a second transition that aborts the first.
    if (routeKey(state.route) === routeKey(next)) return noop()

    const navDirection = directionBetween(state.route, next)

    // The only difference between an animated navigation and a plain one.
    // `updateStateWithViewTransition` is `updateState` whose DOM commit runs inside
    // document.startViewTransition; everything else is ordinary CSS.
    const commit = uaAlreadyAnimated
      ? updateState
      : updateStateWithViewTransition
    return commit(s => ({ ...s, route: next, navDirection }))
  })

// --- Views ---

const items = ['ash', 'birch', 'cedar']

// `anchor_` writes an `href` that includes the base path and navigates without
// reloading the page, so these links need no handler of their own.
function pageBody(state: State) {
  switch (state.route._tag) {
    case 'list':
      return div(
        h2('Trees'),
        p('Pick one, then use your browser Back and Forward.'),
        ul(...items.map(id => li(anchor(`/items/${id}`, id)))),
      )
    case 'item':
      return div(
        h2(state.route.id),
        p(`Everything worth knowing about the ${state.route.id} tree.`),
        anchor('/', '← back to the list'),
      )
    case 'notFound':
      return div(h2('404'), p('No such tree.'))
  }
}

export const view = (state: State) =>
  _(
    // Outside .page, so it stays put while the pages slide beneath it.
    nav(p('A persistent bar. It does not move.')),
    // data-nav is the whole signal the stylesheet needs.
    div(
      ['class', 'page'],
      ['data-nav', state.navDirection ?? 'none'],
    )(pageBody(state)),
  )
    // `popstate` hands the listener a `PopStateInfo`: the location, whether the
    // browser already animated this traversal, and the saved scroll position.
    .on('locationchange', location => setRoute(location))
    .on('popstate', ({ location, hasUAVisualTransition }) =>
      setRoute(location, hasUAVisualTransition),
    )

// --- Mount ---

export const initialState = getLocation().map((location): State => ({
  route: match(location) ?? notFound,
  navDirection: null,
}))
