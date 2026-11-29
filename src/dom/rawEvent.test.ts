import { describe, expect, it } from 'vitest'
import {
  decoders,
  type RawClickTarget,
  type RawFile,
  type RawFormTarget,
  type RawScrollTarget,
  type RawCustomEvent,
  type RawEvent,
  type RawPointerEvent,
  type RawTouchEvent,
} from './events'

/**
 * `RawEvent` mirrors the DOM's `Event` without importing it. That claim is only
 * worth anything if it stays true, so it is asserted here rather than in a
 * comment: a real event must be assignable to the mirror. Add a member the real
 * interface does not have, or get one's type wrong, and this stops compiling.
 *
 * The dependency is confined to this file. Nothing in `src/dom` imports a DOM
 * type; the test is where the two are allowed to meet.
 */
describe('RawEvent mirrors the platform', () => {
  it('accepts a real Event', () => {
    const real = new Event('ping', { bubbles: true, cancelable: true })
    const mirrored: RawEvent = real
    expect(mirrored.type).toBe('ping')
    expect(mirrored.bubbles).toBe(true)
  })

  it('accepts a real CustomEvent, detail and all', () => {
    const real = new CustomEvent('date-selected', {
      detail: { date: '2026-09-17' },
    })
    const mirrored: RawCustomEvent = real
    expect(mirrored.type).toBe('date-selected')
    expect(mirrored.detail).toEqual({ date: '2026-09-17' })
  })

  it('accepts a real File where RawFile is wanted', () => {
    const real = new File(['{"books":[]}'], 'export.json', {
      type: 'application/json',
    })
    const mirrored: RawFile = real
    expect(mirrored.name).toBe('export.json')
    expect(mirrored.type).toBe('application/json')
    expect(mirrored.size).toBe(12)
  })

  it('reads a real File through the mirror', async () => {
    // `text()` and `arrayBuffer()` are the reason the mirror carries methods
    // at all -- a name and a size would not let an app read anything.
    const real = new File(['{"books":[]}'], 'export.json')
    const mirrored: RawFile = real
    expect(await mirrored.text()).toBe('{"books":[]}')
    expect((await mirrored.arrayBuffer()).byteLength).toBe(12)
  })

  it('accepts a real FileList where the form target wants one', () => {
    // FileList is array-like and live, which is why the decoder copies it.
    // There is no DOM here to produce one, so this is the assignability claim.
    const asTarget = (files: FileList): RawFormTarget => ({
      value: '',
      checked: false,
      selectionStart: null,
      selectionEnd: null,
      files,
    })
    expect(asTarget).toBeDefined()
  })

  it('accepts a real Element where RawClickTarget is wanted', () => {
    // The document-click decoder calls `closest` on an event target, which is
    // an assertion at runtime -- so the shape it asserts has to match the real
    // one. The claim is about assignability, and there is no DOM here to build
    // an element from, so the function body is the whole assertion: it stops
    // compiling if `closest` drifts.
    const asClickTarget = (element: Element): RawClickTarget => element
    expect(asClickTarget).toBeDefined()
  })

  it('lets a decoder read detail straight through, by default', () => {
    // `detail` is `any`, like the real CustomEvent's. The integration author
    // is trusted to know what the component emits.
    const decode = (event: RawCustomEvent): string => event.detail.date
    expect(decode(new CustomEvent('x', { detail: { date: 'today' } }))).toBe(
      'today',
    )
  })

  it('forces narrowing when the author asks for it', () => {
    // The opt-in: same mirror, `unknown` detail, so a wrong assumption fails
    // here with a clear message rather than further downstream.
    const decode = (
      event: RawCustomEvent<unknown>,
    ): { date: string } | null => {
      const detail = event.detail
      // @ts-expect-error unknown until narrowed -- this is the point of opting in
      void detail.date
      return typeof detail === 'object' &&
        detail !== null &&
        typeof (detail as { date?: unknown }).date === 'string'
        ? { date: (detail as { date: string }).date }
        : null
    }
    expect(decode(new CustomEvent('x', { detail: { date: 'today' } }))).toEqual(
      {
        date: 'today',
      },
    )
    expect(decode(new CustomEvent('x', { detail: 42 }))).toBeNull()
  })

  it('can be satisfied by a plain object, with no DOM in sight', () => {
    // What a test double hands a decoder. If the mirror needed a real Event,
    // every test touching a listener would need a DOM.
    const fake: RawCustomEvent<{ id: number }> = {
      type: 'chosen',
      detail: { id: 7 },
      target: null,
      currentTarget: null,
      eventPhase: 2,
      bubbles: true,
      cancelable: true,
      composed: false,
      defaultPrevented: false,
      isTrusted: false,
      timeStamp: 0,
      composedPath: () => [],
      preventDefault: () => {},
      stopPropagation: () => {},
      stopImmediatePropagation: () => {},
    }
    expect(fake.detail.id).toBe(7)
  })
})

