import type { RawEvent } from '../dom/events'

/**
 * A fake DOM, good enough for the parts of the tree the framework touches.
 *
 * It maintains real parent/child/sibling links, so the vdom's tree operations
 * can be exercised without a browser or jsdom -- `moveNodeNextTo` genuinely
 * moves a node here, and an assertion is about where the node actually ended
 * up.
 *
 * There are no fake event classes: an event is a plain object a decoder reads,
 * so a test writes the object literal it wants.
 *
 * Listeners are typed `(event: RawEvent) => void`, not `lib.dom`'s `Event`.
 * That is what the framework actually hands them, and it keeps this file from
 * depending on the platform types the rest of the runtime avoids.
 */

abstract class Node {
  previousSibling: Node | null = null
  nextSibling: Node | null = null
  parentNode: ElementNode | null = null

  remove(): void {
    if (this.previousSibling) {
      this.previousSibling.nextSibling = this.nextSibling
    } else {
      if (this.parentNode) {
        this.parentNode.firstChild = this.nextSibling
      }
    }

    if (this.nextSibling) {
      this.nextSibling.previousSibling = this.previousSibling
    }

    // Clear our own links too, not just the neighbours'. insertBefore only
    // reassigns previousSibling when the anchor has one, and insertAfter only
    // reassigns nextSibling when the anchor has one -- so a node re-inserted
    // at the head or tail of its new parent would otherwise keep a pointer
    // into the chain it just left, splicing the two lists together.
    this.previousSibling = null
    this.nextSibling = null
    this.parentNode = null
  }

  insertBefore(node: Node | string): Node {
    const newNode = typeof node === 'string' ? new TextNode(node) : node

    // If newNode is already attached elsewhere in the tree (e.g. being moved
    // to a new position within the same parent, as when reordering siblings
    // with stable identity), detach it first. Otherwise the node it used to
    // point to is left with a stale sibling pointer back to it, corrupting
    // the sibling chain into a cycle.
    newNode.remove()

    if (this.previousSibling) {
      this.previousSibling.nextSibling = newNode
      newNode.previousSibling = this.previousSibling
    } else {
      if (this.parentNode) {
        this.parentNode.firstChild = newNode
      }
    }

    newNode.nextSibling = this
    newNode.parentNode = this.parentNode
    this.previousSibling = newNode
    return newNode
  }

  insertAfter(node: Node | string): Node {
    const newNode = typeof node === 'string' ? new TextNode(node) : node

    // See insertBefore: detach first so moving an already-attached node
    // doesn't leave a stale sibling pointer at its old position.
    newNode.remove()

    if (this.nextSibling) {
      this.nextSibling.previousSibling = newNode
      newNode.nextSibling = this.nextSibling
    }

    newNode.previousSibling = this
    newNode.parentNode = this.parentNode
    this.nextSibling = newNode
    return newNode
  }

  before(...nodes: (Node | string)[]): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let current: Node = this

    for (let i = nodes.length - 1; i >= 0; i--) {
      current = current.insertBefore(nodes[i])
    }
  }
  after(...nodes: (Node | string)[]): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let current: Node = this

    for (let i = 0; i < nodes.length; i++) {
      current = current.insertAfter(nodes[i])
    }
  }
}

class TextNode extends Node {
  nodeValue: string
  constructor(nodeValue: string) {
    super()
    this.nodeValue = nodeValue
  }
}

class ElementNode extends Node {
  tagName: string
  /** null for the HTML namespace, matching the browser's Element.namespaceURI only for elements this fake document creates. */
  namespaceURI: string | null
  attributes: { [key: string]: string } = {}
  firstChild: Node | null = null
  scrollTop: number = 0
  scrollLeft: number = 0

  scrollTo(options: { top?: number; left?: number; behavior?: string }): void {
    if (options.top !== undefined) this.scrollTop = options.top
    if (options.left !== undefined) this.scrollLeft = options.left
  }

  eventListeners: {
    type: string
    listener: (event: RawEvent) => void
    options: { capture?: boolean; passive?: boolean }
  }[] = []

