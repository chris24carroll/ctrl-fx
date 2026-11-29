import type { Effect } from '../effects'
import { async } from '../effects/control'
import { savedScrollFrom, type ScrollPosition } from '../effects/scroll'
import {
  internalLocationFromLocation,
  locationFromRaw,
  type InternalLocation,
  type RawLocation,
} from '../utils/url/location'

/** Passed through to `addEventListener`. */
export type EventOptions = {
  readonly capture?: boolean
  readonly passive?: boolean
}

/** What a handler may ask the runtime to do with the native event. */
export type EventActions = {
  readonly preventDefault?: boolean
  readonly stopPropagation?: boolean
}

export type EventResult = EventActions | void

/**
 * Tags `effect` with a request to call `event.preventDefault()`.
 *
 * `effect` is dispatched without being waited on, because the runtime applies
 * the actions once the handler's effect completes. A slow effect would
 * otherwise have its `preventDefault` arrive after the browser had already
 * followed the link.
 */
export function preventDefault<State, Event>(
  effect: Effect<State, Event, void>,
): Effect<State, Event, EventActions> {
  return async(effect, 0).as({ preventDefault: true })
}

/** `preventDefault`, for `event.stopPropagation()`. */
export function stopPropagation<State, Event>(
  effect: Effect<State, Event, void>,
): Effect<State, Event, EventActions> {
  return async(effect, 0).as({ stopPropagation: true })
}

/** `preventDefault`, for both actions at once. */
export function stopPropagationAndPreventDefault<State, Event>(
  effect: Effect<State, Event, void>,
): Effect<State, Event, EventActions> {
  return async(effect, 0).as({ stopPropagation: true, preventDefault: true })
}

// --- the raw event ----------------------------------------------------------

/**
 * A structural mirror of the DOM's `Event`.
 *
 * Deliberately not `lib.dom`'s. Nothing here depends on a real DOM, so a test
 * double can hand a decoder a plain object literal, and the framework's public
 * types stay independent of the platform's. The mirror is a *subset* of the
 * real interface — every member below matches `Event`'s, the deprecated ones
 * (`returnValue`, `srcElement`, `cancelBubble`) are left out, and the phase
 * constants with them. A real `Event` is therefore assignable to this; the
 * reverse is not, which is the direction that matters.
 *
 * `target` and `currentTarget` are `unknown` rather than an invented
 * `EventTarget`: a decoder that wants the element has to narrow, and inventing
 * a shim for the whole node tree to avoid one cast would not be a trade worth
 * making.
 */
export type RawEvent = {
  readonly type: string
  readonly target: unknown
  readonly currentTarget: unknown
  readonly eventPhase: number
  readonly bubbles: boolean
  readonly cancelable: boolean
  readonly composed: boolean
  readonly defaultPrevented: boolean
  readonly isTrusted: boolean
  readonly timeStamp: number
  composedPath(): readonly unknown[]
  preventDefault(): void
  stopPropagation(): void
  stopImmediatePropagation(): void
}

/**
 * A structural mirror of `CustomEvent` — what a web component dispatches.
 *
 * `Detail` defaults to `any`, as the real one does. The value crossed a
 * boundary the type system cannot see across, so this is the same situation as
 * parsing JSON: if the component emits something other than what the
 * integration expects, it is a runtime error either way. What `any` decides is
 * only whether the author is *made* to check.
 *
 * Both alternatives stay available, and the choice belongs to whoever writes
 * the integration:
 *
 * - `RawCustomEvent<Shape>` asserts the shape without checking it.
 * - `RawCustomEvent<unknown>` forces the decoder to narrow, which buys a clear
 *   failure at the boundary instead of a confusing one somewhere downstream.
 *   Worth it for a component you do not control.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RawCustomEvent<Detail = any> = RawEvent & {
  readonly detail: Detail
}

// --- payloads ---------------------------------------------------------------

/** A text field's contents and cursor, read at the moment the event fired. */
export type TextState = {
  readonly value: string
  readonly selectionStart: number
  readonly selectionEnd: number
}