describe('RawTouchEvent mirrors the platform', () => {
  it('accepts a real TouchEvent', () => {
    // Type-level only: `TouchEvent` cannot be constructed outside a browser,
    // but assignability is the claim worth pinning, and that is checked here
    // at compile time. A wrong field type stops this file compiling.
    const assignable = (event: TouchEvent): RawTouchEvent => event
    expect(typeof assignable).toBe('function')
  })

  it('reads fingers still down on a move, and the lifted one on an end', () => {
    // The distinction RawTouchEvent documents: a touchend's finger is already
    // out of `touches`, so reading that list would hand the handler nothing.
    const finger = { clientX: 10, clientY: 20, pageX: 10, pageY: 20 }
    const event = {
      touches: [] as const,
      changedTouches: [finger] as const,
    } as unknown as RawTouchEvent

    expect(decoders.touchmove(event)).toEqual([])
    expect(decoders.touchend(event)).toEqual([finger])
  })

  it('copies the list, so a handler keeping the payload is unaffected', () => {
    // A real TouchList may be reused once the handler returns.
    const finger = { clientX: 1, clientY: 2, pageX: 1, pageY: 2 }
    const event = { touches: [finger] } as unknown as RawTouchEvent
    const decoded = decoders.touchstart(event)

    expect(decoded[0]).toMatchObject(finger)
    expect(decoded[0]).not.toBe(finger)
  })

  it('tells on touchstart whether what is under the finger scrolls sideways', () => {
    const scroller = (scrollLeft: number, parent: unknown = null) => ({
      scrollLeft,
      scrollWidth: 900,
      clientWidth: 300,
      parentElement: parent,
    })
    const touch = (target: unknown) =>
      decoders.touchstart({
        touches: [{ clientX: 1, clientY: 2, pageX: 1, pageY: 2, target }],
      } as unknown as RawTouchEvent)[0]!.scrollsSideways
    expect(touch(scroller(0))).toEqual({ left: false, right: true })
    expect(touch(scroller(300))).toEqual({ left: true, right: true })
    expect(touch(scroller(600))).toEqual({ left: true, right: false })
    // A scroller further up counts too; one that does not overflow does not.
    expect(
      touch({ ...scroller(0), scrollWidth: 300, parentElement: scroller(50) }),
    ).toEqual({ left: true, right: true })
    expect(touch(undefined)).toEqual({ left: false, right: false })
  })
})

describe('the change decoder reports chosen files', () => {
  const changeEvent = (target: Partial<RawFormTarget>): RawEvent =>
    ({
      type: 'change',
      target: { value: '', checked: false, ...target },
    }) as unknown as RawEvent

  it('hands over the files a file input carries', () => {
    const file = new File(['cover'], 'cover.png', { type: 'image/png' })
    const decoded = decoders.change(changeEvent({ files: [file] }))
    expect(decoded.files.map(f => f.name)).toEqual(['cover.png'])
  })

  it('reports no files for a control that has none', () => {
    // A textarea has no `files` property at all, and a file input with
    // nothing picked reports null. Both mean the same thing here.
    expect(decoders.change(changeEvent({})).files).toEqual([])
    expect(decoders.change(changeEvent({ files: null })).files).toEqual([])
  })

  it('copies the list, so a handler that keeps it is unaffected', () => {
    // A real FileList is live: the input empties it on the next pick.
    const file = new File(['x'], 'x.txt')
    const live = [file]
    const decoded = decoders.change(changeEvent({ files: live }))
    live.length = 0
    expect(decoded.files.map(f => f.name)).toEqual(['x.txt'])
  })

  it('still reports value and checked', () => {
    const decoded = decoders.change(
      changeEvent({ value: 'mobile', checked: true }),
    )
    expect(decoded.value).toBe('mobile')
    expect(decoded.checked).toBe(true)
  })
})

