import { describe, expect, it, vi } from 'vitest'
import { toComponent } from '..'
import { component, makeDom, nodeId } from '../dom'
import type { Component } from '../dom/components'
import { makeEffects, type Effect } from '../effects'
import { defaultTestConfig, newTestData, type DomNode } from '../testing'
import { ComponentManager } from './cmpmgr'
import type { RealElement, RealWindow } from './realdom'
import { noopStyleRegistry } from './styleregistry'
import {
  makeWindow,
  serializeDom,
  type ViewTransitionMode,
  type Window,
} from './testing'
import { makeTestingInterpreter } from './testinginterpreter'

/**
 * The commit seam. `fx.updateStateWithViewTransition` hands the DOM mutation to
 * document.startViewTransition, which calls its callback asynchronously (it
 * snapshots the old view first) -- so for one frame the state has moved and the
 * DOM has not. Everything interesting lives in that window, which is why these
 * tests drive a ComponentManager directly against a fake document in 'manual'
 * mode rather than going through testApplication: the public harness runs
 * transitions synchronously (by design, so app tests don't have to care) and
 * would have no window to observe.
 */

type State = { label: string; showExtra: boolean }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

function bodyText(win: Window): string {
  const collect = (node: DomNode): string =>
    typeof node === 'string' ? node : node.childNodes.map(collect).join('')
  return collect(serializeDom(win.document).body)
}

function mount(
  app: (state: State) => ReturnType<typeof dom.div_>,
  initial: State,
  mode: ViewTransitionMode = 'manual',
) {
  const win = makeWindow()
  win.document.viewTransitionMode = mode
  const { interpreter, advanceTime } = makeTestingInterpreter(
    newTestData(),
    win as unknown as RealWindow,
    defaultTestConfig(),
  )
  const appNode = win.document.getElementById('app')! as unknown as RealElement
  const mgr = new ComponentManager(
    toComponent(app, initial) as unknown as Component<
      unknown,
      unknown,
      unknown
    >,
    appNode,
    win as unknown as RealWindow,
    interpreter,
    noopStyleRegistry(),
  )
  const dispatch = (effect: Effect<State, never, void>) =>
    mgr.dispatchEffect(effect as unknown as Effect<unknown, unknown, void>)
  const state = () => {
    const rootState = mgr.getRootState()
    return rootState._type === 'Ready' ? (rootState.value as State) : undefined
  }
  return { win, mgr, dispatch, advanceTime, state }
}

type ChildState = { tick: number }
/** Unused, but a child component's Event cannot be `never` and still fit FlowContent. */
type ChildEvent = { kind: 'noop' }

const cDom = makeDom<ChildState, ChildEvent>()
const cFx = makeEffects<ChildState, ChildEvent>()

/** Bumps its own state 100ms after mount -- a child update we can land inside the transition window. */
const tickingChild = component<ChildState, ChildEvent>(
  s =>
    cDom._(cDom.span_(`tick:${s.tick}`)).onRender(
      cFx
        .scheduleTask(
          cFx.updateState(c => ({ ...c, tick: c.tick + 1 })),
          100,
          undefined,
          undefined,
        )
        .void(),
    ),
  { tick: 0 },
)

const label = (value: string) =>
  fx.updateStateWithViewTransition(s => ({ ...s, label: value }))
const plainLabel = (value: string) =>
  fx.updateState(s => ({ ...s, label: value }))

describe('updateStateWithViewTransition: deferring the commit', () => {
  it('moves the state immediately and the DOM only when the callback runs', () => {
    const { win, dispatch, state } = mount(s => dom.div_(s.label), {
      label: 'A',
      showExtra: false,
    })

    dispatch(label('B'))

    // The whole point of the seam: state is synchronous, the DOM is not.
    expect(state()?.label).toBe('B')
    expect(bodyText(win)).toBe('A')

    win.document.flushViewTransitions()
    expect(bodyText(win)).toBe('B')
  })

  it('commits synchronously when the browser has no startViewTransition', () => {
    const { win, dispatch } = mount(s => dom.div_(s.label), {
      label: 'A',
      showExtra: false,
    })
    // Absence is the feature test -- the same shape as an older browser.
    ;(win.document as { startViewTransition?: unknown }).startViewTransition =
      undefined

    dispatch(label('B'))
    expect(bodyText(win)).toBe('B')
  })

  it('commits an ordinary updateState synchronously', () => {
    const { win, dispatch } = mount(s => dom.div_(s.label), {
      label: 'A',
      showExtra: false,
    })

    dispatch(plainLabel('B'))
    expect(bodyText(win)).toBe('B')
    expect(win.document.viewTransitionCount).toBe(0)
  })

  it('does not transition the initial mount', () => {
    // No old view to snapshot -- the whole tree would animate in from nothing.
    const { win } = mount(s => dom.div_(s.label), {
      label: 'A',
      showExtra: false,
    })

    expect(win.document.viewTransitionCount).toBe(0)
    expect(bodyText(win)).toBe('A')
  })
})

