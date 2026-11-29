import { describe, expect, it } from 'vitest'
import { makeDom, nodeId, view, _, type Li } from './index'
import { component, componentElem } from './components'
import { pure } from '../effects'
import { noop } from '../effects'

/**
 * There is no renderer yet, so these assert the shape of the tree the builders
 * produce — and, in the last block, what the compiler refuses to build at all.
 */

type State = { count: number }
type Event = never

const dom = makeDom<State, Event>()

/** Stands in for a real handler; nothing here interprets it. */
const handler = noop<State, Event>()
const { div, p, b, i, ul, li, select, option, br, element, voidElement } = dom

describe('text is a node, not a string', () => {
  it('wraps a string child', () => {
    expect(div('hello').children).toEqual([{ _type: 'Text', text: 'hello' }])
  })

  it('wraps strings at every depth, and leaves elements alone', () => {
    const tree = div('before', p('inside'), 'after')
    expect(tree.children.map(c => c._type)).toEqual(['Text', 'Element', 'Text'])
    const inner = tree.children[1]
    expect(inner._type === 'Element' && inner.children).toEqual([
      { _type: 'Text', text: 'inside' },
    ])
  })

  it('makes every node discriminable by _type alone', () => {
    // The point of the wrapping: one switch covers the tree, with no `typeof`
    // guard in front of it.
    const kinds = div(
      'text',
      b('bold'),
      view<State, void, Event>('v', () => _('in a view'))(undefined),
    ).children.map(c => c._type)
    expect(kinds).toEqual(['Text', 'Element', 'View'])
  })
})

describe('void elements are ordinary elements', () => {
  it('has an empty children array, not a missing one', () => {
    const el = br()
    expect(el.children).toEqual([])
    expect('children' in el).toBe(true)
  })

  it('is the same shape as any other element', () => {
    expect(br()._type).toBe(div()._type)
    expect(Object.keys(br()).sort()).toEqual(Object.keys(div()).sort())
  })
})

describe('elements the framework does not know', () => {
  it('produces a plain element, with no distinguishing mark', () => {
    const el = element('my-row')('content')
    expect(el._type).toBe('Element')
    expect(el.tag).toBe('my-row')
    expect(Object.keys(el).sort()).toEqual(Object.keys(div()).sort())
  })

  it('carries a namespace when given one', () => {
    const svg = 'http://www.w3.org/2000/svg'
    expect(element('circle', { namespace: svg })().namespace).toBe(svg)
    expect(voidElement('stop', { namespace: svg })().namespace).toBe(svg)
    expect(div().namespace).toBeUndefined()
  })
})

describe('listeners', () => {
  it('appends without mutating, so chaining builds up', () => {
    const once = div('x').on('click', handler)
    const twice = once.on('blur', handler)
    expect(once.listeners.map(l => l.type)).toEqual(['click'])
    expect(twice.listeners.map(l => l.type)).toEqual(['click', 'blur'])
  })

  it('keeps the element type, so chaining preserves the tag', () => {
    const item: Li<State, never> = li('x').on('click', handler)
    expect(item.tag).toBe('li')
  })

  it('costs four methods per element, not twenty-three', () => {
    const el = div('x')
    const methods = Object.keys(el).filter(
      k => typeof (el as unknown as Record<string, unknown>)[k] === 'function',
    )
    expect(methods.sort()).toEqual(['apply', 'on', 'onCustom', 'prop'])
  })
})

describe('what the builders accept', () => {
  const row = view<State, string, Event>('row', label => _(li(label)))
  const counter = component<State, void, Event>(
    state => _(li(`${state.count}`)),
    () => ({ count: 0 }),
    undefined,
  )

  it('lets a view or a component stand in for a list item', () => {
    // A row factored out into a view or a component still has to be
    // acceptable where an `li` is.
    const list = ul(
      li('literal'),
      row('from a view'),
      componentElem(counter, nodeId('c')),
    )
    expect(list.children.map(c => c._type)).toEqual([
      'Element',
      'View',
      'Component',
    ])
  })

  it('still refuses children that are neither items nor indirection', () => {
    // @ts-expect-error a div is not a list item
    expect(() => ul(div('x'))).toBeDefined()
    // @ts-expect-error nor is loose text
    expect(() => ul('x')).toBeDefined()
    // @ts-expect-error a select takes options
    expect(() => select(div('x'))).toBeDefined()
    // @ts-expect-error an option takes text and nothing else
    expect(() => option(b('x'))).toBeDefined()
    // @ts-expect-error an untyped element is not an Li -- wrap it in a view
    expect(() => ul(element('my-row')())).toBeDefined()
  })

  it('lets an inline element hold text and other inline elements', () => {
    const inline = b('bold ', i('and italic'), br(), row('or a view'))
    expect(inline.children.map(c => c._type)).toEqual([
      'Text',
      'Element',
      'Element',
      'View',
    ])
  })

  it('keeps blocks out of inline elements', () => {
    // @ts-expect-error a div is not phrasing content
    expect(() => b(div('x'))).toBeDefined()
    // @ts-expect-error nor is a paragraph
    expect(() => i(p('x'))).toBeDefined()
    // @ts-expect-error nor a list
    expect(() => b(ul(li('x')))).toBeDefined()
  })

  it('treats a paragraph as inline-only too', () => {
    // A <p> holds phrasing content in HTML -- a block inside one is invalid,
    // and in a parser would close the paragraph early.
    expect(p('text ', b('bold'), br()).children).toHaveLength(3)
    // @ts-expect-error a div cannot go in a paragraph
    expect(() => p(div('x'))).toBeDefined()
    // @ts-expect-error nor can another paragraph
    expect(() => p(p('x'))).toBeDefined()
  })

  it('lets permissive elements take anything', () => {
    const anything = div(['class', 'row'])('text', b('bold'), br(), row('v'))
    expect(anything.children).toHaveLength(4)
  })
})