  constructor(tagName: string, namespaceURI: string | null = null) {
    super()
    this.tagName = tagName
    this.namespaceURI = namespaceURI
  }
  removeAttribute(name: string): void {
    delete this.attributes[name]
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value
  }

  lastChild(): Node | null {
    let child = this.firstChild
    while (child && child.nextSibling) {
      child = child.nextSibling
    }
    return child
  }

  append(...nodes: Node[]): void {
    if (nodes.length === 0) {
      return
    }

    let last = this.lastChild()

    if (!last) {
      // Detach first, exactly as insertBefore/insertAfter do: appending a node
      // that is still attached elsewhere -- which is what re-parenting a view
      // into a freshly built wrapper does -- would otherwise leave it in both
      // parents' chains at once.
      const first = nodes[0]
      first.remove()
      this.firstChild = first
      first.parentNode = this
      nodes = nodes.slice(1)
      last = first
    }

    last.after(...nodes)
  }

  prepend(...nodes: Node[]): void {
    if (this.firstChild) {
      this.firstChild.before(...nodes)
    } else {
      this.append(...nodes)
    }
  }

  addEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    options: { capture?: boolean; passive?: boolean },
  ): void {
    this.eventListeners.push({
      type,
      listener,
      options,
    })
  }

  removeEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    useCapture: boolean,
  ): void {
    this.eventListeners = this.eventListeners.filter(el => {
      return !(
        el.type === type &&
        el.listener === listener &&
        (useCapture ? el.options.capture : !el.options.capture)
      )
    })
  }

  private matchesSelector(selector: string): boolean {
    const parts = parseSelector(selector)
    return matchesSelectorSequence(this, parts)
  }

  private traverseAndCollect(selector: string, result: ElementNode[]): void {
    if (this.matchesSelector(selector)) {
      result.push(this)
    }
    let child = this.firstChild
    while (child) {
      if (child instanceof ElementNode) {
        child.traverseAndCollect(selector, result)
      }
      child = child.nextSibling
    }
  }

  querySelector(selector: string): ElementNode | null {
    const results = this.querySelectorAll(selector)
    return results.length > 0 ? results[0] : null
  }

  querySelectorAll(selector: string): ElementNode[] {
    const result: ElementNode[] = []
    this.traverseAndCollect(selector, result)
    return result
  }
}

export type ViewTransitionMode = 'sync' | 'manual'

class Document {
  head = this.createElement('head')
  body = this.createElement('body')
  visibilityState: 'visible' | 'hidden' = 'visible'

  /**
   * How startViewTransition behaves. 'sync' runs the callback immediately, so
   * ctrl-fx/testing stays deterministic and an app that swaps updateState for
   * updateStateWithViewTransition sees no change in its tests. 'manual' queues callbacks for
   * flushViewTransitions, which is what it takes to test the commit queue --
   * the interesting behaviour all lives in the window between the call and
   * the callback, and a synchronous stub has no such window.
   */
  viewTransitionMode: ViewTransitionMode = 'sync'

  private pendingViewTransitions: (() => void)[] = []

  /** Number of startViewTransition calls so far -- coalescing is counted here. */
  viewTransitionCount = 0

  startViewTransition(callback: () => void): void {
    this.viewTransitionCount++
    if (this.viewTransitionMode === 'sync') {
      callback()
    } else {
      this.pendingViewTransitions.push(callback)
    }
  }

  /** Runs the callbacks queued in 'manual' mode, oldest first. */
  flushViewTransitions(): void {
    const pending = this.pendingViewTransitions
    this.pendingViewTransitions = []
    pending.forEach(callback => callback())
  }

  private documentEventListeners: {
    type: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listener: (event: any) => void
    options: { capture?: boolean; passive?: boolean }
  }[] = []

  createTextNode(text: string): TextNode {
    return new TextNode(text)
  }

  getElementById(id: string): ElementNode | null {
    return this.body.querySelector('#' + id)
  }

  querySelector(selector: string): ElementNode | null {
    return this.body.querySelector(selector)
  }

