import { describe, expect, it } from 'vitest'
import { component, makeDom, nodeId } from '../dom'
import { fixedView, view } from '../dom/views'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

type State = { mountCount: number; clicks: number; showChild: boolean }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()
const { _, div, section, button } = dom

describe('onRender', () => {
  it('runs once at initial mount', () => {
    const app = (state: State) =>
      _(div(`clicks: ${state.clicks}`)).on(
        'mount',
        fx.updateState(s => ({ ...s, mountCount: s.mountCount + 1 })),
      )

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    expect(tc.state.mountCount).toBe(1)
  })

  it('does not re-run on a subsequent re-render of the same component', () => {
    // Note: testApplication's .run() mounts a fresh ComponentManager from the
    // current state each call, but ComponentManager is told which component
    // paths were already mounted by a prior .run(), so onRender doesn't fire
    // again for them -- the point of this test is that neither the fresh
    // remount nor the two clicks' re-renders add extra mounts.
    const app = (state: State) =>
      _(
        div(`clicks: ${state.clicks}`),
        button('bump').on(
          'click',
          fx.updateState(s => ({ ...s, clicks: s.clicks + 1 })),
        ),
      ).on(
        'mount',
        fx.updateState(s => ({ ...s, mountCount: s.mountCount + 1 })),
      )

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    expect(tc.state.mountCount).toBe(1)

    const after = tc.run(click(one('button')), click(one('button')))
    expect(after.state.clicks).toBe(2)
    expect(after.state.mountCount).toBe(1)
  })

  it('runs when a memoized view() subtree mounts, exactly once even if params are recomputed', () => {
    const childView = view<State, unknown, never>('child', () =>
      _(div('child')).on(
        'mount',
        fx.updateState(s => ({ ...s, mountCount: s.mountCount + 1 })),
      ),
    )

    const app = (state: State) =>
      _(
        div(`clicks: ${state.clicks}`),
        childView(undefined),
        button('bump').on(
          'click',
          fx.updateState(s => ({ ...s, clicks: s.clicks + 1 })),
        ),
      )

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    expect(tc.state.mountCount).toBe(1)

    const after = tc.run(click(one('button')), click(one('button')))
    expect(after.state.clicks).toBe(2)
    expect(after.state.mountCount).toBe(1)
  })

  it('runs when a view() subtree newly appears after being conditionally absent', () => {
    const childView = view<State, unknown, never>('child', () =>
      _(div('child')).on(
        'mount',
        fx.updateState(s => ({ ...s, mountCount: s.mountCount + 1 })),
      ),
    )

    const app = (state: State) =>
      _(
        button('toggle').on(
          'click',
          fx.updateState(s => ({ ...s, showChild: !s.showChild })),
        ),
        ...(state.showChild ? [childView(undefined)] : []),
      )

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    expect(tc.state.mountCount).toBe(0)

    const after = tc.run(click(one('button')))
    expect(after.state.showChild).toBe(true)
    expect(after.state.mountCount).toBe(1)
  })

  it('runs for a fixedView() subtree on mount', () => {
    const fixed = fixedView<State, never>('fixed')(
      _(div('fixed')).on(
        'mount',
        fx.updateState(s => ({ ...s, mountCount: s.mountCount + 1 })),
      ),
    )

    const app = (state: State) => _(div(`clicks: ${state.clicks}`), fixed)

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    expect(tc.state.mountCount).toBe(1)
  })
})

describe('element reuse across renders', () => {
  it('attaches listeners when a reused element goes from no listeners to some', () => {
    // compareNodes reuses a same-tag element in place, so listeners have to
    // be refreshed even when the old node had none -- otherwise an element
    // gaining its first listener on a re-render (here the second div, once
    // showChild flips) stays listener-less forever.
    const app = (state: State) =>
      _(
        button('toggle').on(
          'click',
          fx.updateState(s => ({ ...s, showChild: true })),
        ),
        state.showChild
          ? div(['class', 'armed'])('target').on(
              'click',
              fx.updateState(s => ({ ...s, clicks: s.clicks + 1 })),
            )
          : div('target'),
      )

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    const after = tc.run(click(one('button')), click(one('div.armed')))
    expect(after.state.showChild).toBe(true)
    expect(after.state.clicks).toBe(1)
  })
})

