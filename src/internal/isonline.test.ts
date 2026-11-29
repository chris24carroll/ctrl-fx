import { afterEach, describe, expect, it, vi } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects, type Effect } from '../effects'
import { click, newTestData, one, testApplication } from '../testing'
import { domInterpreter } from './dominterpreter'
import { TaskRegistry } from './taskreg'

type State = { online: boolean | undefined }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const view = (state: State) =>
  dom.div(
    dom
      .button(id('read'))('read')
      .on(
        'click',
        fx
          .isOnline()
          .flatMap(online => fx.updateState(s => ({ ...s, online }))),
      ),
    dom.p(`online:${state.online}`),
  )

const start = (online?: boolean) =>
  testApplication<State>(
    view,
    { online: undefined },
    undefined,
    online === undefined
      ? undefined
      : {
          ...newTestData(),
          navigator: { ...newTestData().navigator, online },
        },
  ).run(click(one('#read')))

describe('isOnline in the testing interpreter', () => {
  it('reads online unless the test says otherwise', () => {
    expect(start().state.online).toBe(true)
  })

  it('reads what the test data was seeded with', () => {
    expect(start(false).state.online).toBe(false)
    expect(start(true).state.online).toBe(true)
  })
})

describe('isOnline in the real interpreter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const read = (): boolean | undefined => {
    let out: boolean | undefined
    domInterpreter<State, never, boolean>(
      fx.isOnline() as Effect<State, never, boolean>,
      {
        onComplete: a => {
          out = a
        },
        onFireEvent: () => {},
        getState: () => ({ online: undefined }),
        setState: () => {},
        afterCommit: () => {},
      },
      new TaskRegistry(),
    )
    return out
  }

  it('reads navigator.onLine', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(read()).toBe(false)
    vi.stubGlobal('navigator', { onLine: true })
    expect(read()).toBe(true)
  })
})