/**
 * What a key was typed into: 'field' for a text-entry element (an input of a
 * text-like type, a textarea, a select or anything editable), where the key
 * is text; 'control' for a button, link or the like, where Enter and Space
 * press it; 'other' for anything else, including the page itself. An app with
 * shortcuts uses it to leave alone the keys that are not its own.
 */
export type KeyTarget = 'field' | 'control' | 'other'

export type KeyData = {
  readonly key: string
  readonly code: string
  readonly shiftKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
  readonly target: KeyTarget
}

/**
 * What a click carries beyond the fact of it: the button, and the modifier
 * keys held. A handler that opens a link in a new tab for a ctrl-click needs
 * these to tell that click from a plain one.
 */
export type ClickData = {
  /** `0` for the primary button. A secondary click fires `auxclick`, not `click`. */
  readonly button: number
  readonly shiftKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
  /** Whether a handler that ran earlier already cancelled the browser's default. */
  readonly defaultPrevented: boolean
}

/**
 * Whether the browser would do something other than follow a link in place for
 * this click: a new tab, a new window, a download. A plain click is neither
 * modified nor a non-primary button.
 */
export const isModifiedClick = (click: ClickData): boolean =>
  click.button !== 0 ||
  click.shiftKey ||
  click.ctrlKey ||
  click.altKey ||
  click.metaKey

/**
 * A file chosen in a file input.
 *
 * A structural mirror, as `RawEvent` is: the members needed to read the
 * contents, and nothing that would pull `lib.dom` into the public surface. A
 * real `File` is assignable to this, which is the direction that matters.
 *
 * Passing one to something that names the platform's own type -- the
 * `ImageBitmapSource` of `createImageBitmap`, or `FormData.append` -- needs a
 * cast at that call. Those parameters are nominal, so no mirror would satisfy
 * them.
 */
export type RawFile = {
  readonly name: string
  readonly type: string
  readonly size: number
  readonly lastModified: number
  arrayBuffer(): Promise<ArrayBuffer>
  text(): Promise<string>
}

/**
 * What a drag over, a drop or a paste carries: the files (empty while a drag is
 * still over -- the platform keeps them back until the drop), whether the drag
 * is carrying any, and what kind of thing the event came to.
 */
export type TransferData = {
  readonly files: readonly RawFile[]
  readonly hasFiles: boolean
  readonly target: KeyTarget
}

/** Mirrors the `DataTransfer` of a drag, or the clipboard of a paste. */
export type RawDataTransfer = {
  readonly files?: ArrayLike<RawFile> | null
  readonly types?: ArrayLike<string> | null
}

/** Mirrors `DragEvent` and `ClipboardEvent`, to the extent a handler needs them. */
export type RawTransferEvent = RawEvent & {
  readonly dataTransfer?: RawDataTransfer | null
  readonly clipboardData?: RawDataTransfer | null
}

/** An element's scroll offset, read at the moment the event fired. */
export type ScrollData = {
  readonly scrollTop: number
  readonly scrollLeft: number
}

export type ChangeData = {
  readonly value: string
  readonly checked: boolean
  /**
   * The files chosen, for a file input. Empty for every other control, which
   * is also what a file input reports before anything is picked.
   */
  readonly files: readonly RawFile[]
}

/**
 * One finger's position. Also the shape read off a native `Touch`, which
 * carries these four among many more -- a separate raw mirror would be the
 * same four fields twice.
 */
export type TouchData = {
  readonly clientX: number
  readonly clientY: number
  readonly pageX: number
  readonly pageY: number
  /**
   * Whether the content under the finger can still scroll sideways, to the
   * left (it is scrolled away from its left end) or to the right (there is
   * more to its right). Read only on `touchstart`, where a gesture is told
   * from a scroll; absent elsewhere.
   */
  readonly scrollsSideways?: { readonly left: boolean; readonly right: boolean }
}

// --- the event table --------------------------------------------------------

