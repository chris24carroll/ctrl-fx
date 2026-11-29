import { describe, expect, it } from 'vitest'
import { toComponent } from '..'
import { makeDom } from '../dom'
import type { Component } from '../dom/components'
import type { PopStateInfo } from '../dom/events'
import { makeEffects } from '../effects'
import { scrollStateKey } from '../effects/scroll'
import { defaultTestConfig, newTestData } from '../testing'
import { ComponentManager } from './cmpmgr'
import type { RealElement, RealWindow } from './realdom'
import { noopStyleRegistry } from './styleregistry'
import { makeWindow, type Window } from './testing'
import { makeTestingInterpreter } from './testinginterpreter'

/**
 * What `onPopState` reports about a traversal beyond where it went.
 *
 * `hasUAVisualTransition` says whether the browser already ran its own visual
 * transition. Safari drags a page snapshot during a trackpad back/forward
 * swipe, so an app that starts a view transition on top of that animates the
 * same navigation twice; the flag is how an app declines to.
 *
 * `savedScroll` is the offset the framework recorded on the entry when it was
 * last left, for an app restoring scroll itself.
 */

type State = { seen: unknown[] }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

function mount(pick: (info: PopStateInfo) => unknown) {
  const win = makeWindow()
  const { interpreter } = makeTestingInterpreter(
    newTestData(),
    win as unknown as RealWindow,
    defaultTestConfig(),
  )
  const app = (state: State) =>
    dom
      ._(dom.div(`seen:${state.seen.length}`))
      .on('popstate', info =>
        fx.updateState(s => ({ ...s, seen: [...s.seen, pick(info)] })),
      )
  const mgr = new ComponentManager(
    toComponent(app, { seen: [] }) as unknown as Component<
      unknown,
      unknown,
      unknown
    >,
    win.document.getElementById('app')! as unknown as RealElement,
    win as unknown as RealWindow,
    interpreter,
    noopStyleRegistry(),
  )
  const state = () => {
    const s = mgr.getRootState()
    return s._type === 'Ready' ? (s.value as State) : undefined
  }
  return { win, state }
}

/** Stands in for a real PopStateEvent reaching the window listener. */
function firePopState(win: Window, extra: Record<string, unknown>) {
  const event = {
    type: 'popstate',
    target: null,
    eventPhase: 2,
    preventDefault() {},
    stopImmediatePropagation() {},
    ...extra,
  }
  win.eventListeners
    .filter(l => l.type === 'popstate')
    .slice()
    .forEach(l => (l.listener as (e: unknown) => void)(event))
}

const uaVisualTransition = (info: PopStateInfo) => info.hasUAVisualTransition
const savedScroll = (info: PopStateInfo) => info.savedScroll

describe('onPopState hasUAVisualTransition', () => {
  it('reports true when the browser already animated the traversal', () => {
    const { win, state } = mount(uaVisualTransition)
    firePopState(win, { hasUAVisualTransition: true })
    expect(state()?.seen).toEqual([true])
  })

  it('reports false when the browser did not', () => {
    const { win, state } = mount(uaVisualTransition)
    firePopState(win, { hasUAVisualTransition: false })
    expect(state()?.seen).toEqual([false])
  })

  it('reports false in a browser that does not have the property at all', () => {
    // The safe direction: an app that keys off this animates, exactly as it
    // would have before the flag existed.
    const { win, state } = mount(uaVisualTransition)
    firePopState(win, {})
    expect(state()?.seen).toEqual([false])
  })
})

describe('onPopState savedScroll', () => {
  it('reports the offset recorded on the entry', () => {
    const { win, state } = mount(savedScroll)
    firePopState(win, {
      state: { [scrollStateKey]: { top: 640, left: 0 } },
    })
    expect(state()?.seen).toEqual([{ top: 640, left: 0 }])
  })

  it('reports undefined for an entry carrying no history state', () => {
    // The entry the app loaded on, or one pushed before it opted in.
    const { win, state } = mount(savedScroll)
    firePopState(win, { state: null })
    expect(state()?.seen).toEqual([undefined])
  })

  it('reports undefined for a state object written by something else', () => {
    const { win, state } = mount(savedScroll)
    firePopState(win, { state: { page: 3 } })
    expect(state()?.seen).toEqual([undefined])
  })

  it('reports undefined in a browser that does not expose state at all', () => {
    const { win, state } = mount(savedScroll)
    firePopState(win, {})
    expect(state()?.seen).toEqual([undefined])
  })
})
