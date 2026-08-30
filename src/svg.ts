import {
  makeNonVoidElement,
  makeVoidElement,
  type AttrArg,
  type ComponentElement,
  type CustomElement,
  type ElementOptions,
  type NonVoidElement,
  type Node,
  type View,
  type VoidElement,
} from './dom'

/**
 * SVG elements for ctrl-fx.
 *
 * A separate entry point (`ctrl-fx/svg`), not part of `ctrl-fx/dom`: `makeDom`
 * builds every one of its ~194 entries eagerly -- the `_` shorthands are
 * invoked at construction -- so there is nothing for a bundler to shake, and
 * an app that never draws anything would still pay to construct these.
 *
 * It is also an ordinary consumer of `ctrl-fx/dom`. It imports the same two
 * element factories any application can, and gets its namespace handling from
 * the framework rather than from a special case inside it -- enforced by an
 * eslint rule, since the value of that is entirely in it staying true. If
 * something here needs an API the framework doesn't expose, that is a gap in
 * the framework, not a reason to reach into its internals.
 */

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/**
 * `custom` is what makes an SVG element acceptable inside `div`, `span`,
 * `button` and the rest: ctrl-fx's content models admit branded third-party
 * elements and nothing else, so an unbranded element would be rejected
 * everywhere. `namespace` is what makes the renderer use createElementNS,
 * which both puts the element in the SVG namespace and preserves the case of
 * names like `linearGradient`.
 */
const SVG: ElementOptions = { namespace: SVG_NAMESPACE, custom: true }

/**
 * The brand ctrl-fx's content models look for. Every element type below
 * extends it as well as its element shape -- an intersection would read more
 * neatly, but these types reference each other through `SvgContent`, and only
 * interfaces may be mutually recursive.
 */
interface Custom {
  readonly custom: true
}

// --- Leaf graphics: everything that draws and takes no children -------------

export interface Circle<State, Event>
  extends VoidElement<State, Event, 'circle'>, Custom {}
export interface Ellipse<State, Event>
  extends VoidElement<State, Event, 'ellipse'>, Custom {}
export interface Image<State, Event>
  extends VoidElement<State, Event, 'image'>, Custom {}
export interface Line<State, Event>
  extends VoidElement<State, Event, 'line'>, Custom {}
export interface Polyline<State, Event>
  extends VoidElement<State, Event, 'polyline'>, Custom {}
export interface Polygon<State, Event>
  extends VoidElement<State, Event, 'polygon'>, Custom {}
export interface Path<State, Event>
  extends VoidElement<State, Event, 'path'>, Custom {}
export interface Rect<State, Event>
  extends VoidElement<State, Event, 'rect'>, Custom {}
export interface Use<State, Event>
  extends VoidElement<State, Event, 'use'>, Custom {}

export type SvgGraphicElement<State, Event> =
  | Circle<State, Event>
  | Ellipse<State, Event>
  | Image<State, Event>
  | Line<State, Event>
  | Polyline<State, Event>
  | Polygon<State, Event>
  | Path<State, Event>
  | Rect<State, Event>
  | Use<State, Event>

/** A gradient stop. Void, like the shapes -- `stop(['offset', '0'], ['stop-color', 'red'])`. */
export interface Stop<State, Event>
  extends VoidElement<State, Event, 'stop'>, Custom {}

// --- Containers -------------------------------------------------------------

export interface Svg<State, Event>
  extends
    NonVoidElement<State, Event, 'svg', SvgContent<State, Event>>,
    Custom {}
/** Grouping. The element `transform`, shared `fill`/`stroke` and one-click-target hit areas all hang off this. */
export interface G<State, Event>
  extends NonVoidElement<State, Event, 'g', SvgContent<State, Event>>, Custom {}
/** Holds definitions that render only where something references them by id. */
export interface Defs<State, Event>
  extends
    NonVoidElement<State, Event, 'defs', SvgContent<State, Event>>,
    Custom {}
/**
 * Named `SvgSymbol` because `Symbol` is a global. The builder is still `symbol`.
 * Pairs with `use`: a symbol renders nothing until a `use` references it.
 */
export interface SvgSymbol<State, Event>
  extends
    NonVoidElement<State, Event, 'symbol', SvgContent<State, Event>>,
    Custom {}
/** Arrowheads and other per-vertex decorations, referenced by `marker-start`/`marker-mid`/`marker-end`. */
export interface Marker<State, Event>
  extends
    NonVoidElement<State, Event, 'marker', SvgContent<State, Event>>,
    Custom {}
export interface ClipPath<State, Event>
  extends
    NonVoidElement<State, Event, 'clipPath', SvgContent<State, Event>>,
    Custom {}
