import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  makeEffects,
  type Effect,
  type ElementSize,
  type TaskId,
} from '../effects'
import { domInterpreter } from './dominterpreter'
import { TaskRegistry } from './taskreg'

/**
 * `MeasureElement` and `ObserveElementSize` against the real interpreter.
 *
 * The testing interpreter keeps sizes in a table, so nothing it proves says
 * how production reads an element or what it does with a `ResizeObserver`.
 * Node has neither a document nor an observer, so both are stubbed: a fake
 * element whose sizes a test sets, and an observer it can trigger.
 */

type State = { sizes: ElementSize[] }

const fx = makeEffects<State, never>()

const record = (size: ElementSize) =>
  fx.updateState(s => ({ ...s, sizes: [...s.sizes, size] }))

class FakeElement {
  width = 100
  height = 20
  scrollWidth = 100
  scrollHeight = 20
  getBoundingClientRect() {
    return { width: this.width, height: this.height }
  }
}

class FakeObserver {
  static all: FakeObserver[] = []
  observed: FakeElement[] = []
  disconnected = false
  private readonly callback: () => void
  constructor(callback: () => void) {
    this.callback = callback
    FakeObserver.all.push(this)
  }
  observe(el: FakeElement) {
    this.observed.push(el)
  }
  disconnect() {
    this.disconnected = true
  }
  fire() {
    if (!this.disconnected) this.callback()
  }
}

let box: FakeElement

beforeEach(() => {
  box = new FakeElement()
  FakeObserver.all = []
  vi.stubGlobal('document', {
    querySelector: (selector: string) => (selector === '#box' ? box : null),
  })
  vi.stubGlobal('ResizeObserver', FakeObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function driver() {
  let state: State = { sizes: [] }
  const registry = new TaskRegistry()
  return {
    run: <A>(effect: Effect<State, never, A>): A | undefined => {
      let out: A | undefined
      domInterpreter<State, never, A>(
        effect,
        {
          onComplete: a => {
            out = a
          },
          onFireEvent: () => {},
          getState: () => state,
          setState: next => {
            state = next
          },
          afterCommit: () => {},
        },
        registry,
      )
      return out
    },
    sizes: () => state.sizes,
  }
}

describe('measuring an element', () => {
  it('reads the box and the content size', () => {
    box.width = 120
    box.height = 30
    box.scrollWidth = 200
    box.scrollHeight = 45
    expect(driver().run(fx.measureElement('#box'))).toEqual({
      width: 120,
      height: 30,
      scrollWidth: 200,
      scrollHeight: 45,
    })
  })

  it('reads undefined when nothing matches', () => {
    expect(driver().run(fx.measureElement('#nope'))).toBeUndefined()
  })
})

describe('observing an element', () => {
  it('observes the element it found', () => {
    driver().run(fx.observeElementSize('#box', record))
    expect(FakeObserver.all).toHaveLength(1)
    expect(FakeObserver.all[0].observed).toEqual([box])
  })

  it('reports a change in size', () => {
    const d = driver()
    d.run(fx.observeElementSize('#box', record))
    box.width = 60
    box.scrollWidth = 90
    FakeObserver.all[0].fire()
    expect(d.sizes()).toEqual([
      { width: 60, height: 20, scrollWidth: 90, scrollHeight: 20 },
    ])
  })

  it('drops a notification that leaves the size as it was, as the first one does', () => {
    const d = driver()
    d.run(fx.observeElementSize('#box', record))
    FakeObserver.all[0].fire()
    expect(d.sizes()).toEqual([])
  })

  it('reports a change in content size alone', () => {
    const d = driver()
    d.run(fx.observeElementSize('#box', record))
    box.scrollWidth = 300
    FakeObserver.all[0].fire()
    expect(d.sizes().map(s => s.scrollWidth)).toEqual([300])
  })

  it('fails, observing nothing, when no element matches', () => {
    const result = driver().run(fx.observeElementSize('#nope', record))
    expect(result?._tag).toBe('failure')
    expect(FakeObserver.all).toHaveLength(0)
  })

  it('hands back a task id', () => {
    const result = driver().run(fx.observeElementSize('#box', record))
    expect(result?._tag).toBe('success')
  })

  it('disconnects once the task is cancelled', () => {
    const d = driver()
    const result = d.run(fx.observeElementSize('#box', record))
    if (result?._tag !== 'success') throw new Error('expected success')
    d.run(fx.cancelTask(result.value as TaskId))
    expect(FakeObserver.all[0].disconnected).toBe(true)
  })

  it('disconnects the old observer when replaced under the same task id', () => {
    const d = driver()
    const first = d.run(fx.observeElementSize('#box', record))
    if (first?._tag !== 'success') throw new Error('expected success')
    d.run(fx.observeElementSize('#box', record, first.value))
    d.run(fx.observeElementSize('#box', record, first.value))
    expect(FakeObserver.all.map(o => o.disconnected)).toEqual([
      true,
      true,
      false,
    ])
  })
})
