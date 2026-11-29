import { describe, expect, it } from 'vitest'
import {
  EventManager,
  adjustCountsAndGetListenerTypesToRemoveAndAdd,
  makeListenerCounts,
} from './eventmgr'
import {
  containerEventNames,
  eventNames,
  type ContainerListener,
  type EventName,
  type Listener,
  type RawEvent,
} from '../dom/events'
import type { RealElement, RealWindow } from './realdom'
import type { ComponentNode, InternalElementNode } from './vdom'
import { noop } from '../effects'

// --- fakes ------------------------------------------------------------------

type Registration = {
  type: string
  capture: boolean
  fn: (event: RawEvent) => void
}

function recorder() {
  const added: Registration[] = []
  const removed: { type: string; capture: boolean }[] = []
  return {
    added,
    removed,
    addEventListener(
      type: string,
      fn: (event: RawEvent) => void,
      options: { capture?: boolean },
    ) {
      added.push({ type, capture: options.capture === true, fn })
    },
    removeEventListener(
      type: string,
      _fn: (event: RawEvent) => void,
      capture: boolean,
    ) {
      removed.push({ type, capture })
    },
    /** Fires every listener registered for `type`, as the browser would. */
    fire(event: RawEvent) {
      added.filter(r => r.type === event.type).forEach(r => r.fn(event))
    },
  }
}

function fakeElementNode(listeners: Listener<unknown, unknown>[]) {
  const rec = recorder()
  const realNode = rec as unknown as RealElement
  const node = {
    _type: 'InternalElementNode',
    tag: 'div',
    realNode,
    eventListeners: listeners,
  } as unknown as InternalElementNode
  return { node, rec }
}

function fakeWindow() {
  const win = recorder()
  const doc = recorder()
  const dispatched: string[] = []
  const window = {
    ...win,
    innerWidth: 800,
    innerHeight: 600,
    location: {
      protocol: 'https:',
      hostname: 'example.com',
      port: '',
      pathname: '/shelf',
      search: '',
      hash: '',
    },
    document: { ...doc, visibilityState: 'visible' as const },
    dispatchEvent(event: RawEvent) {
      dispatched.push(event.type)
    },
  } as unknown as RealWindow
  return { window, win, doc, dispatched }
}

function fakeContainerNode(listeners: ContainerListener<unknown, unknown>[]) {
  return {
    _type: 'ViewNode',
    containerListeners: listeners,
  } as unknown as ComponentNode
}

const event = (type: string, extra: object = {}): RawEvent =>
  ({
    type,
    eventPhase: 2,
    preventDefault() {},
    stopImmediatePropagation() {},
    ...extra,
  }) as unknown as RawEvent

/** Runs effects immediately and lets a test dictate the handler's result. */
function runner(result: { stopPropagation?: boolean } | undefined = undefined) {
  const ran: unknown[] = []
  return {
    ran,
    runEffect: (
      effect: unknown,
      _node: unknown,
      onResult: (r: never) => void,
    ) => {
      ran.push(effect)
      onResult(result as never)
    },
  }
}

// --- listener reference counting --------------------------------------------

describe('listener counting', () => {
  it('reports the types that gained a first listener and lost their last', () => {
    const counts = makeListenerCounts(eventNames as string[])
    counts.click.regular = 3
    counts.keyup.regular = 1

    const current = [
      { type: 'click' as EventName },
      { type: 'click' as EventName },
      { type: 'keyup' as EventName },
    ]
    const next = [
      { type: 'keydown' as EventName },
      { type: 'click' as EventName },
    ]

    const adjustments = adjustCountsAndGetListenerTypesToRemoveAndAdd(
      counts,
      current,
      next,
    )

    expect([...adjustments.toRemove.keys()]).toEqual(['keyup'])
    expect([...adjustments.toAdd.keys()]).toEqual(['keydown'])
    expect(counts.click.regular).toBe(2)
    expect(counts.keydown.regular).toBe(1)
    expect(counts.keyup.regular).toBe(0)
    expect(counts.input.regular).toBe(0)
  })

  it('counts capturing and non-capturing listeners separately', () => {
    const counts = makeListenerCounts(eventNames as string[])
    const adjustments = adjustCountsAndGetListenerTypesToRemoveAndAdd(
      counts,
      [],
      [
        { type: 'click' as EventName, options: { capture: true } },
        { type: 'click' as EventName, options: {} },
      ],
    )
    expect(adjustments.toAdd.get('click')).toEqual({
      capture: true,
      regular: true,
    })
    expect(counts.click).toEqual({ capture: 1, regular: 1 })
  })

  it('throws rather than drift if the counts go negative', () => {
    const counts = makeListenerCounts(eventNames as string[])
    expect(() =>
      adjustCountsAndGetListenerTypesToRemoveAndAdd(
        counts,
        [{ type: 'click' as EventName }],
        [],
      ),
    ).toThrow(/out of sync/)
  })
})