export interface Mask<State, Event>
  extends
    NonVoidElement<State, Event, 'mask', SvgContent<State, Event>>,
    Custom {}
export interface Pattern<State, Event>
  extends
    NonVoidElement<State, Event, 'pattern', SvgContent<State, Event>>,
    Custom {}

export type SvgContainerElement<State, Event> =
  | G<State, Event>
  | Defs<State, Event>
  | SvgSymbol<State, Event>
  | Marker<State, Event>
  | ClipPath<State, Event>
  | Mask<State, Event>
  | Pattern<State, Event>

// --- Paint servers ----------------------------------------------------------

export interface LinearGradient<State, Event>
  extends
    NonVoidElement<State, Event, 'linearGradient', Stop<State, Event>>,
    Custom {}
export interface RadialGradient<State, Event>
  extends
    NonVoidElement<State, Event, 'radialGradient', Stop<State, Event>>,
    Custom {}

export type SvgGradientElement<State, Event> =
  | LinearGradient<State, Event>
  | RadialGradient<State, Event>

// --- Text -------------------------------------------------------------------

/** Named `SvgText` because `Text` is a global DOM interface. The builder is still `text`. */
export interface SvgText<State, Event>
  extends
    NonVoidElement<State, Event, 'text', SvgTextContent<State, Event>>,
    Custom {}
/** A styled or repositioned run inside `text`. SVG has no line wrapping; a stack of `tspan`s with `x`/`dy` is how multi-line labels are done. */
export interface Tspan<State, Event>
  extends
    NonVoidElement<State, Event, 'tspan', SvgTextContent<State, Event>>,
    Custom {}
export interface TextPath<State, Event>
  extends
    NonVoidElement<State, Event, 'textPath', SvgTextContent<State, Event>>,
    Custom {}

/** Text and the two elements that can style or position a run of it. */
export type SvgTextContent<State, Event> =
  | string
  | Tspan<State, Event>
  | TextPath<State, Event>

// --- Accessible name and description ----------------------------------------

/**
 * Named `SvgTitle` to leave `Title` free for the HTML element. The builder is
 * `title`. This is SVG's accessible name -- browsers also show it as a
 * tooltip, and it must be the first child of what it names.
 */
export interface SvgTitle<State, Event>
  extends NonVoidElement<State, Event, 'title', string>, Custom {}
/** The longer accessible description, paired with `title`. */
export interface Desc<State, Event>
  extends NonVoidElement<State, Event, 'desc', string>, Custom {}

// --- Content model ----------------------------------------------------------

/**
 * What may appear inside `svg` and inside every container element.
 *
 * Deliberately one flat union rather than a faithful per-element content
 * model. SVG's real rules are largely about which references resolve (a
 * gradient is only a paint server once something's `fill` names it), which no
 * child-type check can express -- so a strict model would cost a lot of type
 * noise to catch very little. The two exceptions are `SvgTextContent` and the
 * gradients' `Stop`, which are narrow because those are the ones people
 * actually get wrong.
 */
export type SvgContent<State, Event> =
  | SvgGraphicElement<State, Event>
  | SvgContainerElement<State, Event>
  | SvgGradientElement<State, Event>
  | Svg<State, Event>
  | SvgText<State, Event>
  | SvgTitle<State, Event>
  | Desc<State, Event>
  // Views and components compose SVG subtrees the way they compose HTML ones,
  // and CustomElement is what svgElement(tag) returns.
  | View<State, unknown, Event>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | ComponentElement<any, any, any, any, any>
  | CustomElement<State, Event>

// --- Builders ---------------------------------------------------------------

/**
 * Returns every SVG builder with `State` and `Event` pre-applied, mirroring
 * `makeDom` from ctrl-fx. Each name also has a `_` form (children, no attrs)
 * and a `__` form (attrs, no children).
 *
 * ```ts
 * const { svg, circle } = makeSvgDom<State, Event>()
 * svg(['viewBox', '0 0 100 100'])(circle(['r', '40']))
 * ```
 */
