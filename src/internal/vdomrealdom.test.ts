// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  detach,
  internalElementNode,
  internalTextNode,
  rootNode,
  updateAttrs,
  updateProps,
} from './vdom'
import type { RealDocument } from './realdom'

/**
 * `vdom.ts` is otherwise tested only against `fakedom.ts` (see vdom.test.ts),
 * which stores whatever JS value it is given rather than enforcing a real
 * DOM's IDL coercion rules. These run the same operations against jsdom's
 * real `document`, picked for the handful of places that distinction
 * actually bites -- tag casing, attribute removal, and property clearing.
 */

const doc = () => globalThis.document as unknown as RealDocument

const element = (d: RealDocument, tag: string) =>
  internalElementNode(d, tag, undefined, undefined, [], [])

describe('building nodes against a real document', () => {
  it('assigns a value prop as a property, not an attribute', () => {
    const d = doc()
    const node = internalElementNode(
      d,
      'input',
      undefined,
      undefined,
      [],
      [],
      [{ name: 'value', value: 'dune' }],
    )
    const real = node.realNode as unknown as HTMLInputElement
    expect(real.value).toBe('dune')
    expect(real.hasAttribute('value')).toBe(false)
  })

  it('preserves tag case through createElementNS, unlike createElement', () => {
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
    const real = node.realNode as unknown as Element
    // A plain createElement('linearGradient') would read back as the
    // upper-cased 'LINEARGRADIENT' -- a tag the browser never renders as SVG.
    expect(real.tagName).toBe('linearGradient')
    expect(real.namespaceURI).toBe(svg)
  })
})

describe('moving and detaching in a real document', () => {
  it('after() moves an already-attached node rather than duplicating it', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    const c = element(d, 'c-tag')
    root.append(a)
    root.append(b)
    root.append(c)

    c.after(a)

    const real = root.realNode as unknown as Element
    expect(Array.from(real.children).map(el => el.tagName)).toEqual([
      'B-TAG',
      'C-TAG',
      'A-TAG',
    ])
  })

  it('detach() removes the node from the real tree, not just the vdom chain', () => {
    const d = doc()
    const root = rootNode(d.createElement('div'))
    const a = element(d, 'a-tag')
    const b = element(d, 'b-tag')
    root.append(a)
    root.append(b)

    detach(a)

    const real = root.realNode as unknown as Element
    expect(Array.from(real.children).map(el => el.tagName)).toEqual(['B-TAG'])
  })
})

describe('updating an element in place against a real document', () => {
  it('removeAttribute actually removes it', () => {
    const d = doc()
    const node = internalElementNode(
      d,
      'div',
      undefined,
      undefined,
      [{ name: 'class', value: 'on' }],
      [],
    )
    updateAttrs(node, [])
    const real = node.realNode as unknown as Element
    expect(real.hasAttribute('class')).toBe(false)
  })

  it('clears a gone-away prop to a same-typed default, not the string "undefined"', () => {
    // The bug this pins: `input.value = undefined` on a real element reads
    // back as the literal string "undefined", because `value` is a string
    // IDL attribute that coerces its assignment. `updateProps` has to pick a
    // default typed from what the prop held, not hand the DOM `undefined`
    // and hope it clears -- see `emptyValueFor` in vdom.ts.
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
    updateProps(node, [])
    const real = node.realNode as unknown as HTMLInputElement
    expect(real.value).toBe('')
  })

  it('clears a gone-away boolean prop to false the same way', () => {
    const d = doc()
    const node = internalElementNode(
      d,
      'input',
      undefined,
      undefined,
      [],
      [],
      [{ name: 'checked', value: true }],
    )
    updateProps(node, [])
    const real = node.realNode as unknown as HTMLInputElement
    expect(real.checked).toBe(false)
  })
})

describe('text nodes against a real document', () => {
  it('carries its text onto a real text node', () => {
    const d = doc()
    const node = internalTextNode(d, 'hello')
    const real = node.realNode as unknown as Text
    expect(real.nodeValue).toBe('hello')
  })
})
