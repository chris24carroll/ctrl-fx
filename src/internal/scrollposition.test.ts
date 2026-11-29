import { describe, expect, it } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects, type ScrollPosition } from '../effects'
import { click, newTestData, one, testApplication } from '../testing'

/**
 * `getWindowScrollPosition` and `setScrollRestoration` against the test
 * harness, which models the window's scroll offset as a position that
 * `scrollWindow` moves, not just a list of the scrolls that were asked for.
 */

type State = { read: ScrollPosition | undefined }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const read = fx
  .getWindowScrollPosition()
  .flatMap(position => fx.updateState(s => ({ ...s, read: position })))

const view = (state: State) =>
  dom.div(
    dom.button(id('read'))('read').on('click', read),
    dom
      .button(id('down'))('down')
      .on('click', fx.scrollWindow({ top: 300 })),
    dom
      .button(id('right'))('right')
      .on('click', fx.scrollWindow({ left: 40 })),
    dom
      .button(id('manual'))('manual')
      .on('click', fx.setScrollRestoration('manual')),
    dom.p(`read:${state.read ? state.read.top : 'none'}`),
  )

const start = (position?: ScrollPosition) =>
  testApplication<State>(view, { read: undefined }, undefined, {
    ...newTestData(),
    scroll: {
      ...newTestData().scroll,
      position: position ?? { top: 0, left: 0 },
    },
  })

describe('getWindowScrollPosition', () => {
  it('reads the position the test data was seeded with', () => {
    const after = start({ top: 150, left: 5 }).run(click(one('#read')))
    expect(after.state.read).toEqual({ top: 150, left: 5 })
  })

  it('reads zeroes by default', () => {
    const after = start().run(click(one('#read')))
    expect(after.state.read).toEqual({ top: 0, left: 0 })
  })

  it('reports where a scrollWindow moved to', () => {
    const after = start().run(click(one('#down')), click(one('#read')))
    expect(after.state.read).toEqual({ top: 300, left: 0 })
  })

  it('leaves the axis a scrollWindow did not name where it was', () => {
    const after = start({ top: 20, left: 0 }).run(
      click(one('#right')),
      click(one('#read')),
    )
    expect(after.state.read).toEqual({ top: 20, left: 40 })
  })

  it('does not hand out the harness’s own object', () => {
    const after = start({ top: 10, left: 0 }).run(click(one('#read')))
    const read = after.state.read as ScrollPosition
    read.top = 99
    const again = after.run(click(one('#read')))
    expect(again.state.read).toEqual({ top: 10, left: 0 })
  })
})

describe('setScrollRestoration', () => {
  it("starts at 'auto', the browser default", () => {
    expect(start().data.navigation.scrollRestoration).toBe('auto')
  })

  it("records the move to 'manual'", () => {
    const after = start().run(click(one('#manual')))
    expect(after.data.navigation.scrollRestoration).toBe('manual')
  })
})