// --- element dispatch -------------------------------------------------------

describe('element events are decoded by the table, not by the manager', () => {
  it('hands an input handler the decoded text state', () => {
    const seen: unknown[] = []
    const { node, rec } = fakeElementNode([
      {
        kind: 'known',
        type: 'input',
        handler: (payload: unknown) => {
          seen.push(payload)
          return noop()
        },
        options: {},
      } as unknown as Listener<unknown, unknown>,
    ])

    const { window } = fakeWindow()
    const run = runner()
    new EventManager(window, run.runEffect).setElementListeners(node)

    rec.fire(
      event('input', {
        target: { value: 'dune', selectionStart: 4, selectionEnd: 4 },
      }),
    )

    expect(seen).toEqual([
      { value: 'dune', selectionStart: 4, selectionEnd: 4 },
    ])
  })

  it('passes the effect straight through for a payload-free event', () => {
    const effect = noop()
    const { node, rec } = fakeElementNode([
      {
        kind: 'known',
        type: 'click',
        handler: effect,
        options: {},
      } as unknown as Listener<unknown, unknown>,
    ])
    const { window } = fakeWindow()
    const run = runner()
    new EventManager(window, run.runEffect).setElementListeners(node)

    rec.fire(event('click'))
    expect(run.ran).toEqual([effect])
  })

  it('attaches one real listener per type however many handlers there are', () => {
    const { node, rec } = fakeElementNode([
      { kind: 'known', type: 'click', handler: noop(), options: {} },
      { kind: 'known', type: 'click', handler: noop(), options: {} },
      { kind: 'known', type: 'blur', handler: noop(), options: {} },
    ] as unknown as Listener<unknown, unknown>[])
    const { window } = fakeWindow()
    new EventManager(window, runner().runEffect).setElementListeners(node)

    expect(rec.added.map(r => r.type).sort()).toEqual(['blur', 'click'])
  })

  it('stops running later handlers when one asks to stop propagation', () => {
    const order: string[] = []
    const make = (name: string) =>
      ({
        kind: 'known',
        type: 'click',
        handler: (order.push(name), noop()),
        options: {},
      }) as unknown as Listener<unknown, unknown>

    const { node, rec } = fakeElementNode([make('first'), make('second')])
    const { window } = fakeWindow()
    const run = runner({ stopPropagation: true })
    new EventManager(window, run.runEffect).setElementListeners(node)

    order.length = 0
    rec.fire(event('click'))
    expect(run.ran).toHaveLength(1)
  })

  it('uses the listener_s own decoder for a custom event', () => {
    const seen: unknown[] = []
    const { node, rec } = fakeElementNode([
      {
        kind: 'custom',
        type: 'rating-changed',
        decode: (e: { detail: unknown }) => e.detail,
        handler: (payload: unknown) => {
          seen.push(payload)
          return noop()
        },
        options: {},
      } as unknown as Listener<unknown, unknown>,
    ])
    const { window } = fakeWindow()
    new EventManager(window, runner().runEffect).setElementListeners(node)

    rec.fire(event('rating-changed', { detail: { stars: 4 } }))
    expect(seen).toEqual([{ stars: 4 }])
  })
})

// --- container dispatch -----------------------------------------------------

