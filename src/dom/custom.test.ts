import { describe, expect, it } from 'vitest'
import { makeDom } from './index'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

/**
 * Applications can define elements the framework has never heard of: any tag,
 * in any namespace, with or without children. Three things have to hold for
 * that to work, and each is easy to break invisibly.
 */

const SVG = 'http://www.w3.org/2000/svg'
const MATHML = 'http://www.w3.org/1998/Math/MathML'

type State = { namespaced: boolean }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()
const { div, button, element, voidElement } = dom

describe('custom elements', () => {
  it('renders one that takes no children', () => {
    // Void-ness is structural (see foldNode). Before that, this threw: the
    // element fell through to the non-void branch, which reads `.children` on
    // a node that has none.
    const spacer = voidElement('my-spacer')
    const t = testApplication(() => div(spacer(['size', '8'])), {
      namespaced: false,
    })

    const el = t.findOne('my-spacer')
    expect(el.childNodes).toEqual([])
    expect(el.attrs).toEqual([{ name: 'size', value: '8' }])
    expect(el.namespaceURI).toBeNull()
  })

  it('renders one with children', () => {
    const card = element('my-card')
    const t = testApplication(() => div(card('hello')), {
      namespaced: false,
    })
    expect(t.findOne('my-card').childNodes).toEqual(['hello'])
  })

  it('creates a namespaced element with createElementNS, and a plain one without', () => {
    const t = testApplication(
      () =>
        div(
          element('shape', { namespace: SVG })(),
          element('shape-html')(),
          voidElement('mi', { namespace: MATHML })(),
        ),
      { namespaced: false },
    )

    expect(t.findOne('shape').namespaceURI).toBe(SVG)
    expect(t.findOne('shape-html').namespaceURI).toBeNull()
    expect(t.findOne('mi').namespaceURI).toBe(MATHML)
  })

  it('rebuilds rather than patches when only the namespace changes', () => {
    // The tag is identical either side, so a differ comparing tags alone
    // reuses the node and leaves an element in the wrong namespace wearing
    // the right attributes -- wrong DOM, no error.
    //
    // Two places in cmpmgr compare the namespace, getNodesRelationship and
    // compareNodes, and either alone keeps this green. Both are wanted: the
    // first decides whether the elements are the same, the second guards
    // updateAttrs. This test only fails once both are gone.
    // The element must be the sole child of a stable host, or the differ never
    // considers reusing it: the sibling walk only offers the first remaining
    // old node as a fallback candidate, and a button is plainly unrelated, so
    // the element would be rebuilt for the wrong reason and the test would
    // pass whatever the namespace comparison does.
    const app = (state: State) =>
      div(
        button('swap').on(
          'click',
          fx.updateState(s => ({ ...s, namespaced: !s.namespaced })),
        ),
        dom.div(['id', 'host'])(
          state.namespaced
            ? element('thing', { namespace: SVG })()
            : element('thing')(),
        ),
      )

    const before = testApplication(app, { namespaced: false })
    expect(before.findOne('thing').namespaceURI).toBeNull()

    const after = before.run(click(one('button')))
    expect(after.state.namespaced).toBe(true)
    expect(after.findOne('thing').namespaceURI).toBe(SVG)
  })
})

describe('the CustomElement brand', () => {
  // These assert at compile time: @ts-expect-error fails the build if the
  // error stops appearing, so they catch the brand being weakened just as
  // surely as a runtime assertion catches a behaviour change.
  const { span, ul, li, select, option, table, tr } = dom
  const widget = element('my-widget')
  const marker = voidElement('my-marker')

  it('lets third-party elements into permissive positions', () => {
    expect(() =>
      testApplication(() => div(widget(), table(tr(), marker())), {
        namespaced: false,
      }),
    ).not.toThrow()
  })

  it('keeps them out of narrow ones, which is the accepted cost', () => {
    // There is no `CustomElement` brand any more. It existed only to let a
    // third-party element into a narrow position without dissolving the
    // union, and narrow positions have moved out of the element type into the
    // builder's parameter. The trade: wrap it in a view, which is what you
    // would do to reuse it anyway.
    // @ts-expect-error a custom element is not an Li
    expect(() => ul(li('real'), widget()())).toBeDefined()
    // @ts-expect-error nor an Option
    expect(() => select(option('real'), widget()())).toBeDefined()
    // @ts-expect-error nor phrasing content, which a span holds
    expect(() => span(widget()())).toBeDefined()
  })

  it('goes anywhere once wrapped in a view', () => {
    const row = dom.view<void>('row', () => dom._(li('wrapped')))
    expect(() =>
      testApplication(() => div(ul(li('real'), row(undefined))), {
        namespaced: false,
      }),
    ).not.toThrow()
  })

  it('still rejects built-in elements in the wrong position', () => {
    // @ts-expect-error a div is not valid inside a ul
    expect(() => ul(div('x'))).toBeDefined()
    // @ts-expect-error a div is not phrasing content
    expect(() => span(div('x'))).toBeDefined()
    // @ts-expect-error a select takes options, not divs
    expect(() => select(div('x'))).toBeDefined()
    // @ts-expect-error a table row is not valid directly inside a ul
    expect(() => ul(tr())).toBeDefined()
  })
})