describe('view() identity tracking', () => {
  it('does not re-fire onRender when a wrapping element changes shape', () => {
    // Exercises the registry lookup rather than the sibling walk: changing
    // the wrapping element's tag forces convertNodeToInternalNode to recurse
    // into the view directly, so the view has to be found by id or it is
    // removed and recreated, losing its state.
    const childView = view<State, unknown, never>('child', () =>
      _(div('child')).on(
        'mount',
        fx.updateState(s => ({ ...s, mountCount: s.mountCount + 1 })),
      ),
    )

    const app = (state: State) =>
      _(
        state.showChild
          ? section(childView(undefined))
          : div(childView(undefined)),
        button('toggle').on(
          'click',
          fx.updateState(s => ({ ...s, showChild: !s.showChild })),
        ),
      )

    const tc = testApplication(app, {
      mountCount: 0,
      clicks: 0,
      showChild: false,
    })
    expect(tc.state.mountCount).toBe(1)

    const after = tc.run(click(one('button')))
    expect(after.state.showChild).toBe(true)
    expect(after.state.mountCount).toBe(1)
  })

  it('does not re-fire onRender for a view that just changed position', () => {
    type AppState2 = { order: string[]; mountCounts: Record<string, number> }
    const dom2 = makeDom<AppState2, never>()
    const fx2 = makeEffects<AppState2, never>()
    const { div: div2, button: button2 } = dom2

    const childView = (id: string) =>
      view<AppState2, unknown, never>(id, () =>
        dom2._(div2(`child:${id}`)).on(
          'mount',
          fx2.updateState(s => ({
            ...s,
            mountCounts: {
              ...s.mountCounts,
              [id]: (s.mountCounts[id] ?? 0) + 1,
            },
          })),
        ),
      )

    const app = (state: AppState2) =>
      div2(
        button2('reorder').on(
          'click',
          fx2.updateState(s => ({ ...s, order: [...s.order].reverse() })),
        ),
        ...state.order.map(id => childView(id)(undefined)),
      )

    const tc = testApplication<AppState2>(app, {
      order: ['a', 'b'],
      mountCounts: {},
    })
    expect(tc.state.mountCounts).toEqual({ a: 1, b: 1 })

    const after = tc.run(click(one('button')))
    expect(after.state.order).toEqual(['b', 'a'])
    expect(after.state.mountCounts).toEqual({ a: 1, b: 1 })
  })
})

describe('reordering a component with stable identity', () => {
  type ChildState = { id: string }
  type ChildEvent = { id: string }

  const cDom = makeDom<ChildState, ChildEvent>()
  const cFx = makeEffects<ChildState, ChildEvent>()

  const child = component<ChildState, { id: string }, ChildEvent>(
    state =>
      cDom
        ._(cDom.div(`child:${state.id}`))
        .on('mount', cFx.fireEvent({ id: state.id })),
    params => ({ id: params.id }),
    { id: '' },
  )

  type AppState = { order: string[]; mountCounts: Record<string, number> }

  const { div, button, componentElem } = makeDom<AppState, never>()
  const { updateState } = makeEffects<AppState, never>()

  const app = (state: AppState) =>
    div(
      button('reorder').on(
        'click',
        updateState(s => ({ ...s, order: [...s.order].reverse() })),
      ),
      ...state.order.map(id =>
        componentElem(child, nodeId(id), { id }, e =>
          updateState(s => ({
            ...s,
            mountCounts: {
              ...s.mountCounts,
              [e.id]: (s.mountCounts[e.id] ?? 0) + 1,
            },
          })),
        ),
      ),
    )

  it('does not re-fire onRender for siblings that just changed position', () => {
    const tc = testApplication<AppState>(app, {
      order: ['a', 'b'],
      mountCounts: {},
    })
    expect(tc.state.mountCounts).toEqual({ a: 1, b: 1 })

    // A reorder must leave the fake DOM's sibling links intact. A node moved
    // earlier that leaves a stale pointer behind forms a two-node cycle, and
    // the next tree walk hangs rather than failing an assertion. See
    // Node.insertBefore/insertAfter in fakedom.ts.
    const after = tc.run(click(one('button')))
    expect(after.state.order).toEqual(['b', 'a'])
    expect(after.state.mountCounts).toEqual({ a: 1, b: 1 })
  })
})
