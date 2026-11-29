/**
 * SVG elements for ctrl-fx.
 *
 * Kept out of `ctrl-fx/dom` because `makeDom` builds every one of its entries
 * eagerly -- every builder is constructed up front -- so there is
 * nothing for a bundler to shake, and an app that never draws anything would
 * still pay to construct these.
 *
 * It is an ordinary consumer of `ctrl-fx/dom`: it calls the same two element
 * factories any application can, and gets its namespace handling from the
 * framework rather than from a special case inside it. If something here needs
 * an API the framework doesn't expose, that is a gap in the framework, not a
 * reason to reach into its internals.
 */
import {
  makeElement,
  makeVoidElement,
  type Child,
  type Element,
  type ElementOptions,
  type ViewOrComponent,
} from '../dom/index'

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/**
 * `namespace` is what makes the renderer use `createElementNS`, which both
 * puts the element in the SVG namespace and preserves the case of names like
 * `linearGradient`.
 */
const SVG: ElementOptions = { namespace: SVG_NAMESPACE }

// --- tags -------------------------------------------------------------------
//
// The content models below are unions of tag names rather than of element
// interfaces. An element is `Element<State, Event, Tag>` and says nothing
// about its children, so a model can name a tag without the type it names
// referring back -- the same property that lets `PhrasingContent` mention `B`
// while `b` is the builder accepting it.

/** Draws, and takes no children. */
export type SvgGraphicTag =
  | 'circle'
  | 'ellipse'
  | 'image'
  | 'line'
  | 'polyline'
  | 'polygon'
  | 'path'
  | 'rect'
  | 'use'

/** Groups other content, and takes the same children `svg` does. */
export type SvgContainerTag =
  'g' | 'defs' | 'symbol' | 'marker' | 'clipPath' | 'mask' | 'pattern'

/** A paint server. Takes `stop` children and nothing else. */
export type SvgGradientTag = 'linearGradient' | 'radialGradient'

/** Every tag that may appear inside `svg` or a container. */
export type SvgContentTag =
  | SvgGraphicTag
  | SvgContainerTag
  | SvgGradientTag
  | 'svg'
  | 'text'
  | 'title'
  | 'desc'

// --- element aliases --------------------------------------------------------
//
// Tag-literal aliases, as in `dom/elems.ts`. Strictly only the ones a narrow
// accepts-union names have to exist -- `Stop`, `Tspan`, `TextPath` -- but the
// rest are declared so application code can name what it builds.

export type Circle<State, Event> = Element<State, Event, 'circle'>
export type Ellipse<State, Event> = Element<State, Event, 'ellipse'>
export type Image<State, Event> = Element<State, Event, 'image'>
export type Line<State, Event> = Element<State, Event, 'line'>
export type Polyline<State, Event> = Element<State, Event, 'polyline'>
export type Polygon<State, Event> = Element<State, Event, 'polygon'>
export type Path<State, Event> = Element<State, Event, 'path'>
export type Rect<State, Event> = Element<State, Event, 'rect'>
export type Use<State, Event> = Element<State, Event, 'use'>

/** A gradient stop. Takes no children -- `stop(['offset', '0'], ['stop-color', 'red'])`. */
export type Stop<State, Event> = Element<State, Event, 'stop'>

export type Svg<State, Event> = Element<State, Event, 'svg'>
/** Grouping. The element `transform`, shared `fill`/`stroke` and one-click-target hit areas all hang off this. */
export type G<State, Event> = Element<State, Event, 'g'>
/** Holds definitions that render only where something references them by id. */
export type Defs<State, Event> = Element<State, Event, 'defs'>
/**
 * Named `SvgSymbol` because `Symbol` is a global. The builder is still `symbol`.
 * Pairs with `use`: a symbol renders nothing until a `use` references it.
 */
export type SvgSymbol<State, Event> = Element<State, Event, 'symbol'>
/** Arrowheads and other per-vertex decorations, referenced by `marker-start`/`marker-mid`/`marker-end`. */
export type Marker<State, Event> = Element<State, Event, 'marker'>
export type ClipPath<State, Event> = Element<State, Event, 'clipPath'>
export type Mask<State, Event> = Element<State, Event, 'mask'>
export type Pattern<State, Event> = Element<State, Event, 'pattern'>

export type LinearGradient<State, Event> = Element<
  State,
  Event,
  'linearGradient'
>
export type RadialGradient<State, Event> = Element<
  State,
  Event,
  'radialGradient'
>