describe('component initialState is normalised at construction', () => {
  // `component()` accepts a bare state or an effect; what it stores is always
  // an effect, so nothing downstream has to branch. Wide at the parameter,
  // uniform in the value -- the same split the children and the event
  // vocabulary use.
  const view = () => _(li('x'))

  it('wraps a bare state in an effect', () => {
    const c = component<State, void, Event>(
      view,
      () => ({ count: 1 }),
      undefined,
    )
    const initial = c.initialState(undefined)
    expect(initial._type).toBe('Return')
    expect(initial._type === 'Return' && initial.value).toEqual({ count: 1 })
  })

  it('passes an effect through untouched', () => {
    const effect = pure<State, Event, State>({ count: 2 })
    const c = component<State, void, Event>(view, () => effect, undefined)
    expect(c.initialState(undefined)).toBe(effect)
  })
})

describe('the full HTML builder set', () => {
  /** Every tag `makeDom` builds, by the form it is built with. */
  const permissive = [
    'address',
    'article',
    'aside',
    'blockquote',
    'dd',
    'details',
    'div',
    'dl',
    'fieldset',
    'figcaption',
    'figure',
    'footer',
    'form',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'header',
    'li',
    'main',
    'nav',
    'section',
    'table',
    'tbody',
    'td',
    'tfoot',
    'th',
    'thead',
    'tr',
    'a',
  ] as const
  const inline = [
    'abbr',
    'b',
    'button',
    'cite',
    'code',
    'dt',
    'em',
    'i',
    'kbd',
    'label',
    'mark',
    'p',
    'pre',
    'q',
    's',
    'small',
    'span',
    'strong',
    'sub',
    'summary',
    'sup',
    'textarea',
    'time',
    'u',
  ] as const
  const narrow = ['ol', 'select', 'ul', 'option'] as const
  const voids = ['br', 'hr', 'img', 'input'] as const

  const all = [...permissive, ...inline, ...narrow, ...voids]

  it.each(all)('builds a <%s> whose tag is its name', tag => {
    const build = (dom as unknown as Record<string, unknown>)[tag]
    expect(typeof build).toBe('function')
    const el = (build as (...a: never[]) => unknown)()
    // A void or overloaded builder returns the element; the rest return a
    // child-taker.
    const node = typeof el === 'function' ? (el as () => unknown)() : el
    expect(node).toMatchObject({ _type: 'Element', tag })
  })

  it.each([...permissive, ...inline, ...narrow])(
    'builds <%s> empty, from attributes alone, and with attributes then children',
    tag => {
      const build = (dom as unknown as Record<string, unknown>)[tag] as (
        ...a: never[]
      ) => unknown
      expect(build()).toMatchObject({ tag, attrs: [], children: [] })

      const withAttrs = (
        build as (...a: unknown[]) => (...c: never[]) => unknown
      )(['id', 'x'])
      expect(typeof withAttrs).toBe('function')
      expect(withAttrs()).toMatchObject({
        tag,
        attrs: [{ name: 'id', value: 'x' }],
        children: [],
      })
    },
  )

  it.each(all)('has no underscore shorthand for <%s>', tag => {
    const d = dom as unknown as Record<string, unknown>
    expect(d[`${tag}_`]).toBeUndefined()
    expect(d[`${tag}__`]).toBeUndefined()
  })

  it.each(voids)('builds <%s> from its attributes alone', tag => {
    const build = (dom as unknown as Record<string, unknown>)[tag] as (
      ...a: unknown[]
    ) => unknown
    expect(build(['id', 'x'])).toMatchObject({
      tag,
      attrs: [{ name: 'id', value: 'x' }],
      children: [],
    })
  })

  it('admits every phrasing element into a p, and no flow element', () => {
    // The union is hand-written, so the risk is a phrasing element being left
    // out of it -- which shows up as a surprising compile error at a call
    // site, not as a failure here. These stand in for that.
    expect(
      dom.p(
        'text',
        dom.span('s'),
        dom.select(dom.option('o')),
        dom.strong('b'),
        dom.img(['src', 'a.png']),
      ).children.length,
    ).toBe(5)
  })

  it('leaves a void element with no children and the rest able to take them', () => {
    expect(dom.hr().children).toEqual([])
    expect(dom.img(['src', 'a.png']).children).toEqual([])
    expect(dom.h1('title').children).toEqual([{ _type: 'Text', text: 'title' }])
  })
})
