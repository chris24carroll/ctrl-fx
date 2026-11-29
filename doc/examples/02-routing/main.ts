import { lensFromProp, manageApplication } from 'ctrl-fx'
import { makeDom } from 'ctrl-fx/dom'
import { makeEffects, type InternalLocation } from 'ctrl-fx/effects'
import { makeRouting } from 'ctrl-fx/extras'

// --- State ---

// Routing keeps the current location in the application state, and the view
// renders from it. That is all the state this example has.
type State = { location: InternalLocation }

// --- Routing ---

// `makeRouting` binds the routing helpers to this application's state, once.
// It needs to know where the location lives, which is what the lens says:
// `lensFromProp<State>()('location')` focuses on that field.
//
// `basePath` is where the application is served from, so the routes below
// can be written without it. The examples are served under '/02-routing'; an
// application served from the root leaves the option out.
const { routing, router, anchor, getLocation, navigate } = makeRouting<
  State,
  never
>(lensFromProp<State>()('location'), { basePath: '/02-routing' })

// --- App ---

const { _, div, p, h2, button, nav, ul, li } = makeDom<State, never>()
const { go } = makeEffects<State, never>()

// `anchor_` is an `<a>` that goes to its path without reloading the page. Its
// `href` is right for the base path, so it still opens in a new tab.
const navBar = () =>
  nav(
    ul(
      li(anchor('/', 'Home')),
      li(anchor('/about', 'About')),
      li(anchor('/users/42', 'User 42')),
      li(anchor('/users/42?tab=posts', 'User 42, posts')),
      li(anchor('/users/abc', 'User abc')),
    ),
  )

// A route table: each key is a pattern and each handler returns what to show.
//
// `:id<int>` captures a path segment and parses it, so `id` is a number. A
// segment that doesn't parse isn't a match: '/users/abc' falls through to the
// '*' route. `?tab=<string?>` reads an optional query parameter, which is
// `undefined` when absent. The first pattern that matches wins.
const pages = (state: State) =>
  router(state, {
    '/': () =>
      div(
        h2('Home'),
        p('Welcome! Use the nav links or the button below.'),
        button('Go to About').on('click', navigate('/about')),
      ),
    '/about': () =>
      div(h2('About'), p('This example shows routing with ctrl-fx.')),
    '/users/:id<int>?tab=<string?>': ({ id, tab }) =>
      div(
        h2(`User ${id}`),
        p(`Showing profile for user ID ${id}, on the ${tab ?? 'main'} tab.`),
        button('← Back').on('click', go(-1)),
      ),
    '*': () => div(h2('404'), p('Page not found.')),
  })

// `routing` keeps `location` in state as the browser's location changes,
// whether a link was followed or the Back button was used.
const view = (state: State) => _(navBar(), pages(state)).apply(routing)

// --- Mount ---

// Read the current URL for the initial state, before the first render.
manageApplication(
  view,
  getLocation().map((location): State => ({ location })),
)
