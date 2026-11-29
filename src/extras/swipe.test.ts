import { describe, expect, it } from 'vitest'
import { updateState, type Effect } from '../effects'
import type { Lens } from '../utils/lens'
import { makeDom } from '../dom/index'
import type { EventResult, TouchData } from '../dom/events'
import { onSwipe, type SwipeActions, type SwipeState } from './swipe'

type TestState = {
  swipe: SwipeState
  fired: string[]
}

const swipeLens: Lens<TestState, SwipeState> = {
  get: state => state.swipe,
  set: (state, swipe) => ({ ...state, swipe }),
}

const initialState: TestState = { swipe: null, fired: [] }

function record(name: string): Effect<TestState, never, void> {
  return updateState(state => ({ ...state, fired: [...state.fired, name] }))
}

/**
 * A minimal interpreter for the two operations swipe uses. Running the effects
 * for real -- rather than asserting on the effect tree's shape -- is what
 * makes "does a dead-zone touch write any state at all?" answerable, and that
 * is the property the whole edge-inset feature rests on. `updates` counts
 * state writes so a no-op path can be distinguished from a write of the same
 * value.
 */
function run<A>(
  effect: Effect<TestState, never, A>,
  state: TestState,
): { state: TestState; value: A; updates: number } {
  let current = state
  let updates = 0

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const step = (e: any): any => {
    switch (e._type) {
      case 'Return':
        return e.value
      case 'FlatMap':
        return step(e.next(step(e.effect)))
      case 'Suspend': {
        const operation = e.operation
        if (operation._type === 'GetState') return current
        if (operation._type === 'UpdateState') {
          current = operation.input(current)
          updates++
          return undefined
        }
        throw new Error(`unexpected operation: ${String(operation._type)}`)
      }
      default:
        throw new Error(`unexpected effect: ${String(e._type)}`)
    }
  }

  const value = step(effect) as A
  return { state: current, value, updates }
}

const { div } = makeDom<TestState, never>()

type TouchListener = (
  touches: readonly TouchData[],
) => Effect<TestState, never, EventResult>

function listenerFor(
  actions: SwipeActions<TestState, never>,
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
): TouchListener {
  const elem = div().apply(onSwipe(swipeLens, actions))
  const found = elem.listeners.find(
    listener => listener.kind === 'known' && listener.type === type,
  )
  if (found === undefined) throw new Error(`no ${type} listener registered`)
  return (found as { handler: TouchListener }).handler
}

function touch(clientX: number, clientY: number): TouchData {
  return { clientX, clientY, pageX: clientX, pageY: clientY }
}

/** Touch down at `from`, then drag to `to`, returning the move's outcome. */
function swipe(
  actions: SwipeActions<TestState, never>,
  from: TouchData,
  to: TouchData,
  state: TestState = initialState,
) {
  const started = run(listenerFor(actions, 'touchstart')([from]), state)
  const moved = run(listenerFor(actions, 'touchmove')([to]), started.state)
  return { ...moved, startUpdates: started.updates }
}

const VIEWPORT = { width: 400, height: 800 }

describe('onSwipe', () => {
  it('fires the matching action once the threshold is crossed', () => {
    const result = swipe(
      { right: record('right') },
      touch(100, 400),
      touch(180, 400),
    )
    expect(result.state.fired).toEqual(['right'])
    expect(result.value).toEqual({ preventDefault: true })
  })

  it('clears the origin when it fires, so one drag cannot fire twice', () => {
    const result = swipe(
      { right: record('right') },
      touch(100, 400),
      touch(180, 400),
    )
    expect(result.state.swipe).toBeNull()

    const again = run(
      listenerFor({ right: record('right') }, 'touchmove')([touch(260, 400)]),
      result.state,
    )
    expect(again.state.fired).toEqual(['right'])
  })

  it('suppresses the default below the threshold, without firing', () => {
    const result = swipe(
      { right: record('right') },
      touch(100, 400),
      touch(130, 400),
    )
    expect(result.state.fired).toEqual([])
    expect(result.value).toEqual({ preventDefault: true })
  })

  it('picks the direction from the dominant axis', () => {
    const actions = { right: record('right'), down: record('down') }
    expect(
      swipe(actions, touch(100, 400), touch(180, 440)).state.fired,
    ).toEqual(['right'])
    expect(
      swipe(actions, touch(100, 400), touch(140, 480)).state.fired,
    ).toEqual(['down'])
  })

  it('leaves an unhandled direction completely alone', () => {
    // The scroll-preservation guarantee: with only left/right wired, a
    // vertical drag must not come back with preventDefault.
    const result = swipe(
      { right: record('right'), left: record('left') },
      touch(100, 300),
      touch(110, 500),
    )
    expect(result.state.fired).toEqual([])
    expect(result.value).toBeUndefined()
  })

  it('honors an explicit zero threshold rather than defaulting it', () => {
    const result = swipe(
      { right: record('right'), distanceThreshold: 0 },
      touch(100, 400),
      touch(101, 400),
    )
    expect(result.state.fired).toEqual(['right'])
  })
})