describe('container events read their payload off the target', () => {
  it('attaches window events to the window and document events to the document', () => {
    const { window, win, doc } = fakeWindow()
    const node = fakeContainerNode([
      { type: 'resize', handler: (() => noop()) as never, options: {} },
      {
        type: 'visibilitychange',
        handler: (() => noop()) as never,
        options: {},
      },
    ])
    new EventManager(window, runner().runEffect).setContainerListeners(node)

    expect(win.added.map(r => r.type)).toEqual(['resize'])
    expect(doc.added.map(r => r.type)).toEqual(['visibilitychange'])
  })

  it('attaches a document click and hands its handler a working question', () => {
    const seen: boolean[] = []
    const { window, doc } = fakeWindow()
    const node = fakeContainerNode([
      {
        type: 'click',
        handler: ((info: { inside: (s: string) => boolean }) => {
          seen.push(info.inside('.anchor'))
          return noop()
        }) as never,
        options: {},
      },
    ])
    new EventManager(window, runner().runEffect).setContainerListeners(node)
    expect(doc.added.map(r => r.type)).toEqual(['click'])

    doc.fire(
      event('click', {
        target: { closest: (sel: string) => (sel === '.anchor' ? {} : null) },
      }),
    )
    doc.fire(event('click', { target: { closest: () => null } }))
    expect(seen).toEqual([true, false])
  })

  it('gives a resize handler the dimensions, which the event does not carry', () => {
    const seen: unknown[] = []
    const { window, win } = fakeWindow()
    const node = fakeContainerNode([
      {
        type: 'resize',
        handler: ((dims: unknown) => {
          seen.push(dims)
          return noop()
        }) as never,
        options: {},
      },
    ])
    new EventManager(window, runner().runEffect).setContainerListeners(node)

    win.fire(event('resize'))
    expect(seen).toEqual([{ width: 800, height: 600 }])
  })

  it('republishes a popstate as locationchange', () => {
    const { window, win, dispatched } = fakeWindow()
    const node = fakeContainerNode([
      { type: 'popstate', handler: (() => noop()) as never, options: {} },
    ])
    new EventManager(window, runner().runEffect).setContainerListeners(node)

    win.fire(event('popstate'))
    expect(dispatched).toEqual(['locationchange', 'navigated'])
  })

  it('removes the real listener when the last handler goes away', () => {
    // A window listener that is never removed outlives the view that wanted
    // it for the life of the page.
    const { window, win } = fakeWindow()
    const node = fakeContainerNode([
      { type: 'resize', handler: (() => noop()) as never, options: {} },
    ])
    const manager = new EventManager(window, runner().runEffect)
    manager.setContainerListeners(node)
    expect(win.removed).toEqual([])

    ;(
      node as unknown as { containerListeners: readonly unknown[] }
    ).containerListeners = []
    manager.setContainerListeners(node)

    expect(win.removed).toEqual([{ type: 'resize', capture: false }])
  })
})

describe('a lifecycle entry is never registered with the DOM', () => {
  it('puts no listener on the window or the document', () => {
    // `mount` sits in the same table and is registered the same way, but the
    // manager attaches nothing -- the rule is about the target, not the name,
    // so a second lifecycle entry would need no change here.
    const { window, win, doc } = fakeWindow()
    const node = fakeContainerNode([
      { type: 'mount', handler: noop() as never, options: {} },
    ])
    new EventManager(window, runner().runEffect).setContainerListeners(node)

    expect(win.added).toEqual([])
    expect(doc.added).toEqual([])
  })

  it('still attaches the real events registered alongside it', () => {
    const { window, win, doc } = fakeWindow()
    const node = fakeContainerNode([
      { type: 'mount', handler: noop() as never, options: {} },
      { type: 'resize', handler: (() => noop()) as never, options: {} },
      {
        type: 'visibilitychange',
        handler: (() => noop()) as never,
        options: {},
      },
    ])
    new EventManager(window, runner().runEffect).setContainerListeners(node)

    expect(win.added.map(r => r.type)).toEqual(['resize'])
    expect(doc.added.map(r => r.type)).toEqual(['visibilitychange'])
  })

  it('removes nothing from the DOM when it goes away', () => {
    const { window, win, doc } = fakeWindow()
    const node = fakeContainerNode([
      { type: 'mount', handler: noop() as never, options: {} },
    ])
    const manager = new EventManager(window, runner().runEffect)
    manager.setContainerListeners(node)
    ;(
      node as unknown as { containerListeners: readonly unknown[] }
    ).containerListeners = []
    manager.setContainerListeners(node)

    expect(win.removed).toEqual([])
    expect(doc.removed).toEqual([])
  })
})

describe('the tables are the only list of events', () => {
  it('covers every element and container name at runtime', () => {
    expect(eventNames).toContain('input')
    expect(containerEventNames).toContain('resize')
    expect(containerEventNames).toContain('visibilitychange')
  })
})
