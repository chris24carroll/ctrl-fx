import {
  findNodeId,
  normalizeAttrArgs,
  type Attr,
  type AttrArg,
  type AttrOrNodeIdArgs,
  type Prop,
} from './attrs'
import type {
  EventName,
  EventOptions,
  EventResult,
  Handlers,
  Listener,
  RawCustomEvent,
} from './events'
import type { Effect } from '../effects'
import { toNode, type Child, type Node } from './node'
import { isNodeId, type NodeId } from './nodeid'

/** Options both factories take. */
export type ElementOptions = {
  /** XML namespace URI, e.g. the SVG one. Absent means HTML. */
  readonly namespace?: string
}

/**
 * The one element type. There is no void/non-void split: a `br` is an element
 * whose `children` is empty, which is indistinguishable downstream from having
 * no children at all. Only the *builder's* arity differs, and that belongs to
 * the factory rather than the value.
 *
 * `children` is always `Node[]`, never a narrower union. What an element will
 * *accept* is expressed on the builder's parameter instead (see makeElement's
 * `Accepts`), so a view or component can stand in for any child without the
 * element type having to admit it. Keeping the stored type uniform is also what
 * lets the runtime read `children` off any element without a cast.
 */
export interface Element<State, Event, Tag extends string = string> {
  readonly _type: 'Element'
  readonly tag: Tag
  readonly namespace?: string
  readonly nodeId?: NodeId
  readonly attrs: readonly Attr[]
  readonly props: readonly Prop[]
  readonly listeners: readonly Listener<State, Event>[]
  readonly children: readonly Node<State, Event>[]

  /** Attach a handler. The name selects its payload type — see Handlers. */
  on<K extends EventName>(
    type: K,
    handler: Handlers<State, Event>[K],
    options?: EventOptions,
  ): this

  /**
   * Attach a handler for an event the framework has never heard of — what a
   * web component dispatches.
   *
   * `decode` is the difference from `on`: a known event's decoder lives in the
   * table in events.ts, and a custom one's has to come from whoever knows what
   * the component emits. `Payload` is inferred from it, so the handler is
   * typed without the element's type having to mention the event at all —
   * which is why supporting web components needs no new kind of node and no
   * extra type parameter.
   */
  onCustom<Payload>(
    type: string,
    decode: (event: RawCustomEvent) => Payload,
    handler: (payload: Payload) => Effect<State, Event, EventResult>,
    options?: EventOptions,
  ): this

  /** Assign a DOM property rather than an attribute — `value`, `checked`. */
  prop(name: string, value: unknown): this

  /** Left-to-right application, the house convention: `el.apply(f)` is `f(el)`. */
  apply<B>(f: (element: this) => B): B
}

/** An element of any tag, for places that don't care which. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyElement = Element<any, any, string>

/**
 * Built once, at module load, and spread into every element.
 *
 * These methods only ever touch `this`, so there is nothing to capture and
 * nothing to build per element: constructing one costs three property copies
 * rather than three closures.
 */
const elementMethods = {
  on(
    this: AnyElement,
    type: EventName,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: any,
    options: EventOptions = {},
  ): AnyElement {
    return {
      ...this,
      listeners: [
        ...this.listeners,
        { kind: 'known' as const, type, handler, options },
      ],
    } as AnyElement
  },

  onCustom(
    this: AnyElement,
    type: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    decode: (event: RawCustomEvent) => any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: any,
    options: EventOptions = {},
  ): AnyElement {
    return {
      ...this,
      listeners: [
        ...this.listeners,
        { kind: 'custom' as const, type, decode, handler, options },
      ],
    } as AnyElement
  },

  prop(this: AnyElement, name: string, value: unknown): AnyElement {
    return { ...this, props: [...this.props, { name, value }] }
  },

  apply<B>(this: AnyElement, f: (element: AnyElement) => B): B {
    return f(this)
  },
}

function buildElement<State, Event, Elem extends Element<State, Event, string>>(
  tag: Elem['tag'],
  options: ElementOptions | undefined,
  attrs: AttrOrNodeIdArgs,
  children: readonly Child<State, Event>[],
): Elem {
  return {
    _type: 'Element',
    tag,
    namespace: options?.namespace,
    nodeId: findNodeId(attrs),
    attrs: normalizeAttrArgs(attrs),
    props: [],
    listeners: [],
    children: children.map(toNode),
    ...elementMethods,
  } as unknown as Elem
}

/**
 * One name for every way to build an element, told apart by the first
 * argument: an attribute (a `[name, value]` pair) or a `NodeId` starts the
 * attributes, and anything else is a child.
 *
 * - `div()` is an empty element.
 * - `div(...children)` is an element with no attributes.
 * - `div(...attrs)(...children)` takes the attributes first. The attribute
 *   overload needs at least one, so a spread of a list that might be empty is
 *   a type error: at run time it would be read as an empty element, not a
 *   builder awaiting children.
 *
 * The children overload is listed before the attribute one so that, for a call
 * with a child the element does not accept, the error that matters is the first
 * one TypeScript reports.
 */
export type ElementBuilder<Accepts, Elem> = {
  (): Elem
  (...children: readonly Accepts[]): Elem
  (
    first: AttrArg | NodeId,
    ...rest: (AttrArg | NodeId)[]
  ): (...children: readonly Accepts[]) => Elem
}

/**
 * A builder for an element with children, in the forms `ElementBuilder`
 * describes.
 *
 * `Accepts` is what the *caller* may pass; the element stores plain `Node`s
 * either way. That split is what lets `ul` insist on list items at the call
 * site while every element remains one uniform type.
 */