/** Mirrors `KeyboardEvent`, to the extent a handler needs it. */
export type RawKeyboardEvent = RawEvent & {
  readonly key: string
  readonly code: string
  readonly shiftKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
}

/**
 * The part of a form control a decoder reads.
 *
 * An event's `target` is `unknown`, so getting a value out of one is an
 * assertion. Naming the shape puts that assertion in one place rather than at
 * every decoder that needs it.
 */
export type RawFormTarget = {
  readonly value: string
  readonly checked: boolean
  readonly selectionStart: number | null
  readonly selectionEnd: number | null
  /** `null` on a file input with nothing picked, absent on every other control. */
  readonly files?: ArrayLike<RawFile> | null
}

const formTarget = (event: RawEvent): RawFormTarget =>
  event.target as RawFormTarget

/**
 * The part of a scrolled element a decoder reads.
 *
 * A scroll event carries no offset -- it is on the element, as a `resize`
 * carries no dimensions. Named here for the same reason as `RawFormTarget`:
 * the assertion belongs in one place.
 */
export type RawScrollTarget = {
  readonly scrollTop: number
  readonly scrollLeft: number
}

/**
 * Zeroes for a target that reports no offset, rather than `undefined`
 * reaching a handler that was promised two numbers.
 */
const scrollTarget = (event: RawEvent): ScrollData => {
  const target = event.target as RawScrollTarget | null
  return {
    scrollTop: target?.scrollTop ?? 0,
    scrollLeft: target?.scrollLeft ?? 0,
  }
}

/**
 * Copies a file list into a plain array, as `touchData` does for touches: a
 * `FileList` is array-like rather than an array, and live, so a handler that
 * keeps the payload needs its own array.
 */
const fileList = (target: RawFormTarget): readonly RawFile[] =>
  target.files ? Array.from(target.files) : []

/** The parts of an element a key's target is classified by. */
export type RawKeyTarget = {
  readonly tagName?: string
  readonly isContentEditable?: boolean
  readonly type?: string
}

const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'radio',
  'submit',
  'reset',
  'image',
  'file',
  'range',
  'color',
])

const keyTarget = (event: RawEvent): KeyTarget => {
  const target = event.target as RawKeyTarget | null
  if (typeof target !== 'object' || target === null) return 'other'
  const tag = target.tagName?.toLowerCase()
  if (target.isContentEditable === true) return 'field'
  if (tag === 'textarea' || tag === 'select') return 'field'
  if (tag === 'input')
    return NON_TEXT_INPUTS.has((target.type ?? 'text').toLowerCase())
      ? 'control'
      : 'field'
  if (tag === 'button' || tag === 'a' || tag === 'summary') return 'control'
  return 'other'
}

const transferData = (event: RawTransferEvent): TransferData => {
  const carried = event.dataTransfer ?? event.clipboardData
  const files = carried?.files ? Array.from(carried.files) : []
  return {
    files,
    hasFiles:
      files.length > 0 ||
      (carried?.types ? Array.from(carried.types).includes('Files') : false),
    target: keyTarget(event),
  }
}

const keyData = (event: RawKeyboardEvent): KeyData => ({
  key: event.key,
  code: event.code,
  shiftKey: event.shiftKey,
  ctrlKey: event.ctrlKey,
  altKey: event.altKey,
  metaKey: event.metaKey,
  target: keyTarget(event),
})

/** Mirrors `MouseEvent`, to the extent a handler needs it. */
export type RawMouseEvent = RawEvent & {
  readonly button: number
  readonly shiftKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
}

const clickData = (event: RawMouseEvent): ClickData => ({
  button: event.button,
  shiftKey: event.shiftKey,
  ctrlKey: event.ctrlKey,
  altKey: event.altKey,
  metaKey: event.metaKey,
  defaultPrevented: event.defaultPrevented,
})

