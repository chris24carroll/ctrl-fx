import { describe, expect, it } from 'vitest'
import { toComponent } from '..'
import { makeDom } from '../dom'
import type { Component } from '../dom/components'
import { makeEffects } from '../effects'
import { defaultTestConfig, newTestData } from '../testing'
import { ComponentManager } from './cmpmgr'
import type { RealElement, RealWindow } from './realdom'
import { noopStyleRegistry } from './styleregistry'
import { makeWindow, type Window } from './testing'
import { makeTestingInterpreter } from './testinginterpreter'

/**
 * `onPopState` reports whether the browser already ran its own visual
 * transition for the traversal. Safari drags a page snapshot during a trackpad
 * back/forward swipe, so an app that starts a view transition on top of that
 * animates the same navigation twice. The flag is how an app declines to.
 */

type State = { seen: (boolean | undefined)[] }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

function mount() {
  const win = makeWindow()
  const { interpreter } = makeTestingInterpreter(
    newTestData(),
    win as unknown as RealWindow,
    defaultTestConfig(),
  )
  const app = (state: State) =>
    dom._(dom.div_(`seen:${state.seen.length}`)).onPopState((_location, info) =>
      fx.updateState(s => ({
        ...s,
        seen: [...s.seen, info.hasUAVisualTransition],
      })),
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

describe('onPopState hasUAVisualTransition', () => {
  it('reports true when the browser already animated the traversal', () => {
    const { win, state } = mount()
    firePopState(win, { hasUAVisualTransition: true })
    expect(state()?.seen).toEqual([true])
  })

  it('reports false when the browser did not', () => {
    const { win, state } = mount()
    firePopState(win, { hasUAVisualTransition: false })
    expect(state()?.seen).toEqual([false])
  })

  it('reports false in a browser that does not have the property at all', () => {
    // The safe direction: an app that keys off this animates, exactly as it
    // would have before the flag existed.
    const { win, state } = mount()
    firePopState(win, {})
    expect(state()?.seen).toEqual([false])
  })
})
