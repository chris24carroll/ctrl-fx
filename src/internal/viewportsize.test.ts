import { afterEach, describe, expect, it, vi } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects, type Effect } from '../effects'
import { click, newTestData, one, testApplication } from '../testing'
import { domInterpreter } from './dominterpreter'
import { TaskRegistry } from './taskreg'

type State = { size: string }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const view = (state: State) =>
  dom.div(
    dom
      .button(id('read'))('read')
      .on(
        'click',
        fx
          .getViewportSize()
          .flatMap(s =>
            fx.updateState(() => ({ size: `${s.width}x${s.height}` })),
          ),
      ),
    dom.p(`size:${state.size}`),
  )

const run = (data?: ReturnType<typeof newTestData<object>>) =>
  testApplication<State>(view, { size: '' }, undefined, data).run(
    click(one('#read')),
  )

describe('getViewportSize in the testing interpreter', () => {
  it('reads 1024 by 768 unless the test says otherwise', () => {
    expect(run().state.size).toBe('1024x768')
  })

  it('reads the size the test gives', () => {
    const data = newTestData()
    const t = run({
      ...data,
      window: { ...data.window, viewport: { width: 390, height: 844 } },
    })
    expect(t.state.size).toBe('390x844')
  })
})

describe('getViewportSize in the real interpreter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the window’s inner size', () => {
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })
    let out: unknown
    domInterpreter<State, never, unknown>(
      fx.getViewportSize() as Effect<State, never, unknown>,
      {
        onComplete: a => {
          out = a
        },
        onFireEvent: () => {},
        getState: () => ({ size: '' }),
        setState: () => {},
        afterCommit: () => {},
      },
      new TaskRegistry(),
    )
    expect(out).toEqual({ width: 800, height: 600 })
  })
})