export function makeSvgDom<State, Event>() {
  const functions = {
    svg: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      Svg<State, Event>
    >('svg', SVG),

    circle: makeVoidElement<State, Event, Circle<State, Event>>('circle', SVG),
    ellipse: makeVoidElement<State, Event, Ellipse<State, Event>>(
      'ellipse',
      SVG,
    ),
    image: makeVoidElement<State, Event, Image<State, Event>>('image', SVG),
    line: makeVoidElement<State, Event, Line<State, Event>>('line', SVG),
    polyline: makeVoidElement<State, Event, Polyline<State, Event>>(
      'polyline',
      SVG,
    ),
    polygon: makeVoidElement<State, Event, Polygon<State, Event>>(
      'polygon',
      SVG,
    ),
    path: makeVoidElement<State, Event, Path<State, Event>>('path', SVG),
    rect: makeVoidElement<State, Event, Rect<State, Event>>('rect', SVG),
    use: makeVoidElement<State, Event, Use<State, Event>>('use', SVG),
    stop: makeVoidElement<State, Event, Stop<State, Event>>('stop', SVG),

    g: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      G<State, Event>
    >('g', SVG),
    defs: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      Defs<State, Event>
    >('defs', SVG),
    symbol: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      SvgSymbol<State, Event>
    >('symbol', SVG),
    marker: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      Marker<State, Event>
    >('marker', SVG),
    clipPath: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      ClipPath<State, Event>
    >('clipPath', SVG),
    mask: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      Mask<State, Event>
    >('mask', SVG),
    pattern: makeNonVoidElement<
      State,
      Event,
      SvgContent<State, Event>,
      Pattern<State, Event>
    >('pattern', SVG),

    linearGradient: makeNonVoidElement<
      State,
      Event,
      Stop<State, Event>,
      LinearGradient<State, Event>
    >('linearGradient', SVG),
    radialGradient: makeNonVoidElement<
      State,
      Event,
      Stop<State, Event>,
      RadialGradient<State, Event>
    >('radialGradient', SVG),

    text: makeNonVoidElement<
      State,
      Event,
      SvgTextContent<State, Event>,
      SvgText<State, Event>
    >('text', SVG),
    tspan: makeNonVoidElement<
      State,
      Event,
      SvgTextContent<State, Event>,
      Tspan<State, Event>
    >('tspan', SVG),
    textPath: makeNonVoidElement<
      State,
      Event,
      SvgTextContent<State, Event>,
      TextPath<State, Event>
    >('textPath', SVG),

    title: makeNonVoidElement<State, Event, string, SvgTitle<State, Event>>(
      'title',
      SVG,
    ),
    desc: makeNonVoidElement<State, Event, string, Desc<State, Event>>(
      'desc',
      SVG,
    ),

    /**
     * An SVG tag with no typed builder -- filter primitives (`feGaussianBlur`
     * and friends), `animate`, and `foreignObject`, whose HTML children
     * correctly return to the HTML namespace because they carry none of their
     * own.
     *
     * Children are `Node`, not `SvgContent`: an untyped escape hatch cannot
     * know its own content model, and `foreignObject`'s children really are
     * HTML. They carry no namespace of their own, which is exactly the one
     * they want.
     *
     * ctrl-fx's own `element(tag, { namespace: SVG_NAMESPACE })` is the same
     * thing; this just saves passing the namespace every time.
     */
    svgElement: (tag: string) =>
      makeNonVoidElement<
        State,
        Event,
        Node<State, Event>,
        CustomElement<State, Event>
      >(tag, SVG),
  }

  return {
    ...functions,

    svg_: functions.svg(),
    svg__: (...attrs: AttrArg[]) => functions.svg(...attrs)(),
    g_: functions.g(),
    g__: (...attrs: AttrArg[]) => functions.g(...attrs)(),
    defs_: functions.defs(),
    defs__: (...attrs: AttrArg[]) => functions.defs(...attrs)(),
    symbol_: functions.symbol(),
    symbol__: (...attrs: AttrArg[]) => functions.symbol(...attrs)(),
    marker_: functions.marker(),
    marker__: (...attrs: AttrArg[]) => functions.marker(...attrs)(),
    clipPath_: functions.clipPath(),
    clipPath__: (...attrs: AttrArg[]) => functions.clipPath(...attrs)(),
    mask_: functions.mask(),
    mask__: (...attrs: AttrArg[]) => functions.mask(...attrs)(),
    pattern_: functions.pattern(),
    pattern__: (...attrs: AttrArg[]) => functions.pattern(...attrs)(),
    linearGradient_: functions.linearGradient(),
    linearGradient__: (...attrs: AttrArg[]) =>
      functions.linearGradient(...attrs)(),
    radialGradient_: functions.radialGradient(),
    radialGradient__: (...attrs: AttrArg[]) =>
      functions.radialGradient(...attrs)(),
    text_: functions.text(),
    text__: (...attrs: AttrArg[]) => functions.text(...attrs)(),
    tspan_: functions.tspan(),
    tspan__: (...attrs: AttrArg[]) => functions.tspan(...attrs)(),
    textPath_: functions.textPath(),
    textPath__: (...attrs: AttrArg[]) => functions.textPath(...attrs)(),
    title_: functions.title(),
    title__: (...attrs: AttrArg[]) => functions.title(...attrs)(),
    desc_: functions.desc(),
    desc__: (...attrs: AttrArg[]) => functions.desc(...attrs)(),
  }
}