describe('onSwipe edge dead zone', () => {
  const actions: SwipeActions<TestState, never> = {
    right: record('right'),
    left: record('left'),
    up: record('up'),
    down: record('down'),
    viewportSize: VIEWPORT,
  }

  it('ignores a touch starting at the left edge', () => {
    const result = swipe(actions, touch(10, 400), touch(200, 400))
    expect(result.state.fired).toEqual([])
    expect(result.value).toBeUndefined()
  })

  it('ignores a touch starting at the right edge', () => {
    const result = swipe(actions, touch(395, 400), touch(200, 400))
    expect(result.state.fired).toEqual([])
    expect(result.value).toBeUndefined()
  })

  it('ignores touches starting at the top and bottom edges', () => {
    expect(swipe(actions, touch(200, 10), touch(200, 300)).state.fired).toEqual(
      [],
    )
    expect(
      swipe(actions, touch(200, 795), touch(200, 500)).state.fired,
    ).toEqual([])
  })

  it('records no state at all for an edge touch, so nothing is preventDefaulted', () => {
    // Load-bearing: the OS gesture is disturbed by preventDefault on the
    // move, not by the action. No origin means the move never gets that far.
    const result = swipe(actions, touch(10, 400), touch(200, 400))
    expect(result.startUpdates).toBe(0)
    expect(result.state.swipe).toBeNull()
  })

  it('protects only the left and top edges when no viewport size is given', () => {
    const sizeless: SwipeActions<TestState, never> = { left: record('left') }
    // Right edge is unknowable without a width, so this one is a real swipe.
    expect(
      swipe(sizeless, touch(395, 400), touch(200, 400)).state.fired,
    ).toEqual(['left'])
    // Left edge still needs no width.
    expect(
      swipe(sizeless, touch(10, 400), touch(200, 400)).state.fired,
    ).toEqual([])
  })

  it('claims the edges when the inset is zero', () => {
    const result = swipe(
      { right: record('right'), edgeInset: 0, viewportSize: VIEWPORT },
      touch(2, 400),
      touch(200, 400),
    )
    expect(result.state.fired).toEqual(['right'])
  })
})

describe('onSwipe multi-touch', () => {
  const actions = { right: record('right') }

  it('does not start a gesture on a multi-touch press', () => {
    const started = run(
      listenerFor(actions, 'touchstart')([touch(100, 400), touch(200, 400)]),
      initialState,
    )
    expect(started.state.swipe).toBeNull()
  })

  it('cancels an in-flight gesture when a second finger lands', () => {
    const started = run(
      listenerFor(actions, 'touchstart')([touch(100, 400)]),
      initialState,
    )
    expect(started.state.swipe).not.toBeNull()

    const pinched = run(
      listenerFor(actions, 'touchstart')([touch(100, 400), touch(200, 400)]),
      started.state,
    )
    expect(pinched.state.swipe).toBeNull()

    const moved = run(
      listenerFor(actions, 'touchmove')([touch(180, 400)]),
      pinched.state,
    )
    expect(moved.state.fired).toEqual([])
  })

  it('ignores multi-touch movement', () => {
    const started = run(
      listenerFor(actions, 'touchstart')([touch(100, 400)]),
      initialState,
    )
    const moved = run(
      listenerFor(actions, 'touchmove')([touch(180, 400), touch(280, 400)]),
      started.state,
    )
    expect(moved.state.fired).toEqual([])
    expect(moved.value).toBeUndefined()
  })
})

describe('onSwipe gesture end', () => {
  const actions = { right: record('right') }

  it('clears the origin on touchend', () => {
    const started = run(
      listenerFor(actions, 'touchstart')([touch(100, 400)]),
      initialState,
    )
    const ended = run(listenerFor(actions, 'touchend')([]), started.state)
    expect(ended.state.swipe).toBeNull()
    expect(ended.updates).toBe(1)
  })

  it('writes nothing when a plain tap ends with no origin recorded', () => {
    // Every tap in the app ends here; an unconditional write would cost a
    // render pass on each one.
    const ended = run(listenerFor(actions, 'touchend')([]), initialState)
    expect(ended.updates).toBe(0)
  })

  it('clears the origin on touchcancel', () => {
    const started = run(
      listenerFor(actions, 'touchstart')([touch(100, 400)]),
      initialState,
    )
    const cancelled = run(
      listenerFor(actions, 'touchcancel')([]),
      started.state,
    )
    expect(cancelled.state.swipe).toBeNull()
  })

  describe('on content that scrolls sideways', () => {
    const sideways = (left: boolean, right: boolean): TouchData => ({
      ...touch(200, 400),
      scrollsSideways: { left, right },
    })
    const actions = { right: record('right'), left: record('left') }

    it('leaves a swipe right to the scroll unless it is at its left end', () => {
      const moved = swipe(actions, sideways(true, true), touch(300, 400))
      expect(moved.state.fired).toEqual([])
      expect(moved.value).toBeUndefined()
      const atStart = swipe(actions, sideways(false, true), touch(300, 400))
      expect(atStart.state.fired).toEqual(['right'])
    })

    it('leaves a swipe left to the scroll unless it is at its right end', () => {
      const moved = swipe(actions, sideways(true, true), touch(100, 400))
      expect(moved.state.fired).toEqual([])
      const atEnd = swipe(actions, sideways(true, false), touch(100, 400))
      expect(atEnd.state.fired).toEqual(['left'])
    })
  })
})