/** Mirrors `PointerEvent`, to the extent a handler needs it. */
export type RawPointerEvent = RawEvent & {
  readonly pointerId: number
  readonly pointerType: string
  readonly button: number
  readonly clientX: number
  readonly clientY: number
  /** 0 to 1; a mouse reports 0.5 while a button is down. Absent in a fake event. */
  readonly pressure?: number
  /** The samples this event stands for, a pen reporting faster than events are delivered. Absent where the platform has none. */
  getCoalescedEvents?(): ArrayLike<{
    readonly clientX: number
    readonly clientY: number
    readonly pressure?: number
  }>
}

/** One position of a pointer, with how hard it pressed. */
export type PointerSample = {
  readonly clientX: number
  readonly clientY: number
  readonly pressure: number
}

/**
 * One pointer -- a mouse, a pen or a finger -- at an instant. `pointerId`
 * says which, for a handler that follows one through a drag; `pointerType` is
 * 'mouse', 'pen' or 'touch'. The position is in viewport pixels.
 */
export type PointerData = {
  readonly pointerId: number
  readonly pointerType: string
  readonly button: number
  readonly clientX: number
  readonly clientY: number
  /** 0 to 1 (0.5 when the device does not say). */
  readonly pressure: number
  /**
   * Every position the event stands for, oldest first and ending with the
   * event's own: a pen reports faster than the browser delivers events, and
   * the samples between are what make a drawn curve smooth. Just the event's
   * own where the platform keeps none.
   */
  readonly coalesced: readonly PointerSample[]
}

const pointerData = (event: RawPointerEvent): PointerData => {
  const pressure = event.pressure ?? 0.5
  const own = { clientX: event.clientX, clientY: event.clientY, pressure }
  const more =
    typeof event.getCoalescedEvents === 'function'
      ? Array.from(event.getCoalescedEvents(), e => ({
          clientX: e.clientX,
          clientY: e.clientY,
          pressure: e.pressure ?? pressure,
        }))
      : []
  return {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    button: event.button,
    clientX: event.clientX,
    clientY: event.clientY,
    pressure,
    coalesced: more.length > 0 ? more : [own],
  }
}

/**
 * Mirrors `TouchEvent`, to the extent a handler needs it.
 *
 * The two lists answer different questions. `touches` is every finger still
 * down; `changedTouches` is only the fingers this event is about. They
 * coincide on a one-finger `touchstart` and diverge where it matters: by the
 * time a `touchend` fires, the finger that lifted is gone from `touches`.
 */
export type RawTouchEvent = RawEvent & {
  readonly touches: ArrayLike<TouchData & { readonly target?: unknown }>
  readonly changedTouches: ArrayLike<TouchData>
}

type Scrolling = {
  scrollLeft: number
  scrollWidth: number
  clientWidth: number
  parentElement: Scrolling | null
}

/** Whether any element from a touch's target up can scroll sideways, and which way. */
const sidewaysScroll = (target: unknown): { left: boolean; right: boolean } => {
  let left = false
  let right = false
  let el = (target ?? null) as Scrolling | null
  while (el !== null && typeof el.scrollWidth === 'number') {
    if (el.scrollWidth > el.clientWidth + 1) {
      if (el.scrollLeft > 0) left = true
      if (el.scrollLeft + el.clientWidth < el.scrollWidth - 1) right = true
    }
    el = el.parentElement
  }
  return { left, right }
}

/**
 * Copies a touch list into a plain array. A `TouchList` is array-like rather
 * than an array, and the platform is free to reuse it once the handler
 * returns, so a handler that keeps the payload needs its own copy.
 */
const touchData = (touches: ArrayLike<TouchData>): readonly TouchData[] =>
  Array.from(touches, touch => ({
    clientX: touch.clientX,
    clientY: touch.clientY,
    pageX: touch.pageX,
    pageY: touch.pageY,
  }))

