import {
  makeElement,
  makeVoidElement,
  type B,
  type Element,
  type Br,
  type I,
  type Div,
  type ElementOptions,
  type Li,
  type Option,
  type P,
  type Select,
  type Ul,
  type Form,
  type Section,
  type Table,
  type Tr,
  type Span,
  type Button,
  type A,
  type Code,
  type H2,
  type Input,
  type Label,
  type Nav,
  type Textarea,
  type Abbr,
  type Address,
  type Article,
  type Aside,
  type Blockquote,
  type Cite,
  type Dd,
  type Details,
  type Dl,
  type Dt,
  type Em,
  type Fieldset,
  type Figcaption,
  type Figure,
  type Footer,
  type H1,
  type H3,
  type H4,
  type H5,
  type H6,
  type Header,
  type Hr,
  type Img,
  type Kbd,
  type Main,
  type Mark,
  type Ol,
  type Pre,
  type Q,
  type S,
  type Small,
  type Strong,
  type Sub,
  type Summary,
  type Sup,
  type Tbody,
  type Td,
  type Tfoot,
  type Th,
  type Thead,
  type Time,
  type U,
} from './elems'
import {
  componentElem,
  type Component,
  type ComponentElement,
} from './components'
import { nodeGroup, view, type NodeGroup } from './views'
import type { NodeId } from './nodeid'
import type { Effect } from '../effects'
import type { Child } from './node'
import type { View } from './views'

export { attr, id, type Attr, type AttrArg, type Prop } from './attrs'
export { nodeId, type NodeId } from './nodeid'
export { text, type Child, type Node, type TextNode } from './node'
// Everything in `elems` is public: the two factories, `Element` itself, and
// one type alias per tag. A hand-written list here is a second copy of the
// alias list, and it had already drifted -- `Li` and 14 others were
// declared and not re-exported, so `ul(...)` was callable while its own
// return type was unreachable.
export * from './elems'
// Named rather than `export *`, because `events` also holds the decoder
// tables and the raw target shapes the decoders narrow with, which are its
// own business rather than an application's.
export {
  isModifiedClick,
  preventDefault,
  stopPropagation,
  stopPropagationAndPreventDefault,
  type ChangeData,
  type ContainerEventName,
  type ContainerHandlers,
  type ContainerListener,
  type ClickData,
  type Dimensions,
  type DocumentClickInfo,
  type EventActions,
  type EventName,
  type EventOptions,
  type EventResult,
  type Handlers,
  type KeyData,
  type KeyTarget,
  type Listener,
  type Navigation,
  type NavigationKind,
  type PointerData,
  type PointerSample,
  type PopStateInfo,
  type RawCustomEvent,
  type RawEvent,
  type RawFile,
  type RawMouseEvent,
  type RawPointerEvent,
  type ScrollData,
  type TextState,
  type TouchData,
  type TransferData,
} from './events'
export {
  _,
  fixedView,
  isNodeGroup,
  nodeGroup,
  view,
  type NodeGroup,
  type View,
} from './views'
export {
  handleNodeEvent,
  mapNodeEffects,
  mapNodeEvent,
  mapNodeState,
  type EffectMapper,
} from './mapnode'
export {
  component,
  componentElem,
  type Component,
  type ComponentElement,
} from './components'

/**
 * Something standing in for a child rather than being one: a memoized subtree
 * or a stateful component.
 */
export type ViewOrComponent<State, Event> =
  View<State, Event> | ComponentElement<State, Event>

/** What a `ul` or `ol` takes: items, or something that yields one. */
export type ListContent<State, Event> =
  Li<State, Event> | ViewOrComponent<State, Event>

/**
 * What may sit inside an inline element: text, other inline elements, or
 * something standing in for one.
 *
 * Note this union names `B` and `I` while `b` and `i` are the very builders
 * that accept it. That is only possible because content models live on the
 * parameter and not on the element: `B` is `Element<State, Event, 'b'>` and
 * says nothing about its children, so the union refers to a type that does not
 * refer back. Had `B` carried its children's type, this would be a cycle.
 */
