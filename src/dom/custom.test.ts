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
const { div_, button_, element, voidElement } = dom

describe('custom elements', () => {
  it('renders one that takes no children', () => {
    // Void-ness is structural (see foldNode). Before that, this threw: the
    // element fell through to the non-void branch, which reads `.children` on
    // a node that has none.
    const spacer = voidElement('my-spacer')
    const t = testApplication(() => div_(spacer(['size', '8'])), {
      namespaced: false,
    })

    const el = t.findOne('my-spacer')
    expect(el.childNodes).toEqual([])
    expect(el.attrs).toEqual([{ name: 'size', value: '8' }])
    expect(el.namespaceURI).toBeNull()
  })

  it('renders one with children', () => {
    const card = element('my-card')
    const t = testApplication(() => div_(card()('hello')), {
      namespaced: false,
    })
    expect(t.findOne('my-card').childNodes).toEqual(['hello'])
  })

  it('creates a namespaced element with createElementNS, and a plain one without', () => {
    const t = testApplication(
      () =>
        div_(
          element('shape', { namespace: SVG })()(),
          element('shape-html')()(),
          voidElement('mi', { namespace: MATHML })(),
        ),
      { namespaced: false },
    )

    expect(t.findOne('shape').namespaceURI).toBe(SVG)
    expect(t.findOne('shape-html').namespaceURI).toBeNull()
    expect(t.findOne('mi').namespaceURI).toBe(MATHML)
  })

  it('rebuilds rather than patches when only the namespace changes', () => {
    // The tag is identical either side, so a differ comparing tags alone would
    // reuse the old node and leave an element in the wrong namespace wearing
    // the right attributes -- wrong DOM, no error. This is the one change in
    // this area that fails silently.
    //
    // Two places in cmpmgr compare the namespace -- getNodesRelationship and
    // compareNodes -- and either one alone is enough to keep this passing.
    // That is deliberate defence in depth, not an accident: the first is where
    // "are these the same element?" is decided, the second is the guard
    // immediately before updateAttrs patches. Don't drop one because this test
    // stays green without it; it only fails when both are gone.
    // The element must be the sole child of a stable host, or the differ never
    // considers reusing it: the sibling walk only offers the first remaining
    // old node as a fallback candidate, and a button is plainly unrelated, so
    // the element would be rebuilt for the wrong reason and the test would
    // pass whatever the namespace comparison does.
    const app = (state: State) =>
      div_(
        button_('swap').onClick(
          fx.updateState(s => ({ ...s, namespaced: !s.namespaced })),
        ),
        dom.div(['id', 'host'])(
          state.namespaced
            ? element('thing', { namespace: SVG })()()
            : element('thing')()(),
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
  const { span_, ul_, li_, select_, option_, table_, tr_ } = dom
  const widget = element('my-widget')
  const marker = voidElement('my-marker')

  it('lets third-party elements into models that admit them', () => {
    // Each of these positions would otherwise take only its own children.
    expect(() =>
      testApplication(
        () =>
          div_(
            span_(widget()()),
            ul_(li_('real'), widget()()),
            select_(option_('real'), widget()()),
            table_(tr_(), marker()),
          ),
        { namespaced: false },
      ),
    ).not.toThrow()
  })

  it('still rejects built-in elements in the wrong position', () => {
    // @ts-expect-error a div is not valid inside a ul
    expect(() => ul_(div_('x'))).toBeDefined()
    // @ts-expect-error a div is not phrasing content
    expect(() => span_(div_('x'))).toBeDefined()
    // @ts-expect-error a select takes options, not divs
    expect(() => select_(div_('x'))).toBeDefined()
    // @ts-expect-error a table row is not valid directly inside a ul
    expect(() => ul_(tr_())).toBeDefined()
  })
})