/** Named `SvgText` because `Text` is a global DOM interface. The builder is still `text`. */
export type SvgText<State, Event> = Element<State, Event, 'text'>
/** A styled or repositioned run inside `text`. SVG has no line wrapping; a stack of `tspan`s with `x`/`dy` is how multi-line labels are done. */
export type Tspan<State, Event> = Element<State, Event, 'tspan'>
export type TextPath<State, Event> = Element<State, Event, 'textPath'>

/**
 * Named `SvgTitle` to leave `Title` free for the HTML element. The builder is
 * `title`. This is SVG's accessible name -- browsers also show it as a
 * tooltip, and it must be the first child of what it names.
 */
export type SvgTitle<State, Event> = Element<State, Event, 'title'>
/** The longer accessible description, paired with `title`. */
export type Desc<State, Event> = Element<State, Event, 'desc'>

export type SvgGraphicElement<State, Event> = Element<
  State,
  Event,
  SvgGraphicTag
>
export type SvgContainerElement<State, Event> = Element<
  State,
  Event,
  SvgContainerTag
>
export type SvgGradientElement<State, Event> = Element<
  State,
  Event,
  SvgGradientTag
>

// --- content models ---------------------------------------------------------

/** Text and the two elements that can style or position a run of it. */
export type SvgTextContent<State, Event> =
  | string
  | Tspan<State, Event>
  | TextPath<State, Event>
  | ViewOrComponent<State, Event>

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
  Element<State, Event, SvgContentTag> | ViewOrComponent<State, Event>

// --- builders ---------------------------------------------------------------

/**
 * Returns every SVG builder with `State` and `Event` pre-applied, mirroring
 * `makeDom`. Each name that takes children also has a `_` form (children, no
 * attrs) and a `__` form (attrs, no children).
 *
 * ```ts
 * const { svg, circle } = makeSvgDom<State, Event>()
 * svg(['viewBox', '0 0 100 100'])(circle(['r', '40']))
 * ```
 */
export function makeSvgDom<State, Event>() {
  type Content = SvgContent<State, Event>
  type TextContent = SvgTextContent<State, Event>

  const container = <Tag extends SvgContentTag>(tag: Tag) =>
    makeElement<State, Event, Content, Element<State, Event, Tag>>(tag, SVG)

  const graphic = <Tag extends SvgGraphicTag | 'stop'>(tag: Tag) =>
    makeVoidElement<State, Event, Element<State, Event, Tag>>(tag, SVG)

  const functions = {
    svg: container('svg'),

    circle: graphic('circle'),
    ellipse: graphic('ellipse'),
    image: graphic('image'),
    line: graphic('line'),
    polyline: graphic('polyline'),
    polygon: graphic('polygon'),
    path: graphic('path'),
    rect: graphic('rect'),
    use: graphic('use'),
    stop: graphic('stop'),

    g: container('g'),
    defs: container('defs'),
    symbol: container('symbol'),
    marker: container('marker'),
    clipPath: container('clipPath'),
    mask: container('mask'),
    pattern: container('pattern'),

    linearGradient: makeElement<
      State,
      Event,
      Stop<State, Event> | ViewOrComponent<State, Event>,
      LinearGradient<State, Event>
    >('linearGradient', SVG),
    radialGradient: makeElement<
      State,
      Event,
      Stop<State, Event> | ViewOrComponent<State, Event>,
      RadialGradient<State, Event>
    >('radialGradient', SVG),

    text: makeElement<State, Event, TextContent, SvgText<State, Event>>(
      'text',
      SVG,
    ),
    tspan: makeElement<State, Event, TextContent, Tspan<State, Event>>(
      'tspan',
      SVG,
    ),
    textPath: makeElement<State, Event, TextContent, TextPath<State, Event>>(
      'textPath',
      SVG,
    ),

    title: makeElement<State, Event, string, SvgTitle<State, Event>>(
      'title',
      SVG,
    ),
    desc: makeElement<State, Event, string, Desc<State, Event>>('desc', SVG),

    /**
     * An SVG tag with no typed builder -- filter primitives (`feGaussianBlur`
     * and friends), `animate`, and `foreignObject`, whose HTML children
     * correctly return to the HTML namespace because they carry none of their
     * own.
     *
     * Children are `Child`, not `SvgContent`: an untyped escape hatch cannot
     * know its own content model, and `foreignObject`'s children really are
     * HTML.
     *
     * The result is typed as a content-model member so it still nests inside a
     * container, which an arbitrary `Element<State, Event, string>` could not
     * do without widening `SvgContent` to admit any element at all -- a `div`
     * inside a `g` included.
     */
    svgElement: (tag: string) =>
      makeElement<
        State,
        Event,
        Child<State, Event>,
        Element<State, Event, SvgContentTag>
      >(tag as SvgContentTag, SVG),
  }

  return functions
}
