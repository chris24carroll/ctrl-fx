import { describe, expect, it } from 'vitest'
import { decoders, isModifiedClick, type ClickData } from '../dom/events'
import type { RawMouseEvent } from '../dom/events'
import { makeDom } from '../dom/index'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

type State = { clicks: readonly ClickData[]; plain: number }

const { button, div } = makeDom<State, never>()
const { updateState } = makeEffects<State, never>()

const initial: State = { clicks: [], plain: 0 }

const app = (_state: State) =>
  div(
    button(['id', 'data'])('with data').on('click', data =>
      updateState(s => ({ ...s, clicks: [...s.clicks, data] })),
    ),
    button(['id', 'plain'])('plain').on(
      'click',
      updateState(s => ({ ...s, plain: s.plain + 1 })),
    ),
  )

const clickWithData = (modifiers?: Parameters<typeof click>[1]) =>
  testApplication(app, initial).run(click(one('#data'), modifiers)).state
    .clicks[0]

describe('a click handler that takes the click', () => {
  it('receives a plain primary click with nothing held', () => {
    expect(clickWithData()).toEqual({
      button: 0,
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      defaultPrevented: false,
    })
  })

  it.each(['shiftKey', 'ctrlKey', 'altKey', 'metaKey'] as const)(
    'receives %s when it was held',
    key => {
      expect(clickWithData({ [key]: true })?.[key]).toBe(true)
    },
  )

  it('receives the button', () => {
    expect(clickWithData({ button: 1 })?.button).toBe(1)
  })

  it('runs once per click', () => {
    const t = testApplication(app, initial).run(
      click(one('#data')),
      click(one('#data'), { ctrlKey: true }),
    )
    expect(t.state.clicks.map(c => c.ctrlKey)).toEqual([false, true])
  })
})

describe('a click handler that is an effect', () => {
  it('still runs, as it did before the function form existed', () => {
    const t = testApplication(app, initial).run(
      click(one('#plain')),
      click(one('#plain'), { ctrlKey: true }),
    )
    expect(t.state.plain).toBe(2)
    expect(t.state.clicks).toEqual([])
  })
})

describe('a click handler that chooses by what was held', () => {
  const choosing = (_state: State) =>
    button('go').on('click', data =>
      isModifiedClick(data)
        ? updateState(s => ({ ...s, plain: -1 }))
        : updateState(s => ({ ...s, plain: 1 })),
    )

  it('takes the plain branch for a plain click', () => {
    const t = testApplication(choosing, initial).run(click(one('button')))
    expect(t.state.plain).toBe(1)
  })

  it('takes the other branch for a modified one', () => {
    const t = testApplication(choosing, initial).run(
      click(one('button'), { metaKey: true }),
    )
    expect(t.state.plain).toBe(-1)
  })
})

describe('isModifiedClick', () => {
  const plain: ClickData = {
    button: 0,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    defaultPrevented: false,
  }

  it('is false for a plain primary click', () => {
    expect(isModifiedClick(plain)).toBe(false)
  })

  it.each([
    { shiftKey: true },
    { ctrlKey: true },
    { altKey: true },
    { metaKey: true },
    { button: 1 },
    { button: 2 },
  ])('is true for %j', change => {
    expect(isModifiedClick({ ...plain, ...change })).toBe(true)
  })

  it('does not count a click an earlier handler cancelled', () => {
    expect(isModifiedClick({ ...plain, defaultPrevented: true })).toBe(false)
  })
})

describe('the click decoder', () => {
  it('copies what a handler needs off the event', () => {
    const event = {
      type: 'click',
      button: 1,
      shiftKey: true,
      ctrlKey: false,
      altKey: true,
      metaKey: false,
      defaultPrevented: true,
    } as unknown as RawMouseEvent
    expect(decoders.click(event)).toEqual({
      button: 1,
      shiftKey: true,
      ctrlKey: false,
      altKey: true,
      metaKey: false,
      defaultPrevented: true,
    })
  })
})
