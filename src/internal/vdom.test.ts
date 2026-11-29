import { describe, expect, it } from 'vitest'
import {
  closestComponentPath,
  componentNode,
  detach,
  internalElementNode,
  internalTextNode,
  realNodesFor,
  rootNode,
  updateAttrs,
  updateProps,
  updateText,
  viewNode,
  type InternalElementNode,
  type InternalNode,
} from './vdom'
import { FakeDocument, type FakeElementNode } from './fakedom'
import type { RealDocument, RealElement } from './realdom'
import type { Component } from '../dom/components'
import type { View } from '../dom/views'
import { nodeId } from '../dom/nodeid'
import { pure } from '../effects'

/**
 * These drive the real tree, not a mock of it: the fake DOM maintains genuine
 * parent/child/sibling links, so every assertion below is about where a node
 * actually ended up after the operation ran.
 */

const doc = () => new FakeDocument() as unknown as RealDocument

/** The tags of an element's children, in order, as the fake DOM has them. */
function childTags(element: RealElement): string[] {
  const tags: string[] = []
  let child = (element as unknown as FakeElementNode).firstChild
  while (child) {
    const node = child as unknown as { tagName?: string; nodeValue?: string }
    tags.push(node.tagName ?? `#text:${node.nodeValue}`)
    child = (child as unknown as { nextSibling: typeof child }).nextSibling
  }
  return tags
}

/** The vdom's own child chain, by kind. */
function childKinds(parent: { firstChild?: InternalNode }): string[] {
  const kinds: string[] = []
  let child = parent.firstChild
  while (child) {
    kinds.push(child._type === 'InternalElementNode' ? child.tag : child._type)
    child = child.nextSibling
  }
  return kinds
}

const element = (d: RealDocument, tag: string, attrs = []) =>
  internalElementNode(d, tag, undefined, undefined, attrs, [])

const emptyView = (id: string): View<unknown, unknown> => ({
  _type: 'View',
  nodeId: nodeId(id),
  params: undefined,
  render: () => ({
    _type: 'NodeGroup',
    nodes: [],
    listeners: [],
    watches: [],
    on: null!,
    whenChanged: null!,
    apply: null!,
  }),
})

const emptyComponent: Component<unknown, unknown, unknown> = {
  _type: 'Component',
  params: undefined,
  view: () => ({
    _type: 'NodeGroup',
    nodes: [],
    listeners: [],
    watches: [],
    on: null!,
    whenChanged: null!,
    apply: null!,
  }),
  initialState: () => pure(undefined),
}

describe('building nodes', () => {
  it('creates the real element and applies attributes and properties', () => {
    const d = doc()
    const node = internalElementNode(
      d,
      'input',
      undefined,
      undefined,
      [{ name: 'type', value: 'text' }],
      [],
      [{ name: 'value', value: 'dune' }],
    )
    const real = node.realNode as unknown as {
      tagName: string
      attributes: Record<string, string>
      value?: string
    }
    expect(real.tagName).toBe('input')
    expect(real.attributes['type']).toBe('text')
    // A property is assigned, not set as an attribute -- that is the whole
    // reason props exist separately.
    expect(real.value).toBe('dune')
    expect('value' in real.attributes).toBe(false)
  })

  it('creates a namespaced element through createElementNS', () => {
    const d = doc()
    const svg = 'http://www.w3.org/2000/svg'
    const node = internalElementNode(
      d,
      'linearGradient',
      svg,
      undefined,
      [],
      [],
    )
    const real = node.realNode as unknown as {
      tagName: string
      namespaceURI?: string
    }
    // createElement would lowercase this and produce something the browser
    // never renders as SVG.
    expect(real.tagName).toBe('linearGradient')
    expect(real.namespaceURI).toBe(svg)
  })

  it('creates a text node carrying its text', () => {
    const d = doc()
    const node = internalTextNode(d, 'hello')
    expect(node.text).toBe('hello')
    expect((node.realNode as unknown as { nodeValue: string }).nodeValue).toBe(
      'hello',
    )
  })
})

