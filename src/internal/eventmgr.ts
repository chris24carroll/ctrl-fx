/**
 * Registering DOM listeners, and running the effects they produce.
 *
 * The manager knows nothing about any individual event. It reads the decoder
 * tables in `dom/events.ts`: for an element event, `decoders[type]` turns the
 * raw event into what the handler expects; for a container event,
 * `containerDecoders[type]` says whether to attach to the window or the
 * document and is handed that target so it can read the payload off it.
 *
 * Listeners are attached once per element per event type, not once per
 * listener: a single real listener fans out to every handler registered for
 * that type. The reference counting below is what keeps that honest -- a real
 * listener goes on when the first handler for a type appears and comes off
 * when the last one leaves.
 */
import {
  containerDecoders,
  containerEventNames,
  decoders,
  eventNames,
  type ContainerEventName,
  type ContainerListener,
  type EventName,
  type EventOptions,
  type EventResult,
  type Listener,
  type RawCustomEvent,
  type RawEvent,
} from '../dom/events'
import type { Effect } from '../effects'
import { exhaustivenessCheck } from '../utils/assert'
import type { RealWindow } from './realdom'
import { navigatedEvent } from './navigated'
import type { ComponentNode, InternalElementNode, ViewNode } from './vdom'

type ListenerTotals = { regular: number; capture: number }

type ListenerCounts<Name extends string> = Record<Name, ListenerTotals>

export function makeListenerCounts<Names extends readonly string[]>(
  names: Names,
): ListenerCounts<Names[number]> {
  const record = {} as ListenerCounts<Names[number]>
  for (const name of names) {
    record[name as Names[number]] = { regular: 0, capture: 0 }
  }
  return record
}

type ListenerChangeMap<Name extends string> = Map<
  Name,
  { regular: boolean; capture: boolean }
>

function updateListenerChangeMap<Name extends string>(
  map: ListenerChangeMap<Name>,
  name: Name,
  capture: boolean,
): void {
  const existing = map.get(name)
  if (existing) {
    if (capture) existing.capture = true
    else existing.regular = true
  } else {
    map.set(name, { capture, regular: !capture })
  }
}

/**
 * Applies one node's listener change to the running totals, and reports which
 * event types just gained their first listener and which just lost their last.
 *
 * Those two sets are what drive `addEventListener`/`removeEventListener`:
 * everything in between is bookkeeping, because the real listener is already
 * attached and already fanning out.
 */
export function adjustCountsAndGetListenerTypesToRemoveAndAdd<
  K extends string,
  L extends { type: K; options?: EventOptions },
>(
  counts: Record<K, ListenerTotals>,
  oldListeners: readonly L[],
  newListeners: readonly L[],
): {
  toRemove: ListenerChangeMap<K>
  toAdd: ListenerChangeMap<K>
  allNewEvents: ListenerChangeMap<K>
} {
  const countDiffs: Partial<Record<K, ListenerTotals>> = {}

  const bump = (listener: L, by: 1 | -1) => {
    const capture = listener.options?.capture ? true : false
    const totals = (countDiffs[listener.type] ??= { regular: 0, capture: 0 })
    if (capture) totals.capture += by
    else totals.regular += by
  }

  oldListeners.forEach(listener => bump(listener, -1))

  const allNewEvents: ListenerChangeMap<K> = new Map()
  newListeners.forEach(listener => {
    bump(listener, 1)
    updateListenerChangeMap(
      allNewEvents,
      listener.type,
      listener.options?.capture ? true : false,
    )
  })

  const toAdd: ListenerChangeMap<K> = new Map()
  const toRemove: ListenerChangeMap<K> = new Map()

  for (const [key, value] of Object.entries(countDiffs)) {
    const name = key as K
    const diff = value as ListenerTotals
    const count = counts[name]
    count.capture += diff.capture
    count.regular += diff.regular

    for (const capture of [true, false]) {
      const total = capture ? count.capture : count.regular
      const delta = capture ? diff.capture : diff.regular

      if (total < 0) {
        throw new Error(
          'Listener counts out of sync (this indicates a ctrl-fx framework bug)',
        )
      }
      // Went to zero having lost some: the last handler for this type is gone.
      if (total === 0 && delta < 0) {
        updateListenerChangeMap(toRemove, name, capture)
      }
      // Everything counted here arrived just now: this type had none before.
      if (total > 0 && delta === total) {
        updateListenerChangeMap(toAdd, name, capture)
      }
    }
  }

  return { toRemove, toAdd, allNewEvents }
}

type OwningNode = InternalElementNode | ComponentNode | ViewNode

type RunEffect = (
  effect: Effect<unknown, unknown, EventResult>,
  node: OwningNode,
  onResult: (result: EventResult) => void,
) => void

