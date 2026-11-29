import { describe, expect, it } from 'vitest'
import { component, makeDom } from '../dom'
import type { Component } from '../dom/components'
import { fireEvent, makeEffects } from '../effects'
import { makeWindow } from './testing'
import { ComponentManager } from './cmpmgr'
import { makeTestingInterpreter } from './testinginterpreter'
import { newTestData } from '../testing'
import { defaultTestConfig } from '../testing'
import type { RealElement, RealWindow } from './realdom'
import { noopStyleRegistry } from './styleregistry'

/**
 * Where a root component's fired events go.
 *
 * An event is delivered by walking up to the parent component and running its
 * `onEvent` listeners, and the root has no parent. `manageApplication` types
 * the root's Event as `never` so the question never arises there, but a
 * component mounted as a custom element is a root with a real Event type --
 * and `defineWebComponent` is what turns these into DOM `CustomEvent`s. Tested
 * here rather than through `defineWebComponent` because that needs
 * `customElements` and a real `HTMLElement`; this is the framework half.
 */

type State = { count: number }
type Picked = { _type: 'Picked'; value: number }

const { button, div } = makeDom<State, Picked>()
const fx = makeEffects<State, Picked>()

function mountRoot(
  rootComponent: Component<State, void, Picked>,
  onRootEvent?: (event: unknown) => void,
) {
  const win = makeWindow()
  const { interpreter } = makeTestingInterpreter(
    newTestData(),
    win as unknown as RealWindow,
    defaultTestConfig(),
  )
  const mgr = new ComponentManager(
    rootComponent as unknown as Component<unknown, unknown, unknown>,
    win.document.getElementById('app')! as unknown as RealElement,
    win as unknown as RealWindow,
    interpreter,
    noopStyleRegistry(),
    { onRootEvent },
  )
  return { win, mgr }
}

describe('a root component firing an event', () => {
  it('hands it to the sink the caller supplied', () => {
    const seen: unknown[] = []
    const root = component<State, Picked>(
      state => div(button(`count: ${state.count}`)),
      { count: 7 },
    )

    const { mgr } = mountRoot(root, event => seen.push(event))
    mgr.runEffect(
      fireEvent<State, Picked>({ _type: 'Picked', value: 7 }) as never,
    )

    expect(seen).toEqual([{ _type: 'Picked', value: 7 }])
  })

  it('discards it when no sink was supplied, rather than throwing', () => {
    // What `manageApplication` relies on: it passes no sink, and its root's
    // Event is `never`, so nothing should come of a root-level fire.
    const root = component<State, Picked>(state => div(`${state.count}`), {
      count: 0,
    })

    const { mgr } = mountRoot(root)
    expect(() =>
      mgr.runEffect(
        fireEvent<State, Picked>({ _type: 'Picked', value: 1 }) as never,
      ),
    ).not.toThrow()
  })

  it('passes each event separately, in the order fired', () => {
    const seen: unknown[] = []
    const root = component<State, Picked>(state => div(`${state.count}`), {
      count: 0,
    })

    const { mgr } = mountRoot(root, event => seen.push(event))
    mgr.runEffect(
      fireEvent<State, Picked>({ _type: 'Picked', value: 1 })
        .and(fireEvent<State, Picked>({ _type: 'Picked', value: 2 }))
        .and(fireEvent<State, Picked>({ _type: 'Picked', value: 3 })) as never,
    )

    expect(seen).toEqual([
      { _type: 'Picked', value: 1 },
      { _type: 'Picked', value: 2 },
      { _type: 'Picked', value: 3 },
    ])
  })

  it('still updates state in the same chain as a fired event', () => {
    // The sink is a side channel, not a replacement for the effect chain:
    // whatever is sequenced around a fireEvent has to run as usual.
    const seen: unknown[] = []
    const root = component<State, Picked>(state => div(`${state.count}`), {
      count: 0,
    })

    const { mgr } = mountRoot(root, event => seen.push(event))
    mgr.runEffect(
      fx
        .updateState(s => ({ count: s.count + 5 }))
        .and(fireEvent<State, Picked>({ _type: 'Picked', value: 5 })) as never,
    )

    const state = mgr.getRootState()
    expect(state._type).toBe('Ready')
    if (state._type === 'Ready') {
      expect((state.value as State).count).toBe(5)
    }
    expect(seen).toEqual([{ _type: 'Picked', value: 5 }])
  })
})