  createElement(tag: string): ElementNode {
    // A browser rejects a tag name containing '/' or ':' with
    // InvalidCharacterError, and so does this. Applications can now name their
    // own elements, so a typo'd or namespace-prefixed tag reaching
    // createElement should fail here rather than quietly producing an element
    // no browser would accept. Narrower than the XML Name production a browser
    // allows, but wide enough for HTML and custom-element names.
    if (!/^[A-Za-z][A-Za-z0-9._-]*$/.test(tag)) {
      throw new Error(
        `InvalidCharacterError: the tag name provided ('${tag}') is not a valid name`,
      )
    }
    return new ElementNode(tag)
  }

  createElementNS(namespace: string, tag: string): ElementNode {
    return new ElementNode(tag, namespace)
  }

  addEventListener(
    type: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listener: (event: any) => void,
    options: { capture?: boolean; passive?: boolean },
  ): void {
    this.documentEventListeners.push({ type, listener, options })
  }

  /** Fans an event out to the document listeners registered for its type, as the window's does. */
  dispatchEvent(event: { type: string }): void {
    this.documentEventListeners
      .filter(el => el.type === event.type)
      .slice()
      .forEach(el => el.listener(event))
  }

  removeEventListener(
    type: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listener: (event: any) => void,
    useCapture: boolean,
  ): void {
    this.documentEventListeners = this.documentEventListeners.filter(
      el =>
        !(
          el.type === type &&
          el.listener === listener &&
          (useCapture ? el.options.capture : !el.options.capture)
        ),
    )
  }
}

// --- selector matching, for getElementById/querySelector -------------------

interface SelectorPart {
  tag?: string
  classes: string[]
  attrs: { [key: string]: string }
}

function parseSelector(selector: string): SelectorPart[] {
  const parts = selector.trim().split(/\s+/)
  return parts.map(parsePart)
}

function parsePart(part: string): SelectorPart {
  const attrs: { [key: string]: string } = {}
  const classes: string[] = []
  let tag: string | undefined = undefined

  // Handle #id
  if (part.startsWith('#')) {
    attrs['id'] = part.substring(1)
    return { tag, classes, attrs }
  }

  // Handle .class
  if (part.startsWith('.')) {
    classes.push(part.substring(1))
    return { tag, classes, attrs }
  }

  // Handle tag.class[attr=value]
  const attrRegex = /\[([^\]=]+)=([^\]]+)\]/g
  let match
  while ((match = attrRegex.exec(part)) !== null) {
    // A value may be quoted, as a real selector needs when it is not an identifier.
    attrs[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  const withoutAttrs = part.replace(attrRegex, '').trim()
  const dotParts = withoutAttrs.split('.')
  tag = dotParts[0] || undefined
  classes.push(...dotParts.slice(1))
  return { tag, classes, attrs }
}

function matchesPart(element: ElementNode, part: SelectorPart): boolean {
  if (part.tag && element.tagName.toLowerCase() !== part.tag.toLowerCase()) {
    return false
  }
  for (const cls of part.classes) {
    const elementClasses = (element.attributes['class'] || '').split(/\s+/)
    if (!elementClasses.includes(cls)) {
      return false
    }
  }
  for (const [attr, value] of Object.entries(part.attrs)) {
    if (element.attributes[attr] !== value) {
      return false
    }
  }
  return true
}

function matchesSelectorSequence(
  element: ElementNode,
  parts: SelectorPart[],
): boolean {
  if (parts.length === 0) return true

  // The rightmost part must match the element itself, not just any ancestor
  if (!matchesPart(element, parts[parts.length - 1])) {
    return false
  }

  if (parts.length === 1) return true

  // Each remaining part (right to left) must be matched by some ancestor
  let ancestor: ElementNode | null = element.parentNode
  for (let i = parts.length - 2; i >= 0; i--) {
    let found = false
    while (ancestor) {
      if (matchesPart(ancestor, parts[i])) {
        found = true
        ancestor = ancestor.parentNode
        break
      }
      ancestor = ancestor.parentNode
    }
    if (!found) return false
  }
  return true
}

export {
  Node as FakeNode,
  TextNode as FakeTextNode,
  ElementNode as FakeElementNode,
  Document as FakeDocument,
}