// `Dt`, `Pre` and `Summary` are left out on purpose: they are not phrasing
// content, so none of them may sit inside a `p`.
export type PhrasingContent<State, Event> =
  | string
  | B<State, Event>
  | I<State, Event>
  | Br<State, Event>
  | A<State, Event>
  | Code<State, Event>
  | Label<State, Event>
  | Textarea<State, Event>
  | Input<State, Event>
  | Span<State, Event>
  | Select<State, Event>
  | Abbr<State, Event>
  | Cite<State, Event>
  | Em<State, Event>
  | Img<State, Event>
  | Kbd<State, Event>
  | Mark<State, Event>
  | Q<State, Event>
  | S<State, Event>
  | Small<State, Event>
  | Strong<State, Event>
  | Sub<State, Event>
  | Sup<State, Event>
  | Time<State, Event>
  | U<State, Event>
  // `svg` is phrasing content in HTML, which is what lets an icon sit in a
  // button. Named by tag so this stays a fact about HTML rather than a
  // dependency on whoever supplies the SVG builders.
  | Element<State, Event, 'svg'>
  | ViewOrComponent<State, Event>

/** What a `select` takes. */
export type SelectContent<State, Event> =
  Option<State, Event> | ViewOrComponent<State, Event>

/**
 * Element builders with `State` and `Event` pre-applied.
 *
 * Each name is one builder with three forms, told apart by its first argument:
 * `div()` or `div(...children)` for an element with no attributes, and
 * `div(...attrs)(...children)` with them. A void element like `br` takes only
 * attributes, since it never takes children.
 *
 * What each builder *accepts* is the only place content models live. The
 * elements they produce are all the same type, so nothing downstream — the
 * differ, the renderer, a tree walk — has to know which builder made what.
 */
