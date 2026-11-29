import { describe, expect, it } from 'vitest'
import { _ } from './views'
import {
  containerDecoders,
  type RawDocument,
  type RawEvent,
  type RawPopStateEvent,
  type RawWindow,
} from './events'
import { noop } from '../effects'
import { formatLocation } from '../utils/url/location'

type State = { n: number }
type AppEvent = never

const handler = noop<State, AppEvent>()

const fakeWindow = (overrides: Partial<RawWindow> = {}): RawWindow => ({
  innerWidth: 1024,
  innerHeight: 768,
  location: {
    protocol: 'https:',
    hostname: 'example.com',
    port: '',
    pathname: '/books/42',
    search: '?sort=title',
    hash: '',
  },
  ...overrides,
})

const fakeEvent = (type: string): RawEvent => ({ type }) as unknown as RawEvent

describe('a view carries its own window wiring', () => {
  it('attaches a listener to the group, not to any node', () => {
    const group = _<State, AppEvent>('content').on('resize', () => handler)
    expect(group.listeners.map(l => l.type)).toEqual(['resize'])
    expect(group.nodes).toHaveLength(1)
  })

  it('appends without mutating, so chaining builds up', () => {
    const once = _<State, AppEvent>('x').on('resize', () => handler)
    const twice = once.on('online', handler)
    expect(once.listeners).toHaveLength(1)
    expect(twice.listeners.map(l => l.type)).toEqual(['resize', 'online'])
  })

  it('refuses an event that is not a container event', () => {
    // @ts-expect-error `submit` is an element event -- it has no container form
    expect(() => _<State, AppEvent>('x').on('submit', handler)).toBeDefined()
  })

  it('requires an effect for payload-free events and a function otherwise', () => {
    // Bound first so each call fits on one line -- a `@ts-expect-error` binds
    // to the following line, and a wrapped call puts the error on a later one.
    const group = _<State, AppEvent>('x')
    // @ts-expect-error `resize` hands the handler dimensions, so it needs a function
    group.on('resize', handler)
    // @ts-expect-error `online` has no payload, so it takes the effect directly
    group.on('online', () => handler)
    expect(group.listeners).toEqual([])
  })
})

describe('the table says where each event attaches', () => {
  it('splits window events from document events', () => {
    const targets = Object.fromEntries(
      Object.entries(containerDecoders).map(([k, v]) => [k, v.target]),
    )
    expect(targets).toEqual({
      resize: 'window',
      popstate: 'window',
      locationchange: 'window',
      navigated: 'window',
      hashchange: 'window',
      online: 'window',
      offline: 'window',
      click: 'document',
      visibilitychange: 'document',
      keydown: 'document',
      keyup: 'document',
      pointermove: 'document',
      pointerup: 'document',
      pointercancel: 'document',
      dragover: 'document',
      drop: 'document',
      paste: 'document',
      // Neither: a lifecycle moment, not something the platform fires.
      mount: 'lifecycle',
    })
  })
})

describe('mount is registered like an event but is not one', () => {
  it('takes the effect directly, as any payload-free entry does', () => {
    const group = _<State, AppEvent>('x').on('mount', handler)
    expect(group.listeners.map(l => l.type)).toEqual(['mount'])
  })

  it('refuses a function, since there is nothing to hand one', () => {
    const group = _<State, AppEvent>('x')
    // @ts-expect-error `mount` has no payload
    group.on('mount', () => handler)
    expect(group.listeners).toEqual([])
  })

  it('has no target for a decoder to read', () => {
    expect(containerDecoders.mount.decode).toBeNull()
  })
})