describe('appending and prepending', () => {
  it('links the vdom chain and the real tree together', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const first = element(d, 'p')
    const second = element(d, 'span')

    root.append(first)
    root.append(second)

    expect(childKinds(root)).toEqual(['p', 'span'])
    expect(childTags(root.realNode)).toEqual(['p', 'span'])
    expect(first.nextSibling).toBe(second)
    expect(second.prevSibling).toBe(first)
    expect(second.parent).toBe(root)
  })

  it('prepend puts the node at the front of both', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    root.append(element(d, 'p'))
    root.prepend(element(d, 'h1'))

    expect(childKinds(root)).toEqual(['h1', 'p'])
    expect(childTags(root.realNode)).toEqual(['h1', 'p'])
  })
})

describe('moving a node', () => {
  it('after() moves an existing node, in the vdom and the real tree', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    const c = element(d, 'c-tag')
    root.append(a)
    root.append(b)
    root.append(c)

    // move `a` to sit after `c`
    c.after(a)

    expect(childKinds(root)).toEqual(['b-tag', 'c-tag', 'a-tag'])
    expect(childTags(root.realNode)).toEqual(['b-tag', 'c-tag', 'a-tag'])
    expect(root.firstChild).toBe(b)
    expect(a.prevSibling).toBe(c)
    expect(a.nextSibling).toBeUndefined()
  })

  it('before() moves it the other way', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    root.append(a)
    root.append(b)

    a.before(b)

    expect(childKinds(root)).toEqual(['b-tag', 'a-tag'])
    expect(childTags(root.realNode)).toEqual(['b-tag', 'a-tag'])
    expect(root.firstChild).toBe(b)
  })
})

describe('detaching', () => {
  it('unlinks from siblings and fixes up the parent', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    const c = element(d, 'c-tag')
    root.append(a)
    root.append(b)
    root.append(c)

    detach(b)

    expect(childKinds(root)).toEqual(['a-tag', 'c-tag'])
    expect(childTags(root.realNode)).toEqual(['a-tag', 'c-tag'])
    expect(a.nextSibling).toBe(c)
    expect(c.prevSibling).toBe(a)
    expect(b.parent).toBeUndefined()
  })

  it('moves firstChild along when the first child is detached', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    root.append(a)
    root.append(b)

    detach(a)

    expect(root.firstChild).toBe(b)
    expect(childTags(root.realNode)).toEqual(['b-tag'])
  })

  it('can leave the real node in place', () => {
    // Used when the real node is about to be re-inserted elsewhere, so there
    // is no point removing it only to put it back.
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    root.append(a)

    detach(a, true)

    expect(root.firstChild).toBeUndefined()
    expect(childTags(root.realNode)).toEqual(['a-tag'])
  })
})

