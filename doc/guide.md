# `ctrl-fx`

## Table of contents

1. [Introduction](#introduction)
2. [Basics](#basics)
3. [Getting started](#getting-started)
4. [Core concepts](#core-concepts)

---

## Introduction

Ctrl-fx is a no-dependency, purely functional TypeScript framework for writing
web applications and web components. Like many front end frameworks, it is
inspired by [Elm](https://elm-lang.org).

All side effects are managed by the framework. Users of the framework specify
data structures that represent these side effects. These data structures are
associated with a DOM element's event types. At runtime, when an event occurs,
an interpreter looks up these data structures and performs the actual side
effect routines. A different interpreter is used during testing, where the state
of the world can be specified and inspected by the application writer.

---

## Basics

An application built with Ctrl-fx is a function that takes state and returns a
virtual DOM.

More specifically, this returns a `NodeGroup`. A `NodeGroup` is a sequence of
virtual DOM `Node`s and a sequence of `ContainerListener`s. (A
`ContainerListener`is an `EventListener` that isn't associated with an
individual`Node` and will be discussed later.)

A `Node` is a discriminated union of four types. One type is simply `string`,
which corresponds to a browser's Text node type.

Another type is `Element`. This type has a `tag` property that corresponds with
an HTML tag. `Element`s have `EventListener`s that can specify effects that
should be run when specific DOM events occur on the real DOM element represented
by a particular `Element`.

The other two `Node` types are `View` and `Component`. Both of these have a
function that return a `NodeGroup`. The significant difference between them is
that while both of these "view" functions take parameters, a `Component`'s view
function also takes a "state" argument. The initial instance of this state
parameter is specified by the `Component`, but state transitions are managed by
the Ctrl-fx runtime.

A `Component` can also fire events for which its parent `Node` can listen.

A Ctrl-fx application itself is just a `Component`. It wil typically not fire
events up the virtual DOM tree (since it doesn't have a parent `Node`), but
Ctrl-fx treats it like any other `Component`.

So an application is essentially a function that, when provided its current
state, returns a description of the DOM. The runtime will call this function
whenever the application's state changes and update the browser's DOM to match
the application's description of it.

How does the application's state change? The Effects specified by EventListeners
attached to the virtual DOM can describe a state transition with the
`updateState` effect, which takes a function from the current state to a new
state. `updateStateWithViewTransition` takes the same kind of function, but
hands the DOM commit to `document.startViewTransition` instead of running it
synchronously, so the browser animates between the old and new DOM rather than
swapping it in place.

---

## Getting started

### Prerequisites

- Node.js 18 or later
- npm 9 or later

### Create a new project

Ctrl-fx works with any bundler that supports TypeScript. These instructions use
[Vite](https://vite.dev), which requires no configuration to get started.

```sh
npm create vite@latest my-app -- --template vanilla-ts
cd my-app
npm install
```

### Install ctrl-fx

```sh
npm install ctrl-fx
```

### Configure TypeScript

Open `tsconfig.json` and make sure it includes at a minimum:

```json
{
  "compilerOptions": {
    "target": "ES2021",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2021", "DOM", "DOM.Iterable"],
    "strict": true
  }
}
```

`"moduleResolution": "bundler"` is required — it tells TypeScript how to resolve
ctrl-fx's package exports.

`"moduleResolution": "bundler"` is required — it tells TypeScript how to resolve
ctrl-fx's package exports.

ctrl-fx exposes its surface across a few entry points:

- ctrl-fx (the core entry points)
- ctrl-fx/dom (element and node types)
- ctrl-fx/effects (effect builder)
- ctrl-fx/testing (the test harness)
- ctrl-fx/db (IndexedDB effects)
- ctrl-fx/extras (routing, SVG, swipe, validation, pattern matching)
- ctrl-fx/webcomponent (for defining web components)

### Set up the HTML

Open `index.html`. Vite's template already includes `<div id="app"></div>`,
which is where ctrl-fx mounts your application by default. The file should look
similar to this:

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>My App</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

### Write your first application

Replace the content of `src/main.ts` with this (this is the an example from the
project README file and the basic example under the doc/examples directory):

```ts
import { manageApplication } from 'ctrl-fx'
import { makeDom } from 'ctrl-fx/dom'
import { makeEffects } from 'ctrl-fx/effects'

// This is a very simple example of a stateful application. The application
// state is of type `number`.

// We import the dom elements functions with `makeDom()`, passing it the
// application state type, and `never` for the Event type, since this is a top
// level application and won't be firing any events upward in the component
// tree.
const { button, div, p } = makeDom<number, never>()

// Same thing for the effects we'll use, we pass the application state type and
// event type to `makeEffects()` to import versions of the Effects that are
// typed correctly for this application.
const { updateState } = makeEffects<number, never>()

// The application itself is a function that takes the current count returns a
// view that displays it, and allows more clicks by attaching the `updateState`
// effect to the button.
const application = (count: number) =>
  div(
    p(`Click count: ${count}`),
    button('Click Me').on(
      'click',
      updateState(count => count + 1),
    ),
  )

// This creates a ComponentManager, which manages application state and
// re-renders the view whenever state changes. We pass it our application and
// the initial state of 0
manageApplication(application, 0)
```

### Start the development server

```sh
npm run dev
```

Open the URL shown in your terminal. You should see a counter and a button with
which to increment it.

### Build for production

```sh
npm run build
```

Vite compiles and bundles your application into the `dist/` directory, ready to
deploy.

---

## Core concepts

### Effects

As stated above, an Effect is a data structure that describes a real world side
effect. Lets look at an example. The function `alert(messsage: any)` returns a
data structure that describes the effect of showing an information dialog to a
user. This corresponds with the JavaScript `alert` function implemented by
browsers. When we call `alert("Hello, world")` an object with a `_type` property
and an `operation` property (along with some function properties that are
omitted for now but will be discussed shortly) is returned:

```typescript
{
  _type: 'Suspend',
  operation: {
    _type: 'Alert',
    input: 'Hello, world'
  },
  ...
}
```

the `operation` property contains a `_type` that is a union type of all the
kinds of side effects, and an `input` property for the arguments needed to run
the effect.

The top level `_type` property is either `Suspend`, `Return`, or `FlatMap`. This
field discriminates among the three corresponding `Effect` union types.

`Suspend` effects have a corresponding operation, like the `alert()` effect
above.

A `Return` effect has no corresponding operation, but instead wraps a value of
some arbitrary type. One can be constructed with the `pure` function.

The final variant of `Effect`, `FlatMap`, combines another effect with a
function that takes the result of that effect and returns yet another effect.
When this effect is interpreted, the wrapped effect is interpreted, then passed
to the "next" function. The resulting effect is then interpreted.

`Effect` is an domain-specific implementation of the "free monad".

All `Effect` variants have the following methods:

- `flatMap`
- `map`
- `and`
- `as`
- `void`
- `apply`

`flatMap` takes a function that itself takes the result of this current effect
and returns a new effect. It is how the `FlatMap` variant gets constructed. It
allows effects to be chained together:

```typescript
getTime().flatMap(time => alert(`The time is ${time}`))
```

The important thing to remember that the result of the previous code is a data
structure that describes the idea of getting the current time and then
displaying it. No side effects actually occur when the that line of code is run.

`map` takes a function that, like `flatMap`, takes the result of the current
effect and returns a new value (not an effect):

```typescript
getTime().map(time => `The time is ${time}`)
```

In this case, the result type of the Effect is `string`, since we mapped the
getTime's `Date` type to string.

`and` is like `flatMap`, but the result of the first effect is thrown away:

`void` is like calling map but having the passed function return undefined. For
example, lets make an HTTP request where we don't care about the response at
all.

```typescript
makeHttpRequest(request).void()
```

Here `void` transforms an effect whose result type is `Result<HttpResponse,
RequestError | HttpError>` to an effect whose result type is `void`.

`apply` is in a different category. It follows a convention that Ctrl-fx uses.
An `apply` method on any object accepts a function that takes the object type as
a parameter. It will simply call the function with itself, returning the result.
This is just a convenience to support a form of left-to-right function chaining.

---

### Animating a state change

A state update normally commits to the DOM synchronously.
`updateStateWithViewTransition` does the same update, but hands the commit to
the browser's
[View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API),
so the browser animates between the old and new DOM:

```typescript
const { updateStateWithViewTransition } = makeEffects<State, never>()

const goTo = (route: Route) =>
  updateStateWithViewTransition(state => ({ ...state, route }))
```

ctrl-fx has no animation API, relying on CSS instead.

```css
.page {
  view-transition-name: page;
}
::view-transition-old(page) {
  animation: slide-out 200ms ease-in;
}
::view-transition-new(page) {
  animation: slide-in 200ms ease-out;
}
```

In a browser without the API, `updateStateWithViewTransition` behaves exactly
like `updateState`, so no feature test is needed at the call site.

One thing to know. The _state_ still updates synchronously -- `getState` and the
rest of the effect chain see the new value immediately -- but the DOM does not,
because the browser snapshots the old view before handing back control. So an
effect sequenced after a `updateStateWithViewTransition` that reads or touches
the DOM (`focusElement`, `scrollElement`, measuring an element) sees the
pre-update DOM. `mount` is unaffected: it fires once the new DOM exists.

Updates arriving during that gap are folded into the same transition and
committed from the latest state, so a burst of updates animates once rather
than fighting each other.

That coalescing covers further updates to the same component. An update to a
different component arriving during that gap commits immediately instead--it
can't join the pending transition, since the callback only re-renders the one
path, so it appears rather than animates.

`afterCommit(effect)` is built for exactly the gap the paragraph above
describes: It runs effect once the DOM reflects the current state--immediately
if it already does, otherwise once the pending redraw or transition finishes.
Sequence `scrollElement`, `focusElement`, or an element measurement through it
after `updateStateWithViewTransition`, instead of running them directly.

---

### Events

Virtual DOM elements map events to effects. The `Element` events correspond to
normal HTML element events. And the container events correspond to events that
would be normal attached to the window or document instance.

An element attaches a handler with .on(name, handler) for an event the framework
knows about (click, input, keydown, and the rest of the table in dom/events.ts),
and the handler's payload is typed against the particular event type.
`onCustom(name, decode, handler)` is for an event the framework does not know
about, such as one a web component dispatches. `decode` turns the raw event into
whatever payload the handler expects. A NodeGroup takes the same .on(name,
handler) for a container event--one attached to the window or document rather
than a single element.

The `Event` type parameter is the type of the information that a component can
send to its parent DOM node. It is present on DOM nodes (because they define
effects) and on `Effect`s, since `FireEvent` is the effect that causes this to
happen.

---

### Testing

One of the main goals of Ctrl-fx is to facilitate comprehensive testing. Because
side effects are modeled with data structures, application logic can easily be
tested with a purely functional effect interpreter that is distinct from the
runtime effect interpreter.

Here's a quick example.

```typescript
import { describe, expect, it } from 'vitest'
import { attr, makeDom } from 'ctrl-fx/dom'
import { makeEffects } from 'ctrl-fx/effects'
import { click, one, testApplication, textInput } from 'ctrl-fx/testing'

type State = string

// `_` is a fragment helper — it groups children without adding a DOM wrapper
// element.
const { _, button, input, p } = makeDom<State, never>()

const { alert, getState, updateState } = makeEffects<State, never>()

// The application takes the user's name as state and says hello when the
// button is clicked. The text field updates state on each keystroke.
const application = (state: State) =>
  _(
    p('Name'),
    input(attr('type', 'text'))
      .prop('value', state)
      .on('input', textState => updateState(_prev => textState.value)),
    button('Say Hello').on(
      'click',
      getState().flatMap(state => alert(`Hello, ${state}`)),
    ),
  )

describe('shows alert', () => {
  it('says hello to user', () => {
    // `testApplication` runs the app with a simulated environment.
    // `one('selector')` queries the virtual DOM and asserts exactly one match.
    const app = testApplication(application, '')
      .run(textInput(one('input'), 'world'))
      .run(click(one('button')))

    // `app.data` exposes the simulated environment — window, storage, etc.
    expect(app.data.window.alerts.length).toBe(1)
    expect(app.data.window.alerts[0]).toBe('Hello, world')
  })
})
```

---

### Building elements

Every element has one builder, named for its tag. Which form you are using is
read from the first argument.

```typescript
const { div, p, ul, li, input } = makeDom<State, never>()

div() // an empty element
div(p('one'), 'two') // children, no attributes
div(
  ['class', 'row'],
  ['id', 'main'],
)(
  // attributes, then children
  p('one'),
)
div(['class', 'row'])() // attributes, no children
input(['type', 'text']) // a void element takes only attributes
```

An attribute is a `[name, value]` pair, or a `nodeId(...)` that gives the
element a stable identity across renders. Anything else is a child. Once there
are attributes the call takes two steps, attributes and then children, because
both lists can be any length. A call that mixes them, `div(['class', 'row'],
'text')`, is a type error.

A spread of attributes is accepted only when TypeScript knows there is at least
one. `div(...attrs)('x')` with a list that might be empty is rejected, because
with no attributes the call would read as an empty element rather than a
builder waiting for children.

What an element accepts as children is part of its type: `ul` takes list items
and views, `option` takes text. A child it does not accept is reported with the
reason TypeScript finds for each form, for example:

```
ul(div())
  No overload matches this call.
    Overload 1 of 3, '(...children: readonly ListContent<State, never>[]): Ul<State, never>', gave the following error.
      Argument of type 'Div<State, never>' is not assignable to parameter of type 'ListContent<State, never>'.
        Type '"div"' is not assignable to type '"li"'.
    Overload 2 of 3, ...
```

The first entry is the one about the children. After attributes the message is
the direct one, as the call has only one form left.

### Defining your own elements

`makeDom` returns builders for HTML. Anything else -- a custom element, a tag
from another namespace -- you build yourself:

```typescript
const { element, voidElement } = makeDom<State, never>()

const card = element('my-card')
const spacer = voidElement('my-spacer')
const blur = element('feGaussianBlur', {
  namespace: 'http://www.w3.org/2000/svg',
})

card(['variant', 'wide'])(spacer(), 'hello')
```

Two things are worth noting.

**Void-ness is structural.** `voidElement` is not a convenience -- it is how the
renderer learns the element has no children.

**`namespace` decides how the element is created.** With one, the renderer uses
`createElementNS`, which both places the element in that namespace and preserves
the case of names like `linearGradient`; without, `createElement`. The namespace
is per element rather than inherited, which is what makes `foreignObject` work:
its HTML children carry none of their own, and that is exactly the one they
want. It is also part of an element's identity. Change it between renders and
the node is rebuilt rather than patched.

Custom elements are ordinary elements — `element('my-card')` returns a plain
`Element<State, Event, string>`, same as any built-in. That's why one can't go
directly where a narrow content model is expected: `ul`'s content model only
admits `Li`, a handful of other named types, and anything standing in for one; a
string-tag element satisfies none of those.

```typescript
ul(li('a real li'), card()()) // error -- card()() isn't a Li
span(card()()) // error, same reason
ul(div('nope')) // still an error
```

A `view` is what "standing in for one" means — wrap the custom element in
one to place it inside `ul`, `span`, or anywhere else with a narrow content
model:

```typescript
const cardView = view('card', () => card()())

ul(li('a real li'), cardView()) // fine
span(cardView()) // fine
```

SVG ships this way itself. `ctrl-fx/extras` is a separate entry point rather
than part of `ctrl-fx/dom`, and svg is one module among several there
(`routing`, `swipe`, `match`, `validation`); it is built on nothing but the
factories above:

```typescript
import { makeSvgDom } from 'ctrl-fx/extras'

const { svg, circle } = makeSvgDom<State, never>()

button('Save', svg(['width', '16'])(circle(['r', '8'])))
```

---

### Web Components

Ctrl-fx attempts to integrate nicely with web components. It can consume third
party web components, and it tries to make it easy to write web components to be
used outside of the Ctrl-fx framework.

#### Consuming web components

Any custom HTML element can be used via the `element` builder, which accepts an
arbitrary tag name. Set properties with `.prop` and listen for custom events
with `.onCustom`, which takes a decoder as well as a handler. A known event's
decoder lives in the framework's decoder table, but a web component's has to
come from whoever knows what it emits.

```typescript
import { makeDom } from 'ctrl-fx/dom'
import { makeEffects } from 'ctrl-fx/effects'

type State = { rating: number }

const { div, p, element } = makeDom<State, never>()
const { updateState } = makeEffects<State, never>()

const app = (state: State) =>
  div(
    element('rating-stars')()()
      .prop('value', state.rating)
      .onCustom(
        'rating-change',
        event => event.detail as { value: number },
        ({ value }) => updateState(() => ({ rating: value })),
      ),
    p(`Rating: ${state.rating}`),
  )
```

Ctrl-fx treats the custom element as a black box: it sets properties on the DOM
node directly and listens for custom events dispatched by the element.

#### Exporting a ctrl-fx component as a web component

`defineWebComponent` from `ctrl-fx/webcomponent` wraps any ctrl-fx `Component`
as a custom element, making it consumable from plain HTML or any other
framework:

```typescript
import { defineWebComponent } from 'ctrl-fx/webcomponent'
import { counter } from './counter'

defineWebComponent('ctrl-counter', counter, {
  events: () => 'count-changed',
})
```

The `events` option maps the component's `Event` type to the custom event name
that the web component will dispatch on the DOM. Once registered, the element
can be used anywhere custom elements are supported:

```html
<ctrl-counter></ctrl-counter>
```

---
