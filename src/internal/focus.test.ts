import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects, type Effect } from '../effects'
import { mapState } from '../effects/transform'
import { lensFromProp } from '../utils/lens'
import { click, one, testApplication } from '../testing'
import { domInterpreter } from './dominterpreter'
import { TaskRegistry } from './taskreg'

type State = { found: string }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const view = (state: State) =>
  dom.div(
    dom.div(id('target'))('target'),
    dom
      .button(id('focus'))('focus')
      .on(
        'click',
        fx
          .focusElement('#target')
          .flatMap(r => fx.updateState(s => ({ ...s, found: r._tag }))),
      ),
    dom
      .button(id('focus-missing'))('focus')
      .on(
        'click',
        fx
          .focusElement('#nope')
          .flatMap(r => fx.updateState(s => ({ ...s, found: r._tag }))),
      ),
    dom.button(id('remember'))('remember').on('click', fx.rememberFocus('k')),
    dom.button(id('remember-2'))('remember').on('click', fx.rememberFocus('k')),
    dom.button(id('restore'))('restore').on('click', fx.restoreFocus('k')),
    dom
      .button(id('restore-other'))('restore')
      .on('click', fx.restoreFocus('other')),
    dom.p(`found:${state.found}`),
  )

const start = () => testApplication<State>(view, { found: '' })

describe('focusElement in the testing interpreter', () => {
  it('records the selector it moved focus to', () => {
    const t = start().run(click(one('#focus')))
    expect(t.data.focus.focused).toEqual(['#target'])
    expect(t.state.found).toBe('success')
  })

  it('fails, moving nothing, when no element matches', () => {
    const t = start().run(click(one('#focus-missing')))
    expect(t.data.focus.focused).toEqual([])
    expect(t.state.found).toBe('failure')
  })
})

describe('rememberFocus and restoreFocus in the testing interpreter', () => {
  it('give focus back for a key that was noted', () => {
    const t = start().run(click(one('#remember')), click(one('#restore')))
    expect(t.data.focus.remembered).toEqual(['k'])
    expect(t.data.focus.restored).toEqual(['k'])
  })

  it('do nothing for a key that was never noted', () => {
    const t = start().run(click(one('#restore-other')))
    expect(t.data.focus.restored).toEqual([])
  })

  it('forget a key once it is restored', () => {
    const t = start().run(
      click(one('#remember')),
      click(one('#restore')),
      click(one('#restore')),
    )
    expect(t.data.focus.restored).toEqual(['k'])
  })

  it('keep a note from one run for the next', () => {
    const t = start()
      .run(click(one('#remember')))
      .run(click(one('#restore')))
    expect(t.data.focus.restored).toEqual(['k'])
  })

  it('say which keys are noted and not yet restored', () => {
    const noted = start().run(click(one('#remember')))
    expect(noted.data.focus.saved).toEqual(['k'])
    expect(noted.run(click(one('#restore'))).data.focus.saved).toEqual([])
  })

  it('note a key again under the same name', () => {
    const t = start().run(
      click(one('#remember')),
      click(one('#remember-2')),
      click(one('#restore')),
    )
    expect(t.data.focus.remembered).toEqual(['k', 'k'])
    expect(t.data.focus.restored).toEqual(['k'])
  })
})

describe('through mapState', () => {
  it('passes through, as the effects touch no state', () => {
    type Outer = { inner: State }
    const lens = lensFromProp<Outer>()('inner')
    const mapped = mapState(fx.focusElement('#a'), lens)
    expect(mapped).toMatchObject({
      operation: { _type: 'FocusElement', input: '#a' },
    })
    expect(mapState(fx.rememberFocus('k'), lens)).toMatchObject({
      operation: { _type: 'RememberFocus' },
    })
    expect(mapState(fx.restoreFocus('k'), lens)).toMatchObject({
      operation: { _type: 'RestoreFocus' },
    })
  })
})

describe('against the real interpreter', () => {
  class FakeElement {
    focused = 0
    isConnected = true
    focus() {
      this.focused++
    }
  }

  let target: FakeElement
  let active: FakeElement | null
  const body = new FakeElement()

  beforeEach(() => {
    target = new FakeElement()
    active = null
    vi.stubGlobal('document', {
      body,
      get activeElement() {
        return active ?? body
      },
      querySelector: (selector: string) =>
        selector === '#target' ? target : null,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const run = <A>(effect: Effect<State, never, A>): A | undefined => {
    let out: A | undefined
    domInterpreter<State, never, A>(
      effect,
      {
        onComplete: a => {
          out = a
        },
        onFireEvent: () => {},
        getState: () => ({ found: '' }),
        setState: () => {},
        afterCommit: () => {},
      },
      new TaskRegistry(),
    )
    return out
  }

  it('focuses the element it finds', () => {
    expect(run(fx.focusElement('#target'))?._tag).toBe('success')
    expect(target.focused).toBe(1)
  })

  it('fails when there is no such element', () => {
    expect(run(fx.focusElement('#nope'))?._tag).toBe('failure')
  })

  it('gives focus back to the element that had it', () => {
    const opener = new FakeElement()
    active = opener
    run(fx.rememberFocus('dialog'))
    active = target
    run(fx.restoreFocus('dialog'))
    expect(opener.focused).toBe(1)
  })

  it('forgets the element once it has been given back', () => {
    const opener = new FakeElement()
    active = opener
    run(fx.rememberFocus('dialog'))
    run(fx.restoreFocus('dialog'))
    run(fx.restoreFocus('dialog'))
    expect(opener.focused).toBe(1)
  })

  it('does not focus an element that has left the page', () => {
    const opener = new FakeElement()
    active = opener
    run(fx.rememberFocus('dialog'))
    opener.isConnected = false
    run(fx.restoreFocus('dialog'))
    expect(opener.focused).toBe(0)
  })

  it('notes nothing when only the page has focus', () => {
    run(fx.rememberFocus('dialog'))
    run(fx.restoreFocus('dialog'))
    expect(body.focused).toBe(0)
  })

  it('notes a second focus under the same key in place of the first', () => {
    const first = new FakeElement()
    const second = new FakeElement()
    active = first
    run(fx.rememberFocus('dialog'))
    active = second
    run(fx.rememberFocus('dialog'))
    run(fx.restoreFocus('dialog'))
    expect([first.focused, second.focused]).toEqual([0, 1])
  })

  it('forgets a key whose focus was then lost to the page', () => {
    const opener = new FakeElement()
    active = opener
    run(fx.rememberFocus('dialog'))
    active = null
    run(fx.rememberFocus('dialog'))
    run(fx.restoreFocus('dialog'))
    expect(opener.focused).toBe(0)
  })
})