/**
 * Every event an element understands, and how to turn the raw one into what
 * its handler receives. `null` means the handler takes no payload.
 *
 * This is the single declaration of the event surface: `EventName` and
 * `Handlers` are both derived from it, so what a handler is promised cannot
 * disagree with the decoder that produces it, and adding an event is one entry
 * rather than one entry plus a matching case somewhere else.
 *
 * Each decoder names the raw structure it expects. *Which* structure actually
 * arrives for a given event name is the platform's knowledge restated here --
 * the one unchecked step, which events.test.ts pins against lib.dom's own
 * `HTMLElementEventMap`.
 *
 * One decoder per event type, not per listener: allocated once, at module
 * load, and shared by every element that listens for that event.
 */
/**
 * Marks an event whose handler may be the effect itself, as for a `null`
 * entry, or a function of the decoded payload. The decoder only runs for the
 * function form.
 */
type OrEffect<Decode extends (event: never) => unknown> = Decode & {
  readonly orEffect: true
}

const orEffect = <Decode extends (event: never) => unknown>(
  decode: Decode,
): OrEffect<Decode> => Object.assign(decode, { orEffect: true as const })

const textState = (event: RawEvent): TextState => {
  const target = formTarget(event)
  return {
    value: target.value,
    selectionStart: target.selectionStart ?? 0,
    selectionEnd: target.selectionEnd ?? 0,
  }
}

export const decoders = {
  click: orEffect(clickData),
  focus: null,
  blur: null,
  submit: null,

  input: (event: RawEvent): TextState => textState(event),

  /**
   * A composition (an input method, or handwriting, building up text before it
   * is committed) begins and ends: the field's text and where the caret is.
   */
  compositionstart: (event: RawEvent): TextState => textState(event),
  compositionend: (event: RawEvent): TextState => textState(event),

  change: (event: RawEvent): ChangeData => {
    const target = formTarget(event)
    return {
      value: target.value,
      checked: target.checked,
      files: fileList(target),
    }
  },

  scroll: (event: RawEvent): ScrollData => scrollTarget(event),

  dragover: (event: RawTransferEvent): TransferData => transferData(event),
  drop: (event: RawTransferEvent): TransferData => transferData(event),
  paste: (event: RawTransferEvent): TransferData => transferData(event),

  keydown: (event: RawKeyboardEvent): KeyData => keyData(event),
  keyup: (event: RawKeyboardEvent): KeyData => keyData(event),

  pointerdown: (event: RawPointerEvent): PointerData => pointerData(event),
  pointermove: (event: RawPointerEvent): PointerData => pointerData(event),
  pointerup: (event: RawPointerEvent): PointerData => pointerData(event),
  pointercancel: (event: RawPointerEvent): PointerData => pointerData(event),

  // `touches` while fingers are still down, `changedTouches` once one has
  // lifted -- see RawTouchEvent for why the source differs per event.
  touchstart: (event: RawTouchEvent): readonly TouchData[] =>
    touchData(event.touches).map((t, i) => ({
      ...t,
      scrollsSideways: sidewaysScroll(event.touches[i]?.target),
    })),
  touchmove: (event: RawTouchEvent): readonly TouchData[] =>
    touchData(event.touches),
  touchend: (event: RawTouchEvent): readonly TouchData[] =>
    touchData(event.changedTouches),
  touchcancel: (event: RawTouchEvent): readonly TouchData[] =>
    touchData(event.changedTouches),
} as const

export type Decoders = typeof decoders

/** The names `on` accepts -- the table's keys, so the two cannot diverge. */
export type EventName = keyof Decoders

/**
 * The same names at runtime. Derived from the table rather than written out,
 * so a new event needs one entry and nothing else.
 */
export const eventNames = Object.keys(decoders) as readonly EventName[]

/** The raw structure a given event's decoder expects to be handed. */
export type RawEventFor<K extends EventName> = Decoders[K] extends (
  event: infer R,
) => unknown
  ? R
  : RawEvent

/** What a given event's handler is passed, if anything. */
export type PayloadOf<K extends EventName> = Decoders[K] extends (
  event: never,
) => infer P
  ? P
  : never

