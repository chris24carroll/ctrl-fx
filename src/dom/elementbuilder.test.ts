import { describe, expect, it } from 'vitest'
import { makeDom } from './index'
import { nodeId } from './nodeid'

type State = { n: number }

const { div, li, ul } = makeDom<State, never>()

const textOf = (children: readonly unknown[]) =>
  children.map(child =>
    typeof child === 'object' && child !== null && 'text' in child
      ? (child as { text: string }).text
      : (child as { tag: string }).tag,
  )

describe('an overloaded builder', () => {
  it('builds an empty element with no arguments', () => {
    const el = div()
    expect(el).toMatchObject({ _type: 'Element', tag: 'div' })
    expect(el.attrs).toEqual([])
    expect(el.children).toEqual([])
  })

  it('takes children with no attributes', () => {
    const el = div('a', li('b'))
    expect(el.attrs).toEqual([])
    expect(textOf(el.children)).toEqual(['a', 'li'])
  })

  it('takes a spread of children', () => {
    const kids = ['a', 'b', 'c']
    expect(textOf(div(...kids).children)).toEqual(['a', 'b', 'c'])
  })

  it('takes attributes first, then children', () => {
    const el = div(['class', 'x'], ['id', 'y'])('a', 'b')
    expect(el.attrs).toEqual([
      { name: 'class', value: 'x' },
      { name: 'id', value: 'y' },
    ])
    expect(textOf(el.children)).toEqual(['a', 'b'])
  })

  it('builds from attributes alone when called with no children', () => {
    const el = div(['class', 'x'])()
    expect(el.attrs).toEqual([{ name: 'class', value: 'x' }])
    expect(el.children).toEqual([])
  })

  it('returns a function, not an element, after attributes', () => {
    expect(typeof div(['class', 'x'])).toBe('function')
    expect(typeof div('a')).toBe('object')
  })

  it('reads a NodeId as the start of the attributes', () => {
    const id = nodeId('row')
    const el = div(id)('a')
    expect(el.nodeId).toBe(id)
    expect(el.attrs).toEqual([])
    expect(textOf(el.children)).toEqual(['a'])
  })

  it('takes a NodeId beside attributes', () => {
    const id = nodeId('row')
    const el = div(id, ['class', 'x'])()
    expect(el.nodeId).toBe(id)
    expect(el.attrs).toEqual([{ name: 'class', value: 'x' }])
  })

  it('produces an element the usual methods work on', () => {
    const el = div('a').prop('title', 't')
    expect(el.props).toEqual([{ name: 'title', value: 't' }])
  })

  it('still keeps its content model: a list takes list items', () => {
    const list = ul(li('a'), li('b'))
    expect(textOf(list.children)).toEqual(['li', 'li'])
    expect(textOf(ul(['class', 'x'])(li('a')).children)).toEqual(['li'])
  })
})

describe('void elements', () => {
  const { input, br } = makeDom<State, never>()

  it('take attributes alone, with no second call', () => {
    const el = input(['type', 'text'], ['name', 'q'])
    expect(el).toMatchObject({ _type: 'Element', tag: 'input', children: [] })
    expect(el.attrs).toEqual([
      { name: 'type', value: 'text' },
      { name: 'name', value: 'q' },
    ])
  })

  it('take none', () => {
    expect(br()).toMatchObject({ _type: 'Element', tag: 'br', attrs: [] })
  })
})

describe('what the types refuse', () => {
  // None of these run: each would be a mistake at run time too.
  it('rejects the forms that cannot be read', () => {
    const never = () => {
      // @ts-expect-error attributes and children in one call
      div(['class', 'x'], 'text')
      // @ts-expect-error children, then attributes
      div('text', ['class', 'x'])
      // @ts-expect-error an attribute needs a value
      div(['class'])
      // @ts-expect-error a list holds items, not an element of any kind
      ul(div())
      // @ts-expect-error a list holds items, not loose text
      ul('text')
      // @ts-expect-error the same, after attributes
      ul(['class', 'x'])(div())
    }
    expect(never).toBeTypeOf('function')
  })

  it('rejects a spread of attributes that might be empty', () => {
    const attrs: [string, string][] = []
    const never = () => {
      // @ts-expect-error read at run time as an empty element, not a builder
      div(...attrs)('x')
    }
    expect(never).toBeTypeOf('function')
  })

  it('accepts a spread of attributes known to be there', () => {
    const attrs: [['class', string], ['id', string]] = [
      ['class', 'x'],
      ['id', 'y'],
    ]
    expect(div(...attrs)('a').attrs).toHaveLength(2)
  })
})
