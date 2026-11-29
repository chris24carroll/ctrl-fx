/**
 * Structural mirrors of the DOM nodes the runtime touches.
 *
 * Declared here rather than taken from `lib.dom` so the runtime can be handed a
 * fake in tests, and so the framework's own types do not vary with the
 * platform's. Each one is a *subset* of the real interface: a real `Element` is
 * assignable to `RealElement`, and not the other way round, which is the
 * direction that matters. `realdom.test.ts` pins that.
 *
 * Two prefixes appear in this codebase and they mean different things:
 *
 * - `Real*` (here) is the actual DOM, as opposed to the virtual nodes in
 *   `vdom.ts`. It answers "is this the browser's node or ours?".
 * - `Raw*` (in `dom/events.ts`) is an event before decoding, as opposed to the
 *   payload a handler receives. It answers "has this been decoded yet?".
 *
 * Per-event shapes are not here: each decoder in `dom/events.ts` names the raw
 * shape it expects, so that knowledge sits with the code that uses it.
 */
import type { RawDocument, RawEvent, RawWindow } from '../dom/events'
import type { RawLocation } from '../utils/url/location'

/** Options both `addEventListener` overloads take. */
type ListenerOptions = { capture?: boolean; passive?: boolean }

export type RealElement = {
  readonly previousSibling: RealNode | null
  readonly tagName: string
  readonly scrollTop: number
  readonly scrollLeft: number
  removeAttribute(name: string): void
  setAttribute(name: string, value: string): void
  scrollTo(options: { top?: number; left?: number; behavior?: string }): void
  addEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    options: ListenerOptions,
  ): void
  removeEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    useCapture: boolean,
  ): void
  remove(): void
  before(...nodes: RealNode[]): void
  after(...nodes: RealNode[]): void
  append(...nodes: RealNode[]): void
  prepend(...nodes: RealNode[]): void
}

export type RealTextNode = {
  remove(): void
  before(...nodes: (RealNode | string)[]): void
  after(...nodes: (RealNode | string)[]): void
  readonly previousSibling: RealNode | null
  nodeValue: string
}

export type RealNode = RealElement | RealTextNode

/**
 * Built on `RawDocument` rather than repeating its members, so the narrow view
 * a decoder gets and the full view the runtime gets cannot drift apart.
 */
export type RealDocument = RawDocument & {
  createTextNode(text: string): RealTextNode
  getElementById(id: string): RealElement | null
  querySelector(selector: string): RealElement | null
  createElement(tag: string): RealElement
  createElementNS(namespace: string, tag: string): RealElement
  /**
   * The View Transitions API, absent in browsers that don't support it -- its
   * absence *is* the feature test. Declared returning void because nothing
   * here uses the ViewTransition object; add `skipTransition`/`finished` when
   * something needs them.
   */
  startViewTransition?(callback: () => void): void
  addEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    options: ListenerOptions,
  ): void
  removeEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    useCapture: boolean,
  ): void
}

/** The browser's location. Defined with the other URL types; named here too. */
export type RealLocation = RawLocation

/** Built on `RawWindow`, for the same reason as `RealDocument`. */
export type RealWindow = RawWindow & {
  document: RealDocument
  addEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    options: ListenerOptions,
  ): void
  removeEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    useCapture: boolean,
  ): void
  dispatchEvent(event: RawEvent): void
}