/**
 * What a handler looks like, per event -- derived from the table rather than
 * written out, so the two cannot drift.
 *
 * Events with no payload take the effect directly; the rest take a function of
 * whatever their decoder returns. An event marked `orEffect` takes either.
 */
export type Handlers<State, Event> = {
  [K in EventName]: Decoders[K] extends null
    ? Effect<State, Event, EventResult>
    : Decoders[K] extends { readonly orEffect: true }
      ? | Effect<State, Event, EventResult>
        | ((payload: PayloadOf<K>) => Effect<State, Event, EventResult>)
      : (payload: PayloadOf<K>) => Effect<State, Event, EventResult>
}

// --- what an element stores -------------------------------------------------

/**
 * A registered handler.
 *
 * Two shapes, because a custom event brings its own decoder while a known one
 * is looked up in the table. Both erase the payload type: the call site is
 * where it was checked, and naming it here would make the element
 * contravariant in it.
 */
export type Listener<State, Event> =
  | {
      readonly kind: 'known'
      readonly type: EventName
      readonly handler: Handlers<State, Event>[EventName]
      readonly options: EventOptions
    }
  | {
      readonly kind: 'custom'
      readonly type: string
      readonly decode: (event: RawCustomEvent) => unknown
      readonly handler: (payload: never) => Effect<State, Event, EventResult>
      readonly options: EventOptions
    }

// --- container events -------------------------------------------------------
//
// Events that originate from the window or the document rather than from an
// element. A view or component registers for these itself, so a reusable piece
// -- a dialog that closes on Escape, a layout that reflows on resize, a router
// that follows history -- carries its own wiring instead of relying on the
// embedding application to hook it up.
//
// The difference from an element event is that the listener has to say *where*
// it attaches, window or document. That turns out to solve the harder problem
// too. A container event's payload usually is not in the event at all -- a
// `resize` carries no dimensions, a `popstate` carries no location -- it is on
// the target. Since the table already names the target, the decoder can simply
// be handed it, and the event manager still needs no knowledge of any
// individual event.

/** Width and height in pixels. */
export type Dimensions = {
  readonly width: number
  readonly height: number
}

/**
 * The part of the window a decoder may read.
 *
 * Deliberately not the whole window: registration -- `addEventListener` and
 * friends -- is the event manager's business, and a decoder that could reach
 * it could do something other than decode. `RealWindow` in `internal/realdom`
 * is built on top of this.
 */
export type RawWindow = {
  readonly innerWidth: number
  readonly innerHeight: number
  readonly location: RawLocation
}

/** The part of the document a decoder may read. */
export type RawDocument = {
  readonly visibilityState: 'visible' | 'hidden'
}

/** What the browser can tell us about a history traversal, beyond where it went. */
export type PopStateInfo = {
  readonly location: InternalLocation
  /**
   * True when the browser already animated this navigation itself. Safari
   * drags its own page snapshot during a trackpad back/forward swipe, so an
   * app that runs a view transition on top of it animates the navigation
   * twice -- the slide replays the moment the swipe lands. Keyboard and button
   * traversals don't do this, which is why only the gesture looks doubled.
   *
   * False in browsers that don't report it, which is the safe direction: you
   * animate, exactly as you would have anyway.
   */
  readonly hasUAVisualTransition: boolean
  /**
   * Where this entry was scrolled to when it was last left, for an app
   * restoring scroll itself.
   *
   * Undefined unless the app set `history.scrollRestoration` to 'manual'
   * before the entry was pushed, which is what makes the framework record it;
   * also undefined for the entry the app was first loaded on, which was never
   * pushed. Restore it with `scrollWindow`, wrapped in `afterCommit` so it
   * acts on the destination page rather than the one being left.
   */
  readonly savedScroll: ScrollPosition | undefined
}

/** How the location came to change. */
export type NavigationKind = 'push' | 'replace' | 'pop'

/** What a `navigated` handler is passed. */
export type Navigation = {
  readonly location: InternalLocation
  readonly kind: NavigationKind
}

