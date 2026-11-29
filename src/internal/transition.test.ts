import { describe, expect, it, vi } from 'vitest'
import { toComponent } from '..'
import { component, makeDom, nodeId, type Div } from '../dom'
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
  app: (state: State) => Div<State, never>,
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
    mgr.runEffect(effect as unknown as Effect<unknown, unknown, void>)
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
    cDom._(cDom.span(`tick:${s.tick}`)).on(
      'mount',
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
    const { win, dispatch, state } = mount(s => dom.div(s.label), {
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
    const { win, dispatch } = mount(s => dom.div(s.label), {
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
    const { win, dispatch } = mount(s => dom.div(s.label), {
      label: 'A',
      showExtra: false,
    })

    dispatch(plainLabel('B'))
    expect(bodyText(win)).toBe('B')
    expect(win.document.viewTransitionCount).toBe(0)
  })

  it('does not transition the initial mount', () => {
    // No old view to snapshot -- the whole tree would animate in from nothing.
    const { win } = mount(s => dom.div(s.label), {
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
        return dom.div(s.label)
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
    const { win, dispatch } = mount(s => dom.div(s.label), {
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
      dom._(dom.span('extra')).on(
        'mount',
        fx.pure(undefined).map(() => {
          mounts++
        }),
      ),
    )
    const { win, dispatch } = mount(
      s => dom.div(s.label, ...(s.showExtra ? [extra(undefined)] : [])),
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
  it('commits another component during the window rather than deferring it', () => {
    const { win, dispatch, advanceTime } = mount(
      s => dom.div(s.label, dom.componentElem(tickingChild, nodeId('child'))),
      { label: 'A', showExtra: false },
    )
    expect(bodyText(win)).toBe('Atick:0')

    dispatch(label('B'))
    // The child's own setState lands in the same window, under its own path.
    // It cannot ride on the pending callback -- that commits one path, and a
    // parent's diff stops at a component whose params are unchanged -- so it
    // commits now. In a real browser that puts it in the old snapshot, where
    // it appears rather than animates.
    advanceTime(100)
    expect(bodyText(win)).toBe('Atick:1')
    expect(win.document.viewTransitionCount).toBe(1)

    win.document.flushViewTransitions()
    expect(bodyText(win)).toBe('Btick:1')
  })

  it('survives the pending commit removing a component that updated meanwhile', () => {
    const { win, dispatch, advanceTime } = mount(
      s =>
        dom.div(
          s.label,
          ...(s.showExtra
            ? [dom.componentElem(tickingChild, nodeId('child'))]
            : []),
        ),
      { label: 'A', showExtra: true },
    )
    expect(bodyText(win)).toBe('Atick:0')

    // The root update removes the child, and the child updates itself in the
    // same window. The root's commit then unregisters it.
    dispatch(
      fx.updateStateWithViewTransition(s => ({
        ...s,
        label: 'B',
        showExtra: false,
      })),
    )
    advanceTime(100)

    expect(() => win.document.flushViewTransitions()).not.toThrow()
    // The root's update lands and the child is gone -- both removed from the
    // vdom and taken out of the document. See removal.test.ts.
    expect(bodyText(win)).toBe('B')
  })

  it('recovers from a commit that throws inside the callback', () => {
    vi.useFakeTimers()
    try {
      const { win, dispatch } = mount(
        s => {
          if (s.label === 'boom') throw new Error('render exploded')
          return dom.div(s.label)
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

describe('afterCommit', () => {
  /** Records the rendered text at the moment the effect runs. */
  function probe() {
    const seen: string[] = []
    let win: Window | undefined
    return {
      seen,
      attach: (w: Window) => {
        win = w
      },
      effect: fx.pure(undefined).map(() => {
        seen.push(win ? bodyText(win) : '')
      }),
    }
  }

  it('runs after the commit a view transition is waiting on', () => {
    const p = probe()
    const { win, dispatch } = mount(s => dom.div(s.label), {
      label: 'A',
      showExtra: false,
    })
    p.attach(win)

    dispatch(label('B').and(fx.afterCommit(p.effect)))
    expect(p.seen).toEqual([])

    win.document.flushViewTransitions()
    expect(p.seen).toEqual(['B'])
  })

  it('is what an unwrapped effect in the same chain does not do', () => {
    // The contrast afterCommit exists for: sequenced normally, the effect runs
    // in the window where the state has moved and the DOM has not.
    const p = probe()
    const { win, dispatch } = mount(s => dom.div(s.label), {
      label: 'A',
      showExtra: false,
    })
    p.attach(win)

    dispatch(label('B').and(p.effect))
    expect(p.seen).toEqual(['A'])
  })

  it('runs immediately after an ordinary updateState, which commits inline', () => {
    const p = probe()
    const { win, dispatch } = mount(s => dom.div(s.label), {
      label: 'A',
      showExtra: false,
    })
    p.attach(win)

    dispatch(plainLabel('B').and(fx.afterCommit(p.effect)))
    expect(p.seen).toEqual(['B'])
  })

  it('runs immediately when no state changed at all', () => {
    // Nothing is pending, so there is no commit to wait for and queueing would
    // strand the effect until some unrelated commit picked it up.
    const p = probe()
    const { win, dispatch } = mount(s => dom.div(s.label), {
      label: 'A',
      showExtra: false,
    })
    p.attach(win)

    dispatch(fx.afterCommit(p.effect))
    expect(p.seen).toEqual(['A'])
  })

  it('joins the commit it is raised from inside', () => {
    // Raised from an onRender effect, which runs during a commit, so the DOM
    // for that pass is built but the commit has not returned.
    const p = probe()
    const extra = dom.view<unknown>('extra', () =>
      dom._(dom.span('extra')).on('mount', fx.afterCommit(p.effect)),
    )
    const { win, dispatch } = mount(
      s => dom.div(s.label, ...(s.showExtra ? [extra(undefined)] : [])),
      { label: 'A', showExtra: false },
    )
    p.attach(win)

    dispatch(fx.updateState(s => ({ ...s, showExtra: true })))
    expect(p.seen).toEqual(['Aextra'])
  })

  it('still runs when the transition callback is never reached', () => {
    // 'sync' mode is the testing default: the commit happens inline, so there
    // is no deferred callback for a queued effect to ride on.
    const p = probe()
    const { win, dispatch } = mount(
      s => dom.div(s.label),
      { label: 'A', showExtra: false },
      'sync',
    )
    p.attach(win)

    dispatch(label('B').and(fx.afterCommit(p.effect)))
    expect(p.seen).toEqual(['B'])
  })
})

describe('updateStateWithViewTransition: the synchronous testing default', () => {
  it("commits immediately in 'sync' mode, so app tests need not know", () => {
    const { win, dispatch } = mount(
      s => dom.div(s.label),
      { label: 'A', showExtra: false },
      'sync',
    )

    dispatch(label('B'))
    expect(bodyText(win)).toBe('B')
    expect(win.document.viewTransitionCount).toBe(1)
  })
})