describe('the scroll decoder reads the offset off the element', () => {
  const scrollEvent = (target: unknown): RawEvent =>
    ({ type: 'scroll', target }) as unknown as RawEvent

  it('reports where the element is scrolled to', () => {
    // The event carries no offset -- it is on the element. Same situation as
    // `resize`, which is why the decoder reads the target rather than the
    // event.
    expect(
      decoders.scroll(scrollEvent({ scrollTop: 420, scrollLeft: 12 })),
    ).toEqual({ scrollTop: 420, scrollLeft: 12 })
  })

  it('reports zeroes for a target that has no offset', () => {
    // A handler was promised two numbers, so `undefined` must not reach it.
    for (const target of [null, undefined, {}]) {
      expect(decoders.scroll(scrollEvent(target))).toEqual({
        scrollTop: 0,
        scrollLeft: 0,
      })
    }
  })

  it('accepts a real Element where RawScrollTarget is wanted', () => {
    const asScrollTarget = (element: Element): RawScrollTarget => element
    expect(asScrollTarget).toBeDefined()
  })
})

describe('the drop, dragover and paste decoders report files', () => {
  const file = new File(['x'], 'x.png', { type: 'image/png' })
  const event = (extra: object, target: object = { tagName: 'DIV' }) =>
    ({ type: 'drop', target, ...extra }) as unknown as RawEvent

  it('hands over the files a drop carries', () => {
    const decoded = decoders.drop(event({ dataTransfer: { files: [file] } }))
    expect(decoded.files.map(f => f.name)).toEqual(['x.png'])
    expect(decoded.hasFiles).toBe(true)
    expect(decoded.target).toBe('other')
  })

  it('says a drag carries files before it has any to give', () => {
    const decoded = decoders.dragover(
      event({ dataTransfer: { files: [], types: ['Files'] } }),
    )
    expect(decoded.files).toEqual([])
    expect(decoded.hasFiles).toBe(true)
  })

  it('reads a paste from the clipboard, and says when it came to a field', () => {
    const decoded = decoders.paste(
      event({ clipboardData: { files: [file] } }, { tagName: 'TEXTAREA' }),
    )
    expect(decoded.files).toHaveLength(1)
    expect(decoded.target).toBe('field')
  })

  it('reports nothing for a text drag', () => {
    const decoded = decoders.drop(
      event({ dataTransfer: { files: [], types: ['text/plain'] } }),
    )
    expect(decoded.hasFiles).toBe(false)
  })
})

describe('the pointer decoders report pressure and the samples between events', () => {
  const event = (extra: object): RawPointerEvent =>
    ({
      type: 'pointermove',
      target: null,
      pointerId: 1,
      pointerType: 'pen',
      button: 0,
      clientX: 30,
      clientY: 40,
      ...extra,
    }) as unknown as RawPointerEvent

  it('reads the pressure, and says 0.5 when the device does not', () => {
    expect(decoders.pointerdown(event({ pressure: 0.8 })).pressure).toBe(0.8)
    expect(decoders.pointerdown(event({})).pressure).toBe(0.5)
  })

  it('has just its own position when the platform keeps no other samples', () => {
    expect(decoders.pointermove(event({ pressure: 0.2 })).coalesced).toEqual([
      { clientX: 30, clientY: 40, pressure: 0.2 },
    ])
  })

  it('hands over the coalesced samples, oldest first, each with its pressure', () => {
    const decoded = decoders.pointermove(
      event({
        pressure: 0.6,
        getCoalescedEvents: () => [
          { clientX: 10, clientY: 10, pressure: 0.1 },
          { clientX: 20, clientY: 25 },
          { clientX: 30, clientY: 40, pressure: 0.6 },
        ],
      }),
    )
    expect(decoded.coalesced).toEqual([
      { clientX: 10, clientY: 10, pressure: 0.1 },
      { clientX: 20, clientY: 25, pressure: 0.6 },
      { clientX: 30, clientY: 40, pressure: 0.6 },
    ])
  })
})