/** The event the framework dispatches for `navigated`, with its kind. */
export type RawNavigationEvent = RawEvent & {
  readonly kind?: NavigationKind
}

/** A popstate event carries two things a plain event does not. */
export type RawPopStateEvent = RawEvent & {
  readonly hasUAVisualTransition?: boolean
  readonly state?: unknown
}

/**
 * Every container event, where it attaches, and how to read its payload.
 *
 * The counterpart of `decoders` above, with one extra field. `null` for
 * `decode` means the handler takes no payload, exactly as before.
 */
/**
 * The part of a click's target a decoder reads.
 *
 * `closest` and nothing else. A payload holding the node itself would put a
 * DOM handle somewhere a handler could carry it into state, and the question a
 * document-level click is actually asked -- did this land inside the thing I
 * own? -- is answerable without one.
 */
export type RawClickTarget = {
  closest(selector: string): unknown
}

/**
 * What a document-level click reports: where it landed, as a question rather
 * than a node.
 *
 * A click whose target is not an element -- the document itself -- answers
 * `false` to everything, which is the useful reading: it landed inside
 * nothing.
 */
export type DocumentClickInfo = {
  /** Whether the click landed on, or inside, an element matching `selector`. */
  readonly inside: (selector: string) => boolean
}

/**
 * Narrows an event's target to the one method the click decoder needs.
 *
 * Undefined rather than an assertion, because a click can land on a node that
 * has no `closest` at all.
 */
const clickTarget = (event: RawEvent): RawClickTarget | undefined => {
  const target = event.target
  return typeof target === 'object' &&
    target !== null &&
    typeof (target as RawClickTarget).closest === 'function'
    ? (target as RawClickTarget)
    : undefined
}

export const containerDecoders = {
  resize: {
    target: 'window',
    decode: (_event: RawEvent, window: RawWindow): Dimensions => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }),
  },

  popstate: {
    target: 'window',
    decode: (event: RawPopStateEvent, window: RawWindow): PopStateInfo => ({
      location: internalLocationFromLocation(locationFromRaw(window.location)),
      hasUAVisualTransition: event.hasUAVisualTransition === true,
      savedScroll: savedScrollFrom(event.state),
    }),
  },

  locationchange: {
    target: 'window',
    decode: (_event: RawEvent, window: RawWindow): InternalLocation =>
      internalLocationFromLocation(locationFromRaw(window.location)),
  },

  /**
   * The location changed, and how: pushed, replaced, or traversed (back or
   * forward). `locationchange` says only that it did. An app that keeps its
   * own record of where the person has been needs the difference, because a
   * replaced entry takes the place of the one it rewrote, where a pushed one
   * is added after it.
   */
  navigated: {
    target: 'window',
    decode: (event: RawNavigationEvent, window: RawWindow): Navigation => ({
      location: internalLocationFromLocation(locationFromRaw(window.location)),
      kind: event.kind ?? 'push',
    }),
  },

  /**
   * The fragment changed without a history push of ours: a followed `#x` link
   * or an edited address bar. The payload is the new location, as for
   * `locationchange`; the event's own `oldURL` and `newURL` are not used.
   */
  hashchange: {
    target: 'window',
    decode: (_event: RawEvent, window: RawWindow): InternalLocation =>
      internalLocationFromLocation(locationFromRaw(window.location)),
  },

  online: { target: 'window', decode: null },
  offline: { target: 'window', decode: null },

  /**
   * Not an event the platform fires: run this once, when the group is first
   * mounted. It sits in this table because a view registers it exactly as it
   * registers a window event, and `decode: null` already means "the handler is
   * the effect itself".
   *
   * Named `mount` rather than `render` so the call site says that it happens
   * once. Every other entry here registers for as long as the view is mounted
   * and fires repeatedly; this one fires a single time and never again.
   */
  mount: { target: 'lifecycle', decode: null },

  /**
   * A click anywhere in the document. The element form of `click` is for a
   * click *on* something; this is how a view hears about one that landed
   * somewhere else -- a menu closing because the click missed it.
   */
  click: {
    target: 'document',
    decode: (event: RawEvent, _document: RawDocument): DocumentClickInfo => {
      const target = clickTarget(event)
      return {
        inside: selector =>
          target !== undefined && target.closest(selector) !== null,
      }
    },
  },

  visibilitychange: {
    target: 'document',
    decode: (_event: RawEvent, document: RawDocument): 'visible' | 'hidden' =>
      document.visibilityState,
  },

  // Keyboard events appear here as well as on elements. At the document they
  // are how a component listens for a shortcut without owning the focused
  // element; the decoding is identical, so it is the same function.
  keydown: {
    target: 'document',
    decode: (event: RawKeyboardEvent, _document: RawDocument): KeyData =>
      keyData(event),
  },
  keyup: {
    target: 'document',
    decode: (event: RawKeyboardEvent, _document: RawDocument): KeyData =>
      keyData(event),
  },

  // Files dropped or pasted anywhere: a view that takes them says so by
  // preventing the default, which would otherwise open the file in the page.
  dragover: {
    target: 'document',
    decode: (event: RawTransferEvent, _document: RawDocument): TransferData =>
      transferData(event),
  },
  drop: {
    target: 'document',
    decode: (event: RawTransferEvent, _document: RawDocument): TransferData =>
      transferData(event),
  },
  paste: {
    target: 'document',
    decode: (event: RawTransferEvent, _document: RawDocument): TransferData =>
      transferData(event),
  },

  // Pointer events at the document are how a drag keeps being heard when the
  // pointer leaves the element it started on: the view registers for them
  // while the drag lasts.
  pointermove: {
    target: 'document',
    decode: (event: RawPointerEvent, _document: RawDocument): PointerData =>
      pointerData(event),
  },
  pointerup: {
    target: 'document',
    decode: (event: RawPointerEvent, _document: RawDocument): PointerData =>
      pointerData(event),
  },
  pointercancel: {
    target: 'document',
    decode: (event: RawPointerEvent, _document: RawDocument): PointerData =>
      pointerData(event),
  },
} as const