type Registered<L> = { readonly listener: L; readonly owningNode: OwningNode }

/**
 * What the two delegates share: running a list of listeners against one event,
 * in order, honouring `stopPropagation` by not running the rest.
 *
 * `effectFor` is the only thing they differ in, because an element listener
 * finds its decoder in one table and a container listener in the other.
 */
abstract class EventManagerDelegate<
  L extends { type: string; options: EventOptions },
> {
  protected window: RealWindow
  protected runEffect: RunEffect

  constructor(window: RealWindow, runEffect: RunEffect) {
    this.window = window
    this.runEffect = runEffect
  }

  protected abstract effectFor(
    listener: L,
    event: RawEvent,
  ): Effect<unknown, unknown, EventResult>

  protected runListeners(
    event: RawEvent,
    listeners: readonly Registered<L>[],
  ): void {
    if (listeners.length === 0) return

    const [first, ...rest] = listeners
    // Phase 1 is capturing. A non-capturing listener must not run then.
    const runsInThisPhase =
      event.eventPhase !== 1 || first.listener.options.capture === true

    if (first.listener.type !== event.type || !runsInThisPhase) {
      this.runListeners(event, rest)
      return
    }

    this.runEffect(
      this.effectFor(first.listener, event),
      first.owningNode,
      result => {
        if (result?.preventDefault) event.preventDefault()
        if (result?.stopPropagation) {
          event.stopImmediatePropagation()
          return
        }
        this.runListeners(event, rest)
      },
    )
  }
}

// --- container events -------------------------------------------------------

type ViewOrComponent = ViewNode | ComponentNode

class ContainerEventManagerDelegate extends EventManagerDelegate<
  ContainerListener<unknown, unknown>