describe('decoders read the payload off the target, not the event', () => {
  it('resize reads the dimensions from the window', () => {
    // The event itself carries nothing. This is the case that forced the
    // target to be passed to the decoder at all.
    expect(
      containerDecoders.resize.decode(fakeEvent('resize'), fakeWindow()),
    ).toEqual({ width: 1024, height: 768 })
  })

  it('locationchange parses the location from the window', () => {
    const loc = containerDecoders.locationchange.decode(
      fakeEvent('locationchange'),
      fakeWindow(),
    )
    expect(formatLocation(loc)).toBe('/books/42?sort=title')
  })

  it('navigated pairs the location with how it changed', () => {
    const decode = (kind?: 'push' | 'replace' | 'pop') =>
      containerDecoders.navigated.decode(
        { ...fakeEvent('navigated'), kind },
        fakeWindow(),
      )
    expect(formatLocation(decode('replace').location)).toBe(
      '/books/42?sort=title',
    )
    expect(decode('replace').kind).toBe('replace')
    expect(decode('pop').kind).toBe('pop')
    // An event with no kind is a push, the commonest way to arrive.
    expect(decode().kind).toBe('push')
  })

  it('hashchange parses the location, fragment included, from the window', () => {
    const window = fakeWindow()
    const loc = containerDecoders.hashchange.decode(fakeEvent('hashchange'), {
      ...window,
      location: { ...window.location, hash: '#users/42?tab=2' },
    })
    expect(formatLocation(loc)).toBe('/books/42?sort=title#users/42?tab=2')
    expect(loc.fragment?.path.elems).toEqual(['users', '42'])
    expect(loc.fragment?.queryParams.map(q => q.name)).toEqual(['tab'])
  })

  it('visibilitychange reads its state from the document', () => {
    const doc: RawDocument = { visibilityState: 'hidden' }
    expect(
      containerDecoders.visibilitychange.decode(
        fakeEvent('visibilitychange'),
        doc,
      ),
    ).toBe('hidden')
  })

  it('popstate combines the window location with a flag off the event', () => {
    const event = {
      type: 'popstate',
      hasUAVisualTransition: true,
    } as unknown as RawPopStateEvent
    const info = containerDecoders.popstate.decode(event, fakeWindow())
    expect(info.hasUAVisualTransition).toBe(true)
    expect(formatLocation(info.location)).toBe('/books/42?sort=title')
  })

  it('reads hasUAVisualTransition as false when the browser omits it', () => {
    // Absent means the browser does not report it, and the safe reading is
    // that it did not animate -- so we do.
    const info = containerDecoders.popstate.decode(
      fakeEvent('popstate') as RawPopStateEvent,
      fakeWindow(),
    )
    expect(info.hasUAVisualTransition).toBe(false)
  })

  it('click answers whether it landed inside a given selector', () => {
    // The real `closest` walks up from the target, so a click on a child of
    // the anchor is inside it. The fake stands in for that walk.
    const event = {
      type: 'click',
      target: {
        closest: (selector: string) => (selector === '.anchor' ? {} : null),
      },
    } as unknown as RawEvent
    const doc: RawDocument = { visibilityState: 'visible' }
    const info = containerDecoders.click.decode(event, doc)
    expect(info.inside('.anchor')).toBe(true)
    expect(info.inside('.somewhere-else')).toBe(false)
  })

  it('click answers false for a target that cannot be asked', () => {
    // A click can land on the document itself, which has no `closest`. The
    // useful reading is that it landed inside nothing, not that it threw.
    const doc: RawDocument = { visibilityState: 'visible' }
    for (const target of [null, undefined, 'div', {}]) {
      const event = { type: 'click', target } as unknown as RawEvent
      expect(containerDecoders.click.decode(event, doc).inside('.anchor')).toBe(
        false,
      )
    }
  })

  it('decodes a document keydown exactly as an element keydown does', () => {
    const event = {
      type: 'keydown',
      key: 'Escape',
      code: 'Escape',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: true,
    }
    const doc: RawDocument = { visibilityState: 'visible' }
    expect(containerDecoders.keydown.decode(event as never, doc)).toEqual({
      key: 'Escape',
      code: 'Escape',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: true,
      // The event names no target here, which reads as the page itself.
      target: 'other',
    })
  })
})