export type ContainerDecoders = typeof containerDecoders

/** The names a container listener accepts -- the table's keys. */
export type ContainerEventName = keyof ContainerDecoders

/** The same names at runtime, derived from the table. */
export const containerEventNames = Object.keys(
  containerDecoders,
) as readonly ContainerEventName[]

/** Which of the two targets a given container event attaches to. */
export type TargetNameOf<K extends ContainerEventName> =
  ContainerDecoders[K]['target']

/**
 * The object a given container event's decoder is handed alongside the event.
 *
 * `never` for a lifecycle entry, which has no target to read and no decoder to
 * hand one to.
 */
export type TargetOf<K extends ContainerEventName> =
  TargetNameOf<K> extends 'window'
    ? RawWindow
    : TargetNameOf<K> extends 'document'
      ? RawDocument
      : never

/** What a given container event's handler is passed, if anything. */
export type ContainerPayloadOf<K extends ContainerEventName> =
  ContainerDecoders[K]['decode'] extends (...args: never) => infer P ? P : never

/**
 * What a container handler looks like, per event -- derived from the table, so
 * the two cannot drift.
 */
export type ContainerHandlers<State, Event> = {
  [K in ContainerEventName]: ContainerDecoders[K]['decode'] extends null
    ? Effect<State, Event, EventResult>
    : (payload: ContainerPayloadOf<K>) => Effect<State, Event, EventResult>
}

/**
 * A registered container listener.
 *
 * One shape rather than two: there is no custom-event case here, because a
 * custom event is dispatched at an element. The payload type is erased for the
 * same reason as on elements -- it was checked at the call site, and keeping it
 * would make the node group contravariant in it.
 */
export type ContainerListener<State, Event> = {
  readonly type: ContainerEventName
  readonly handler: ContainerHandlers<State, Event>[ContainerEventName]
  readonly options: EventOptions
}
