import { describe, expect, it } from 'vitest'
import { decoders, type RawKeyboardEvent } from '../dom/events'
import { fixedView, id, makeDom, nodeGroup } from '../dom'
import { makeEffects } from '../effects'
import { click, newTestData, one, pressKey, testApplication } from '../testing'

const raw = (target: unknown): RawKeyboardEvent =>
  ({
    type: 'keydown',
    key: 'j',
    code: 'KeyJ',
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    target,
  }) as unknown as RawKeyboardEvent

describe('what a key is typed into', () => {
  const into = (target: unknown) => decoders.keydown(raw(target)).target

  it('is a field for text entry, and a control for things that press', () => {
    expect(into({ tagName: 'INPUT', type: 'text' })).toBe('field')
    expect(into({ tagName: 'INPUT' })).toBe('field')
    expect(into({ tagName: 'INPUT', type: 'search' })).toBe('field')
    expect(into({ tagName: 'TEXTAREA' })).toBe('field')
    expect(into({ tagName: 'SELECT' })).toBe('field')
    expect(into({ tagName: 'DIV', isContentEditable: true })).toBe('field')
    expect(into({ tagName: 'INPUT', type: 'checkbox' })).toBe('control')
    expect(into({ tagName: 'BUTTON' })).toBe('control')
    expect(into({ tagName: 'A' })).toBe('control')
  })

  it('is other for the page and anything else', () => {
    expect(into(null)).toBe('other')
    expect(into({ tagName: 'DIV' })).toBe('other')
    expect(into({ tagName: 'BODY' })).toBe('other')
  })
})

type State = { log: string[]; listening: boolean }
const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const view = (state: State) =>
  dom.div(
    dom.input(id('field')),
    dom
      .button(id('toggle'))('toggle')
      .on(
        'click',
        fx.updateState(s => ({ ...s, listening: !s.listening })),
      ),
    ...(state.listening
      ? [
          fixedView<State, never>('keys')(
            nodeGroup<State, never>().on('keydown', k =>
              fx.updateState(s => ({
                ...s,
                log: [
                  ...s.log,
                  `${k.key}${k.shiftKey ? '+shift' : ''}${k.ctrlKey ? '+ctrl' : ''} in ${k.target}`,
                ],
              })),
            ),
          ),
        ]
      : []),
  )

const start = () =>
  testApplication<State>(
    view,
    { log: [], listening: true },
    undefined,
    newTestData(),
  )

describe('pressKey', () => {
  it('reaches a document listener with the key, its modifiers and its target', () => {
    const after = start().run(
      pressKey('document', 'j'),
      pressKey('document', 'J', { shiftKey: true }),
      pressKey('document', 'r', { ctrlKey: true }),
      pressKey('document', 'x', { into: 'field' }),
      pressKey('document', 'Enter', { into: 'control' }),
    )
    expect(after.state.log).toEqual([
      'j in other',
      'J+shift in other',
      'r+ctrl in other',
      'x in field',
      'Enter in control',
    ])
  })

  it('is not heard once the view that listens has gone', () => {
    const after = start().run(click(one('#toggle')), pressKey('document', 'j'))
    expect(after.state.log).toEqual([])
  })

  it('reaches an element listener on the element it names', () => {
    const t = testApplication<{ got: string[] }>(
      (s: { got: string[] }) =>
        makeDom<{ got: string[] }, never>().div(
          makeDom<{ got: string[] }, never>()
            .input(id('f'))
            .on('keydown', k =>
              makeEffects<{ got: string[] }, never>().updateState(st => ({
                got: [...st.got, k.key],
              })),
            ),
          s.got.join(),
        ),
      { got: [] },
      undefined,
      newTestData(),
    )
    expect(t.run(pressKey(one('#f'), 'a')).state.got).toEqual(['a'])
  })
})

describe('scrollIntoView', () => {
  const t = (selector: string) =>
    testApplication<{ result: string }>(
      s =>
        makeDom<{ result: string }, never>().div(
          makeDom<{ result: string }, never>().div(id('row'))('row'),
          makeDom<{ result: string }, never>().div(['data-row', '0abc'])('r'),
          makeDom<{ result: string }, never>()
            .button(id('go'))('go')
            .on(
              'click',
              makeEffects<{ result: string }, never>()
                .scrollIntoView(selector)
                .flatMap(r =>
                  makeEffects<{ result: string }, never>().updateState(() => ({
                    result: r._tag,
                  })),
                ),
            ),
          s.result,
        ),
      { result: '' },
      undefined,
      newTestData(),
    )

  it('brings in the element and records that it did', () => {
    const after = t('#row').run(click(one('#go')))
    expect(after.state.result).toBe('success')
    expect(after.data.scroll.intoView).toEqual(['#row'])
  })

  it('finds an element by a quoted attribute value, as one that is not an identifier needs', () => {
    const after = t('[data-row="0abc"]').run(click(one('#go')))
    expect(after.state.result).toBe('success')
  })

  it('fails for an element that is not there', () => {
    const after = t('#nope').run(click(one('#go')))
    expect(after.state.result).toBe('failure')
    expect(after.data.scroll.intoView).toEqual([])
  })
})
