import { describe, expect, it } from 'vitest'
import { advanceTime, click, one, testApplication } from 'ctrl-fx/testing'
import { directionBetween, initialState, view, type State } from './app'

/**
 * `updateStateWithViewTransition` behaves like `updateState` under ctrl-fx/testing: the fake
 * document runs the transition callback synchronously, so tests never have to
 * know a transition happened. That is the point -- swapping `updateState` for
 * `updateStateWithViewTransition` should not churn a single test.
 *
 * What is worth asserting is the part that is easy to get wrong: the direction
 * the CSS keys off. The animation itself is CSS and belongs in a browser.
 */

const list: State['route'] = { _tag: 'list' }
const item: State['route'] = { _tag: 'item', id: 'ash' }

describe('directionBetween', () => {
  it('calls a deeper route forward', () => {
    expect(directionBetween(list, item)).toBe('forward')
  })

  it('calls a shallower route backward', () => {
    expect(directionBetween(item, list)).toBe('backward')
  })

  it('calls a sideways move forward, since nothing is being unwound', () => {
    expect(directionBetween(item, { _tag: 'item', id: 'birch' })).toBe(
      'forward',
    )
  })
})

describe('navigating', () => {
  // Passing state directly rather than `initialState`, which reads the URL --
  // the harness serves '/', and this example is mounted under a basePath.
  const onTheList: State = { route: list, navDirection: null }

  it('starts with no direction, so the first render does not animate', () => {
    const t = testApplication(view, onTheList)
    expect(t.state.navDirection).toBeNull()
    expect(t.findOne('.page').attrs).toContainEqual({
      name: 'data-nav',
      value: 'none',
    })
  })

  it('renders the direction onto the element the stylesheet reads', () => {
    // Straight to the destination state: this is what setRoute produces, and
    // what the `:has(.page[data-nav='forward'])` rules in transitions.css
    // match on.
    const arrived: State = { route: item, navDirection: 'forward' }
    const t = testApplication(view, arrived)
    expect(t.findOne('.page').attrs).toContainEqual({
      name: 'data-nav',
      value: 'forward',
    })
  })

  it('pushes the destination when a link is clicked', () => {
    // The link is an `anchor_`, whose handler defers its pushState by a tick,
    // hence advanceTime. The harness records the navigation but does not
    // re-dispatch 'locationchange', so the route change itself is browser
    // behaviour and cannot complete here -- which is why the direction logic is
    // unit-tested above rather than driven through a click.
    const after = testApplication(view, onTheList).run(
      click(one('a[href=/12-view-transitions/items/ash]')),
      advanceTime(1),
    )

    expect(
      after.data.navigation.locationHistory.map(l => l.path.format()),
    ).toEqual(['/12-view-transitions/items/ash'])
  })

  it('leaves a ctrl-click to the browser, so the link opens in a new tab', () => {
    const after = testApplication(view, onTheList).run(
      click(one('a[href=/12-view-transitions/items/ash]'), { ctrlKey: true }),
      advanceTime(1),
    )

    expect(after.data.navigation.locationHistory).toEqual([])
  })

  it('starts on the 404 route when the URL is not under the base path', () => {
    // The harness's location is the root, which is outside '/12-view-transitions'.
    const t = testApplication(view, initialState)
    expect(t.state.route).toEqual({ _tag: 'notFound' })
  })
})