> {
  private nodesByEvent: Record<ContainerEventName, Set<ViewOrComponent>>
  private listenersByNode = new Map<
    ViewOrComponent,
    readonly ContainerListener<unknown, unknown>[]
  >()
  private counts: ListenerCounts<ContainerEventName>

  private windowListener = (event: RawEvent) => this.onEvent(event)
  private windowCaptureListener = (event: RawEvent) => this.onEvent(event)
  private documentListener = (event: RawEvent) => this.onEvent(event)
  private documentCaptureListener = (event: RawEvent) => this.onEvent(event)

  constructor(window: RealWindow, runEffect: RunEffect) {
    super(window, runEffect)
    this.counts = makeListenerCounts(containerEventNames as string[])
    this.nodesByEvent = {} as Record<ContainerEventName, Set<ViewOrComponent>>
    for (const name of containerEventNames) {
      this.nodesByEvent[name] = new Set()
    }
  }

  /**
   * The payload comes off the target, not the event. `resize` carries no
   * dimensions and `popstate` carries no location -- the table says which
   * target the listener is attached to, so the decoder is handed it and reads
   * what it needs.
   */
  protected effectFor(
    listener: ContainerListener<unknown, unknown>,
    event: RawEvent,
  ): Effect<unknown, unknown, EventResult> {
    const entry = containerDecoders[listener.type]
    if (entry.decode === null) {
      return listener.handler as Effect<unknown, unknown, EventResult>
    }
    const target =
      entry.target === 'window' ? this.window : this.window.document
    const payload = (
      entry.decode as (event: RawEvent, target: unknown) => unknown
    )(event, target)
    return (
      listener.handler as (
        payload: unknown,
      ) => Effect<unknown, unknown, EventResult>
    )(payload)
  }

  private onEvent(event: RawEvent): void {
    const name = event.type as ContainerEventName
    const nodes = this.nodesByEvent[name]
    if (!nodes) return

    const toRun: Registered<ContainerListener<unknown, unknown>>[] = []
    for (const node of nodes) {
      for (const listener of this.listenersByNode.get(node) ?? []) {
        if (listener.type === name) {
          toRun.push({ listener, owningNode: node })
        }
      }
    }
    this.runListeners(event, toRun)

    // `locationchange` is ours, not the platform's: nothing fires when the
    // location changes by traversal, so popstate is republished under a name a
    // view can listen for without caring how the location changed.
    if (name === 'popstate') {
      this.window.dispatchEvent(
        new Event('locationchange') as unknown as RawEvent,
      )
      this.window.dispatchEvent(navigatedEvent('pop') as unknown as RawEvent)
    }
  }

  setContainerListeners(node: ViewOrComponent): void {
    if (node.containerListeners.length === 0) {
      this.removeContainerListeners(node)
      return
    }

    const existing = this.listenersByNode.get(node) ?? []
    const passive = node.containerListeners.every(l => l.options.passive)

    const adjustments = adjustCountsAndGetListenerTypesToRemoveAndAdd(
      this.counts,
      existing,
      node.containerListeners,
    )

    for (const name of containerEventNames) {
      if (adjustments.allNewEvents.has(name)) this.nodesByEvent[name].add(node)
      else this.nodesByEvent[name].delete(node)
    }

    this.listenersByNode.set(node, [...node.containerListeners])
    this.applyAdjustments(adjustments, passive)
  }

  /** Takes a node's listeners off the window and document: for a view or component that has left the tree, whose handlers would otherwise keep running (and, being for a node that is gone, stop the live ones behind them). */
  removeContainerListeners(node: ViewOrComponent): void {
    const existing = this.listenersByNode.get(node)
    if (!existing) return

    const adjustments = adjustCountsAndGetListenerTypesToRemoveAndAdd(
      this.counts,
      existing,
      [],
    )
    // Nothing is being added, so `passive` cannot matter here.
    this.applyAdjustments(adjustments, false)

    for (const listener of existing) {
      this.nodesByEvent[listener.type].delete(node)
    }
    this.listenersByNode.delete(node)
  }

  /**
   * The window or document an event attaches to, or undefined when it attaches
   * to neither and so is never registered with the DOM at all.
   */
  private realTargetFor(
    name: ContainerEventName,
  ):
    | { onWindow: boolean; target: RealWindow | RealWindow['document'] }
    | undefined {
    switch (containerDecoders[name].target) {
      case 'window':
        return { onWindow: true, target: this.window }
      case 'document':
        return { onWindow: false, target: this.window.document }
      default:
        return undefined
    }
  }

  /**
   * Adds and removes the real listeners. Which of window or document to touch
   * comes from the table's `target`.
   *
   * An entry whose target is neither gets no real listener at all, which
   * covers `mount` -- a lifecycle moment rather than something the platform
   * fires. That is a rule about the table, not a case for one name, so a
   * second lifecycle entry needs no change here.
   */
  private applyAdjustments(
    adjustments: {
      toAdd: ListenerChangeMap<ContainerEventName>
      toRemove: ListenerChangeMap<ContainerEventName>
    },
    passive: boolean,
  ): void {
    for (const [name, changes] of adjustments.toAdd) {
      const realTarget = this.realTargetFor(name)
      if (!realTarget) continue
      const { onWindow, target } = realTarget
      if (changes.capture) {
        target.addEventListener(
          name,
          onWindow ? this.windowCaptureListener : this.documentCaptureListener,
          { capture: true, passive },
        )
      }
      if (changes.regular) {
        target.addEventListener(
          name,
          onWindow ? this.windowListener : this.documentListener,
          { capture: false, passive },
        )
      }
    }

    // Removals matter as much as additions: a container listener left on the
    // window outlives the view that wanted it.
    for (const [name, changes] of adjustments.toRemove) {
      const realTarget = this.realTargetFor(name)
      if (!realTarget) continue
      const { onWindow, target } = realTarget
      if (changes.capture) {
        target.removeEventListener(
          name,
          onWindow ? this.windowCaptureListener : this.documentCaptureListener,
          true,
        )
      }
      if (changes.regular) {
        target.removeEventListener(
          name,
          onWindow ? this.windowListener : this.documentListener,
          false,
        )
      }
    }
  }
}

// --- element events ---------------------------------------------------------

type KnownListener = Extract<Listener<unknown, unknown>, { kind: 'known' }>
type CustomListener = Extract<Listener<unknown, unknown>, { kind: 'custom' }>

type ElementRegistration = {
  counts: ListenerCounts<EventName>
  listeners: readonly KnownListener[]
  realListener(event: RawEvent): void
}

class ElementEventManagerDelegate extends EventManagerDelegate<KnownListener> {
  private registrations = new Map<InternalElementNode, ElementRegistration>()

  private customHandlers = new Map<
    InternalElementNode,
    Map<
      string,
      { listeners: CustomListener[]; realListener: (event: RawEvent) => void }
    >
  >()

  /**
   * One decoder per event type, looked up by name. A `null` entry means the
   * handler takes no payload and is the effect itself, as is any handler that
   * is not a function.
   */
  protected effectFor(
    listener: KnownListener,
    event: RawEvent,
  ): Effect<unknown, unknown, EventResult> {
    const decode = decoders[listener.type]
    if (decode === null || typeof listener.handler !== 'function') {
      return listener.handler as Effect<unknown, unknown, EventResult>
    }
    const payload = (decode as (event: RawEvent) => unknown)(event)
    return (
      listener.handler as (
        payload: unknown,
      ) => Effect<unknown, unknown, EventResult>
    )(payload)
  }

