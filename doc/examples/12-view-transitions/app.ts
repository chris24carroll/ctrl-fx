import { makeDom } from 'ctrl-fx/dom'
import { makeEffects } from 'ctrl-fx/effects'
import { createRouter, type InternalLocation } from 'ctrl-fx/router'

// --- Routes ---

type Route =
  | { _tag: 'list' }
  | { _tag: 'item'; id: string }
  | { _tag: 'notFound' }

const { match, link } = createRouter<Route>(
  {
    '/': () => ({ _tag: 'list' }),
    '/items/:id': p => ({ _tag: 'item', id: p.id }),
  },
  { basePath: '/12-view-transitions' },
)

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

const { _, div, div_, p_, h2_, a, ul_, li_, nav_ } = makeDom<State, never>()
const {
  getState,
  getLocation,
  noop,
  updateState,
  updateStateWithViewTransition,
} = makeEffects<State, never>()

/**
 * `uaAlreadyAnimated` is `hasUAVisualTransition` from the popstate event.
 * Safari drags its own page snapshot during a trackpad back/forward swipe; run
 * a view transition on top of that and the navigation animates twice. Keyboard
 * and button traversals don't set it, so those still get our slide. It is
 * false in browsers that never report it, which is the safe direction.
 */
const setRoute = (location: InternalLocation, uaAlreadyAnimated = false) =>
  getState().flatMap(state => {
    const next = match(location) ?? { _tag: 'notFound' as const }

    // A popstate runs this twice: ctrl-fx calls the onPopState listener, then
    // re-dispatches 'locationchange', which calls it again. Without this guard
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

function pageBody(state: State) {
  switch (state.route._tag) {
    case 'list':
      return div_(
        h2_('Trees'),
        p_('Pick one, then use your browser Back and Forward.'),
        ul_(
          ...items.map(id =>
            li_(
              a(['href', `/12-view-transitions/items/${id}`])(id).onClick(
                link(`/items/${id}`),
              ),
            ),
          ),
        ),
      )
    case 'item':
      return div_(
        h2_(state.route.id),
        p_(`Everything worth knowing about the ${state.route.id} tree.`),
        a(['href', '/12-view-transitions/'])('← back to the list').onClick(
          link('/'),
        ),
      )
    case 'notFound':
      return div_(h2_('404'), p_('No such tree.'))
  }
}

export const view = (state: State) =>
  _(
    // Outside .page, so it stays put while the pages slide beneath it.
    nav_(p_('A persistent bar. It does not move.')),
    // data-nav is the whole signal the stylesheet needs.
    div(
      ['class', 'page'],
      ['data-nav', state.navDirection ?? 'none'],
    )(pageBody(state)),
  )
    .onLocationChange(location => setRoute(location))
    .onPopState((location, { hasUAVisualTransition }) =>
      setRoute(location, hasUAVisualTransition),
    )

// --- Mount ---

export const initialState = getLocation().map(
  (location): State => ({
    route: match(location) ?? { _tag: 'notFound' },
    navDirection: null,
  }),
)
