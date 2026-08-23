import type { CustomElement } from '.'
import type { ComponentElement } from './components'
import type { NonVoidElement, VoidElement } from './elems'
import type { View } from './views'

/** Leaf graphics: everything that draws something and takes no children. */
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

/** Elements whose job is to hold other SVG content: grouping, and the reusable definitions `use`/`fill`/`clip-path` refer to by id. */
export type SvgContainerElement<State, Event> =
  | G<State, Event>
  | Defs<State, Event>
  | SvgSymbol<State, Event>
  | Marker<State, Event>
  | ClipPath<State, Event>
  | Mask<State, Event>
  | Pattern<State, Event>

/** Paint servers. Both take `stop` children and nothing else. */
export type SvgGradientElement<State, Event> =
  | LinearGradient<State, Event>
  | RadialGradient<State, Event>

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
  // The same three FlowContent admits, for the same reasons: views and
  // components compose SVG subtrees the way they compose HTML ones, and
  // CustomElement is what svgElement(tag) returns.
  | View<State, unknown, Event>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | ComponentElement<any, any, any, any, any>
  | CustomElement<State, Event>

/** Text and the two elements that can style or position a run of it. */
export type SvgTextContent<State, Event> =
  | string
  | Tspan<State, Event>
  | TextPath<State, Event>

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Circle<State, Event> extends VoidElement<
  State,
  Event,
  'svg/circle'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Ellipse<State, Event> extends VoidElement<
  State,
  Event,
  'svg/ellipse'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Image<State, Event> extends VoidElement<
  State,
  Event,
  'svg/image'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Line<State, Event> extends VoidElement<
  State,
  Event,
  'svg/line'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Polyline<State, Event> extends VoidElement<
  State,
  Event,
  'svg/polyline'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Polygon<State, Event> extends VoidElement<
  State,
  Event,
  'svg/polygon'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Path<State, Event> extends VoidElement<
  State,
  Event,
  'svg/path'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Rect<State, Event> extends VoidElement<
  State,
  Event,
  'svg/rect'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Use<State, Event> extends VoidElement<
  State,
  Event,
  'svg/use'
> {}

/** A gradient stop. Void, like the shapes -- `stop(['offset', '0'], ['stop-color', 'red'])`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Stop<State, Event> extends VoidElement<
  State,
  Event,
  'svg/stop'
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Svg<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/svg',
  SvgContent<State, Event>
> {}

/** Grouping. The element `transform`, shared `fill`/`stroke` and one-click-target hit areas all hang off this. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface G<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/g',
  SvgContent<State, Event>
> {}

/** Holds definitions that render only where something references them by id. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Defs<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/defs',
  SvgContent<State, Event>
> {}

/**
 * Named `SvgSymbol` because `Symbol` is a global. The builder is still `symbol`.
 * Pairs with `use`: a symbol renders nothing until a `use` references it.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SvgSymbol<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/symbol',
  SvgContent<State, Event>
> {}

/** Arrowheads and other per-vertex decorations, referenced by `marker-start`/`marker-mid`/`marker-end`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Marker<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/marker',
  SvgContent<State, Event>
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ClipPath<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/clipPath',
  SvgContent<State, Event>
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Mask<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/mask',
  SvgContent<State, Event>
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Pattern<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/pattern',
  SvgContent<State, Event>
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LinearGradient<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/linearGradient',
  Stop<State, Event>
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RadialGradient<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/radialGradient',
  Stop<State, Event>
> {}

/** Named `SvgText` because `Text` is a global DOM interface. The builder is still `text`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SvgText<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/text',
  SvgTextContent<State, Event>
> {}

/** A styled or repositioned run inside `text`. SVG has no line wrapping; a stack of `tspan`s with `x`/`dy` is how multi-line labels are done. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Tspan<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/tspan',
  SvgTextContent<State, Event>
> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TextPath<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/textPath',
  SvgTextContent<State, Event>
> {}

/**
 * Named `SvgTitle` to leave `Title` free for the HTML element. The builder is
 * `title`. This is SVG's accessible name -- browsers also show it as a
 * tooltip, and it must be the first child of what it names.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SvgTitle<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/title',
  string
> {}

/** The longer accessible description, paired with `title`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Desc<State, Event> extends NonVoidElement<
  State,
  Event,
  'svg/desc',
  string
> {}