  setElementListeners(node: InternalElementNode): void {
    const known: KnownListener[] = []
    const custom: CustomListener[] = []
    for (const listener of node.eventListeners) {
      switch (listener.kind) {
        case 'known':
          known.push(listener)
          break
        case 'custom':
          custom.push(listener)
          break
        default:
          exhaustivenessCheck(listener)
      }
    }

    this.updateCustomListeners(node, custom)

    if (known.length === 0) {
      this.removeKnownListeners(node)
      return
    }

    let registration = this.registrations.get(node)
    if (!registration) {
      registration = {
        counts: makeListenerCounts(eventNames as string[]),
        listeners: [],
        realListener: (event: RawEvent) => {
          // Read through the map rather than closing over the array: the
          // listener outlives any particular set of handlers.
          const current = this.registrations.get(node)?.listeners
          if (!current) return
          this.runListeners(
            event,
            current.map(listener => ({ listener, owningNode: node })),
          )
        },
      }
      this.registrations.set(node, registration)
    }

    const passive = known.every(l => l.options.passive)
    const adjustments = adjustCountsAndGetListenerTypesToRemoveAndAdd(
      registration.counts,
      registration.listeners,
      known,
    )
    registration.listeners = [...known]

    for (const [name, changes] of adjustments.toAdd) {
      if (changes.regular) {
        node.realNode.addEventListener(name, registration.realListener, {
          capture: false,
          passive,
        })
      }
      if (changes.capture) {
        node.realNode.addEventListener(name, registration.realListener, {
          capture: true,
          passive,
        })
      }
    }

    for (const [name, changes] of adjustments.toRemove) {
      if (changes.regular) {
        node.realNode.removeEventListener(
          name,
          registration.realListener,
          false,
        )
      }
      if (changes.capture) {
        node.realNode.removeEventListener(name, registration.realListener, true)
      }
    }
  }

  /**
   * Custom events are kept apart because their names are not known in advance,
   * so they cannot be counted in a fixed record -- and because each listener
   * brings its own decoder rather than looking one up.
   */
  private updateCustomListeners(
    node: InternalElementNode,
    customListeners: readonly CustomListener[],
  ): void {
    const handlers = this.customHandlers.get(node) ?? new Map()

    const byName = new Map<string, CustomListener[]>()
    for (const listener of customListeners) {
      const existing = byName.get(listener.type) ?? []
      existing.push(listener)
      byName.set(listener.type, existing)
    }

    for (const [name, { realListener }] of handlers) {
      if (!byName.has(name)) {
        node.realNode.removeEventListener(name, realListener, false)
        handlers.delete(name)
      }
    }

    for (const [name, listeners] of byName) {
      const existing = handlers.get(name)
      if (existing) {
        existing.listeners = listeners
        continue
      }

      const info: {
        listeners: CustomListener[]
        realListener: (event: RawEvent) => void
      } = { listeners, realListener: () => {} }

      info.realListener = (event: RawEvent) => {
        for (const listener of info.listeners) {
          const payload = listener.decode(event as RawCustomEvent)
          const effect = (
            listener.handler as unknown as (
              payload: unknown,
            ) => Effect<unknown, unknown, EventResult>
          )(payload)
          this.runEffect(effect, node, result => {
            if (result?.preventDefault) event.preventDefault()
            if (result?.stopPropagation) event.stopImmediatePropagation()
          })
        }
      }

      handlers.set(name, info)
      node.realNode.addEventListener(name, info.realListener, {
        capture: false,
        passive: false,
      })
    }

    if (handlers.size > 0) this.customHandlers.set(node, handlers)
    else this.customHandlers.delete(node)
  }

  private removeKnownListeners(node: InternalElementNode): void {
    const registration = this.registrations.get(node)
    if (!registration) return

    for (const [name, totals] of Object.entries(registration.counts)) {
      if (totals.regular) {
        node.realNode.removeEventListener(
          name,
          registration.realListener,
          false,
        )
      }
      if (totals.capture) {
        node.realNode.removeEventListener(name, registration.realListener, true)
      }
    }

    this.registrations.delete(node)
  }
}

// --- the façade -------------------------------------------------------------

export class EventManager {
  private containerDelegate: ContainerEventManagerDelegate
  private elementDelegate: ElementEventManagerDelegate

  constructor(window: RealWindow, runEffect: RunEffect) {
    this.containerDelegate = new ContainerEventManagerDelegate(
      window,
      runEffect,
    )
    this.elementDelegate = new ElementEventManagerDelegate(window, runEffect)
  }

  setContainerListeners(node: ComponentNode | ViewNode): void {
    this.containerDelegate.setContainerListeners(node)
  }

  removeContainerListeners(node: ComponentNode | ViewNode): void {
    this.containerDelegate.removeContainerListeners(node)
  }

  setElementListeners(node: InternalElementNode): void {
    this.elementDelegate.setElementListeners(node)
  }
}