describe('realNodesFor', () => {
  it('is the node itself for an element or a text node', () => {
    const d = doc()
    const el = element(d, 'p')
    const text = internalTextNode(d, 'hi')
    expect(realNodesFor(el)).toEqual([el.realNode])
    expect(realNodesFor(text)).toEqual([text.realNode])
  })

  it('is every descendant real node for a view, which has none of its own', () => {
    // The case that makes insertion hard: one vdom node standing for zero,
    // one, or several real nodes.
    const d = doc()
    const view = viewNode(emptyView('row'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    view.append(a)
    view.append(b)

    expect(realNodesFor(view)).toEqual([a.realNode, b.realNode])
  })

  it('is empty for a view that rendered nothing', () => {
    expect(realNodesFor(viewNode(emptyView('empty')))).toEqual([])
  })

  it('flattens through nested views', () => {
    const d = doc()
    const outer = viewNode(emptyView('outer'))
    const inner = viewNode(emptyView('inner'))
    const deep = element(d, 'deep')
    inner.append(deep)
    outer.append(inner)

    expect(realNodesFor(outer)).toEqual([deep.realNode])
  })
})

describe('inserting next to a view that stands for several nodes', () => {
  it('lands after the last real node the view rendered', () => {
    // Anchoring on the view itself is not possible -- it has no real node --
    // so the insertion has to find the last one underneath it.
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const view = viewNode(emptyView('row'))
    root.append(view)
    const one = element(d, 'one')
    const two = element(d, 'two')
    view.append(one)
    view.append(two)

    const after = element(d, 'after')
    view.after(after)

    expect(childTags(root.realNode)).toEqual(['one', 'two', 'after'])
  })

  it('lands before the first real node when inserting to the left', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const view = viewNode(emptyView('row'))
    root.append(view)
    view.append(element(d, 'one'))
    view.append(element(d, 'two'))

    view.before(element(d, 'before'))

    expect(childTags(root.realNode)).toEqual(['before', 'one', 'two'])
  })
})

describe('updating an element in place', () => {
  const withAttrs = (
    d: RealDocument,
    attrs: { name: string; value: string }[],
  ) => internalElementNode(d, 'div', undefined, undefined, attrs, [])

  const attrsOf = (node: InternalElementNode) =>
    (node.realNode as unknown as { attributes: Record<string, string> })
      .attributes

  it('adds an attribute that was absent at the initial render', () => {
    // updateAttrs has to walk the new list as well as the old one, or an
    // attribute appearing for the first time is silently dropped.
    const d = doc()
    const node = withAttrs(d, [])
    updateAttrs(node, [{ name: 'class', value: 'on' }])
    expect(attrsOf(node)['class']).toBe('on')
    expect(node.attrs).toEqual([{ name: 'class', value: 'on' }])
  })

  it('removes an attribute that is gone from the new list', () => {
    const d = doc()
    const node = withAttrs(d, [{ name: 'class', value: 'on' }])
    updateAttrs(node, [])
    expect('class' in attrsOf(node)).toBe(false)
  })

  it('replaces a changed value and leaves an unchanged one alone', () => {
    const d = doc()
    const node = withAttrs(d, [
      { name: 'class', value: 'on' },
      { name: 'id', value: 'x' },
    ])
    updateAttrs(node, [
      { name: 'class', value: 'off' },
      { name: 'id', value: 'x' },
    ])
    expect(attrsOf(node)['class']).toBe('off')
    expect(attrsOf(node)['id']).toBe('x')
  })

  it('sets new properties and clears ones that went away', () => {
    const d = doc()
    const node = internalElementNode(
      d,
      'input',
      undefined,
      undefined,
      [],
      [],
      [{ name: 'value', value: 'old' }],
    )
    updateProps(node, [{ name: 'checked', value: true }])
    const real = node.realNode as unknown as Record<string, unknown>
    expect(real.checked).toBe(true)
    // Not `undefined`: a real `value` IDL attribute coerces `undefined` to
    // the string `"undefined"` instead of clearing, so a gone-away string
    // prop resets to `''` -- typed from the value it is replacing, not from
    // what is simplest to assign. See `emptyValueFor`.
    expect(real.value).toBe('')
  })

  it('clears a gone-away prop to a default typed by what it held, not by assigning undefined', () => {
    const d = doc()
    const node = internalElementNode(
      d,
      'input',
      undefined,
      undefined,
      [],
      [],
      [
        { name: 'value', value: 'old' },
        { name: 'checked', value: true },
        { name: 'tabIndex', value: 3 },
      ],
    )
    updateProps(node, [])
    const real = node.realNode as unknown as Record<string, unknown>
    expect(real.value).toBe('')
    expect(real.checked).toBe(false)
    expect(real.tabIndex).toBe(0)
  })

  it('updates the text on both sides', () => {
    const d = doc()
    const node = internalTextNode(d, 'before')
    updateText(node, 'after')
    expect(node.text).toBe('after')
    expect((node.realNode as unknown as { nodeValue: string }).nodeValue).toBe(
      'after',
    )
  })
})

describe('closestComponentPath', () => {
  it('is undefined above any component', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const el = element(d, 'p')
    root.append(el)
    expect(closestComponentPath(el)).toBeUndefined()
  })

  it('finds the nearest component, looking through views', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const outer = componentNode(emptyComponent, nodeId('outer'))
    const view = viewNode(emptyView('row'))
    const el = element(d, 'p')
    root.append(outer)
    outer.append(view)
    view.append(el)

    expect(closestComponentPath(el)?.format()).toBe('/outer')
  })

  it('builds a path through nested components', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const outer = componentNode(emptyComponent, nodeId('outer'))
    const inner = componentNode(emptyComponent, nodeId('inner'))
    const el = element(d, 'p')
    root.append(outer)
    outer.append(inner)
    inner.append(el)

    expect(closestComponentPath(el)?.format()).toBe('/outer/inner')
  })
})