describe('updateStateWithViewTransition: coalescing the window', () => {
  it('folds updates arriving before the callback into one commit at the latest state', () => {
    let viewCalls = 0
    const { win, dispatch } = mount(
      s => {
        viewCalls++
        return dom.div_(s.label)
      },
      { label: 'A', showExtra: false },
    )
    expect(viewCalls).toBe(1)

    dispatch(label('B'))
    dispatch(label('C'))
    dispatch(plainLabel('D'))

    // One transition, not three -- a second startViewTransition would abort
    // the first, and a burst of updates should animate once.
    expect(win.document.viewTransitionCount).toBe(1)
    expect(viewCalls).toBe(1)
    expect(bodyText(win)).toBe('A')

    win.document.flushViewTransitions()
    expect(viewCalls).toBe(2)
    expect(bodyText(win)).toBe('D')
  })

  it('starts a fresh transition for an update after the callback has run', () => {
    const { win, dispatch } = mount(s => dom.div_(s.label), {
      label: 'A',
      showExtra: false,
    })

    dispatch(label('B'))
    win.document.flushViewTransitions()
    expect(win.document.viewTransitionCount).toBe(1)

    // The pending flag covers the pre-callback window only, not the animation
    // that follows: mid-animation the browser should skip the old transition
    // and start this one, which is what rapid navigation wants.
    dispatch(label('C'))
    expect(win.document.viewTransitionCount).toBe(2)
    expect(bodyText(win)).toBe('B')

    win.document.flushViewTransitions()
    expect(bodyText(win)).toBe('C')
  })

  it('fires a newly mounted subtree’s onRender inside the callback, not before', () => {
    let mounts = 0
    const extra = dom.view<unknown>('extra', () =>
      dom._(dom.span_('extra')).onRender(
        fx.pure(undefined).map(() => {
          mounts++
        }),
      ),
    )
    const { win, dispatch } = mount(
      s => dom.div_(s.label, ...(s.showExtra ? [extra(undefined)] : [])),
      { label: 'A', showExtra: false },
    )
    expect(mounts).toBe(0)

    dispatch(fx.updateStateWithViewTransition(s => ({ ...s, showExtra: true })))
    expect(mounts).toBe(0)

    // onRender is flushed at the end of the commit, so it runs after the new
    // DOM exists and before the browser snapshots it.
    win.document.flushViewTransitions()
    expect(mounts).toBe(1)
    expect(bodyText(win)).toBe('Aextra')
  })
})

describe('updateStateWithViewTransition: re-entrancy', () => {
  it('commits a child component queued during the window, alongside the root', () => {
    const { win, dispatch, advanceTime } = mount(
      s => dom.div_(s.label, dom.componentElem(tickingChild, nodeId('child'))),
      { label: 'A', showExtra: false },
    )
    expect(bodyText(win)).toBe('Atick:0')

    dispatch(label('B'))
    // The child's own setState lands in the same window, under its own path.
    advanceTime(100)
    expect(bodyText(win)).toBe('Atick:0')
    expect(win.document.viewTransitionCount).toBe(1)

    win.document.flushViewTransitions()
    // Both paths commit: the root's diff would not have re-rendered the child,
    // whose params are unchanged.
    expect(bodyText(win)).toBe('Btick:1')
  })

  it('skips a queued path whose component an earlier commit removed', () => {
    const { win, dispatch, advanceTime } = mount(
      s =>
        dom.div_(
          s.label,
          ...(s.showExtra
            ? [dom.componentElem(tickingChild, nodeId('child'))]
            : []),
        ),
      { label: 'A', showExtra: true },
    )
    expect(bodyText(win)).toBe('Atick:0')

    // The root update removes the child; the child queues itself in the same
    // window. The root commits first and unregisters it.
    dispatch(
      fx.updateStateWithViewTransition(s => ({
        ...s,
        label: 'B',
        showExtra: false,
      })),
    )
    advanceTime(100)

    expect(() => win.document.flushViewTransitions()).not.toThrow()
    // The root's update lands, and the dead child is not re-rendered -- its
    // tick stays 0 rather than becoming 1. The child's stale span is still in
    // the DOM because removing a component subtree currently leaves its real
    // nodes attached (vdom.ts's detach breaks for ComponentNode/ViewNode); a
    // pre-existing leak unrelated to the commit seam. Expect 'B' here once
    // that is fixed.
    expect(bodyText(win)).toBe('Btick:0')
  })

  it('recovers from a commit that throws inside the callback', () => {
    vi.useFakeTimers()
    try {
      const { win, dispatch } = mount(
        s => {
          if (s.label === 'boom') throw new Error('render exploded')
          return dom.div_(s.label)
        },
        { label: 'A', showExtra: false },
      )

      dispatch(label('boom'))
      // Caught and re-thrown on a timer, so it reaches window.onerror the way
      // a synchronous render error does -- not as a quiet unhandled rejection.
      expect(() => win.document.flushViewTransitions()).not.toThrow()

      // The pending flag was cleared before the flush, so the manager is usable.
      dispatch(plainLabel('ok'))
      expect(bodyText(win)).toBe('ok')
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })
})

describe('updateStateWithViewTransition: the synchronous testing default', () => {
  it("commits immediately in 'sync' mode, so app tests need not know", () => {
    const { win, dispatch } = mount(
      s => dom.div_(s.label),
      { label: 'A', showExtra: false },
      'sync',
    )

    dispatch(label('B'))
    expect(bodyText(win)).toBe('B')
    expect(win.document.viewTransitionCount).toBe(1)
  })
})