export function makeElement<
  State,
  Event,
  Accepts extends Child<State, Event>,
  Elem extends Element<State, Event, string>,
>(tag: Elem['tag'], options?: ElementOptions): ElementBuilder<Accepts, Elem> {
  return ((...args: readonly unknown[]) => {
    const [first] = args
    if (Array.isArray(first) || isNodeId(first)) {
      const attrs = args as AttrOrNodeIdArgs
      return (...children: readonly Accepts[]) =>
        buildElement<State, Event, Elem>(tag, options, attrs, children)
    }
    return buildElement<State, Event, Elem>(
      tag,
      options,
      [],
      args as readonly Accepts[],
    )
  }) as ElementBuilder<Accepts, Elem>
}

/**
 * A builder for an element that takes no children — attributes and done.
 *
 * The element it produces is an ordinary `Element` with `children: []`. The
 * difference is arity here, not a different kind of node.
 */
export function makeVoidElement<
  State,
  Event,
  Elem extends Element<State, Event, string>,
>(
  tag: Elem['tag'],
  options?: ElementOptions,
): (...attrs: AttrOrNodeIdArgs) => Elem {
  return (...attrs: AttrOrNodeIdArgs) =>
    ({
      _type: 'Element',
      tag,
      namespace: options?.namespace,
      nodeId: findNodeId(attrs),
      attrs: normalizeAttrArgs(attrs),
      props: [],
      listeners: [],
      children: [],
      ...elementMethods,
    }) as unknown as Elem
}

// Tag-literal aliases.

export type Div<State, Event> = Element<State, Event, 'div'>
export type P<State, Event> = Element<State, Event, 'p'>
export type Ul<State, Event> = Element<State, Event, 'ul'>
export type Li<State, Event> = Element<State, Event, 'li'>
export type Select<State, Event> = Element<State, Event, 'select'>
export type Option<State, Event> = Element<State, Event, 'option'>
export type Section<State, Event> = Element<State, Event, 'section'>
export type Form<State, Event> = Element<State, Event, 'form'>
export type Table<State, Event> = Element<State, Event, 'table'>
export type Tr<State, Event> = Element<State, Event, 'tr'>
export type Span<State, Event> = Element<State, Event, 'span'>
export type Button<State, Event> = Element<State, Event, 'button'>
export type B<State, Event> = Element<State, Event, 'b'>
export type I<State, Event> = Element<State, Event, 'i'>
export type Br<State, Event> = Element<State, Event, 'br'>
export type A<State, Event> = Element<State, Event, 'a'>
export type H2<State, Event> = Element<State, Event, 'h2'>
export type Nav<State, Event> = Element<State, Event, 'nav'>
export type Code<State, Event> = Element<State, Event, 'code'>
export type Label<State, Event> = Element<State, Event, 'label'>
export type Textarea<State, Event> = Element<State, Event, 'textarea'>
export type Input<State, Event> = Element<State, Event, 'input'>
export type Abbr<State, Event> = Element<State, Event, 'abbr'>
export type Address<State, Event> = Element<State, Event, 'address'>
export type Article<State, Event> = Element<State, Event, 'article'>
export type Aside<State, Event> = Element<State, Event, 'aside'>
export type Blockquote<State, Event> = Element<State, Event, 'blockquote'>
export type Cite<State, Event> = Element<State, Event, 'cite'>
export type Dd<State, Event> = Element<State, Event, 'dd'>
export type Details<State, Event> = Element<State, Event, 'details'>
export type Dl<State, Event> = Element<State, Event, 'dl'>
export type Dt<State, Event> = Element<State, Event, 'dt'>
export type Em<State, Event> = Element<State, Event, 'em'>
export type Fieldset<State, Event> = Element<State, Event, 'fieldset'>
export type Figcaption<State, Event> = Element<State, Event, 'figcaption'>
export type Figure<State, Event> = Element<State, Event, 'figure'>
export type Footer<State, Event> = Element<State, Event, 'footer'>
export type H1<State, Event> = Element<State, Event, 'h1'>
export type H3<State, Event> = Element<State, Event, 'h3'>
export type H4<State, Event> = Element<State, Event, 'h4'>
export type H5<State, Event> = Element<State, Event, 'h5'>
export type H6<State, Event> = Element<State, Event, 'h6'>
export type Header<State, Event> = Element<State, Event, 'header'>
export type Hr<State, Event> = Element<State, Event, 'hr'>
export type Img<State, Event> = Element<State, Event, 'img'>
export type Kbd<State, Event> = Element<State, Event, 'kbd'>
export type Main<State, Event> = Element<State, Event, 'main'>
export type Mark<State, Event> = Element<State, Event, 'mark'>
export type Ol<State, Event> = Element<State, Event, 'ol'>
export type Pre<State, Event> = Element<State, Event, 'pre'>
export type Q<State, Event> = Element<State, Event, 'q'>
export type S<State, Event> = Element<State, Event, 's'>
export type Small<State, Event> = Element<State, Event, 'small'>
export type Strong<State, Event> = Element<State, Event, 'strong'>
export type Sub<State, Event> = Element<State, Event, 'sub'>
export type Summary<State, Event> = Element<State, Event, 'summary'>
export type Sup<State, Event> = Element<State, Event, 'sup'>
export type Tbody<State, Event> = Element<State, Event, 'tbody'>
export type Td<State, Event> = Element<State, Event, 'td'>
export type Tfoot<State, Event> = Element<State, Event, 'tfoot'>
export type Th<State, Event> = Element<State, Event, 'th'>
export type Thead<State, Event> = Element<State, Event, 'thead'>
export type Time<State, Event> = Element<State, Event, 'time'>
export type U<State, Event> = Element<State, Event, 'u'>