export function makeDom<State, Event>() {
  type AnyChild = Child<State, Event>

  const functions = {
    // Permissive: anything, text included.
    div: makeElement<State, Event, AnyChild, Div<State, Event>>('div'),
    p: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      P<State, Event>
    >('p'),
    li: makeElement<State, Event, AnyChild, Li<State, Event>>('li'),
    a: makeElement<State, Event, AnyChild, A<State, Event>>('a'),
    h2: makeElement<State, Event, AnyChild, H2<State, Event>>('h2'),
    nav: makeElement<State, Event, AnyChild, Nav<State, Event>>('nav'),
    address: makeElement<State, Event, AnyChild, Address<State, Event>>(
      'address',
    ),
    article: makeElement<State, Event, AnyChild, Article<State, Event>>(
      'article',
    ),
    aside: makeElement<State, Event, AnyChild, Aside<State, Event>>('aside'),
    blockquote: makeElement<State, Event, AnyChild, Blockquote<State, Event>>(
      'blockquote',
    ),
    dd: makeElement<State, Event, AnyChild, Dd<State, Event>>('dd'),
    details: makeElement<State, Event, AnyChild, Details<State, Event>>(
      'details',
    ),
    dl: makeElement<State, Event, AnyChild, Dl<State, Event>>('dl'),
    fieldset: makeElement<State, Event, AnyChild, Fieldset<State, Event>>(
      'fieldset',
    ),
    figcaption: makeElement<State, Event, AnyChild, Figcaption<State, Event>>(
      'figcaption',
    ),
    figure: makeElement<State, Event, AnyChild, Figure<State, Event>>('figure'),
    footer: makeElement<State, Event, AnyChild, Footer<State, Event>>('footer'),
    h1: makeElement<State, Event, AnyChild, H1<State, Event>>('h1'),
    h3: makeElement<State, Event, AnyChild, H3<State, Event>>('h3'),
    h4: makeElement<State, Event, AnyChild, H4<State, Event>>('h4'),
    h5: makeElement<State, Event, AnyChild, H5<State, Event>>('h5'),
    h6: makeElement<State, Event, AnyChild, H6<State, Event>>('h6'),
    header: makeElement<State, Event, AnyChild, Header<State, Event>>('header'),
    main: makeElement<State, Event, AnyChild, Main<State, Event>>('main'),
    tbody: makeElement<State, Event, AnyChild, Tbody<State, Event>>('tbody'),
    td: makeElement<State, Event, AnyChild, Td<State, Event>>('td'),
    tfoot: makeElement<State, Event, AnyChild, Tfoot<State, Event>>('tfoot'),
    th: makeElement<State, Event, AnyChild, Th<State, Event>>('th'),
    thead: makeElement<State, Event, AnyChild, Thead<State, Event>>('thead'),
    section: makeElement<State, Event, AnyChild, Section<State, Event>>(
      'section',
    ),
    form: makeElement<State, Event, AnyChild, Form<State, Event>>('form'),
    table: makeElement<State, Event, AnyChild, Table<State, Event>>('table'),
    tr: makeElement<State, Event, AnyChild, Tr<State, Event>>('tr'),
    span: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Span<State, Event>
    >('span'),
    button: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Button<State, Event>
    >('button'),
    // Inline: text and other inline elements, not blocks.
    b: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      B<State, Event>
    >('b'),
    i: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      I<State, Event>
    >('i'),
    code: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Code<State, Event>
    >('code'),
    label: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Label<State, Event>
    >('label'),
    textarea: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Textarea<State, Event>
    >('textarea'),
    abbr: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Abbr<State, Event>
    >('abbr'),
    cite: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Cite<State, Event>
    >('cite'),
    dt: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Dt<State, Event>
    >('dt'),
    em: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Em<State, Event>
    >('em'),
    kbd: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Kbd<State, Event>
    >('kbd'),
    mark: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Mark<State, Event>
    >('mark'),
    pre: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Pre<State, Event>
    >('pre'),
    q: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Q<State, Event>
    >('q'),
    s: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      S<State, Event>
    >('s'),
    small: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Small<State, Event>
    >('small'),
    strong: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Strong<State, Event>
    >('strong'),
    sub: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Sub<State, Event>
    >('sub'),
    summary: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Summary<State, Event>
    >('summary'),
    sup: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Sup<State, Event>
    >('sup'),
    time: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      Time<State, Event>
    >('time'),
    u: makeElement<
      State,
      Event,
      PhrasingContent<State, Event>,
      U<State, Event>
    >('u'),

    // Narrow: items only, or something standing in for one. Note the absence
    // of `string` -- a list holds items, not loose text.
    ul: makeElement<State, Event, ListContent<State, Event>, Ul<State, Event>>(
      'ul',
    ),
    select: makeElement<
      State,
      Event,
      SelectContent<State, Event>,
      Select<State, Event>
    >('select'),
    ol: makeElement<State, Event, ListContent<State, Event>, Ol<State, Event>>(
      'ol',
    ),

    // Text only. Unlike the narrow unions above this one cannot be sidestepped
    // by a component, because there is no element it would be valid to yield
    // here -- which is why it is worth enforcing in the type at all.
    option: makeElement<State, Event, string, Option<State, Event>>('option'),

    // Void.
    br: makeVoidElement<State, Event, Br<State, Event>>('br'),
    input: makeVoidElement<State, Event, Input<State, Event>>('input'),
    hr: makeVoidElement<State, Event, Hr<State, Event>>('hr'),
    img: makeVoidElement<State, Event, Img<State, Event>>('img'),

    /**
     * An element the framework has no builder for -- a custom element, or a
     * tag from another namespace. There is no separate type for it: what comes
     * back is an ordinary `Element` with a string tag.
     *
     * The cost of having no distinct type is that it cannot go *directly*
     * where a narrow union is expected -- `ul(element('my-row')())` will not
     * compile, because `Element<…, string>` is not an `Li`. Wrap it in a view.
     */
    element: (tag: string, options?: ElementOptions) =>
      makeElement<State, Event, AnyChild, Element<State, Event, string>>(
        tag,
        options,
      ),

    /** `element` for a tag that takes no children. */
    voidElement: (tag: string, options?: ElementOptions) =>
      makeVoidElement<State, Event, Element<State, Event, string>>(
        tag,
        options,
      ),
  }

  return {
    ...functions,

    /** `nodeGroup`, with the type parameters already applied. */
    _: nodeGroup<State, Event>,

    /** `view`, with State and Event applied. `Params` stays open. */
    view<Params>(
      id: string | NodeId,
      nodes: (params: Params) => NodeGroup<State, Event> | Child<State, Event>,
    ): (params: Params) => View<State, Event> {
      return view<State, Params, Event>(id, nodes)
    },

    /**
     * `componentElem`, with the *parent's* type parameters applied. The
     * component's own three stay open, because they belong to whatever is
     * being mounted rather than to the tree mounting it.
     */
    componentElem<ComponentState, Params, ComponentEvent>(
      child: Component<ComponentState, Params, ComponentEvent>,
      id: NodeId,
      params?: Params,
      ...onEvent: readonly ((
        event: ComponentEvent,
      ) => Effect<State, Event, void>)[]
    ): ComponentElement<State, Event> {
      return componentElem(child, id, params, ...onEvent)
    },
  }
}
