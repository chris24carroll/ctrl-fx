import { describe, expect, it } from 'vitest'
import { makeDom } from './index'
import {
  decoders,
  type EventName,
  type RawCustomEvent,
  type RawEvent,
  type RawEventFor,
} from './events'
import { noop } from '../effects'

/**
 * Supporting a web component takes no framework support: `element(tag)` makes
 * the node, `prop` passes it objects, and `onCustom` listens for whatever it
 * dispatches. Nothing here is a special case — these are the same functions an
 * ordinary `div` uses.
 */

type State = { chosen: string | null }
/**
 * Named `AppEvent`, not `Event`. The framework's type parameters are
 * `<State, Event>`, and a local alias called `Event` shadows the DOM's — which
 * silently turned the platform assertions below into `never extends …`, i.e.
 * `never`, and made them pass for the wrong reason.
 */
type AppEvent = never

const { div, element } = makeDom<State, AppEvent>()
const effect = noop<State, AppEvent>()

describe('integrating a web component', () => {
  it('is an ordinary element with an ordinary tag', () => {
    const picker = element('my-datepicker')(['locale', 'en-GB'])()
    expect(picker._type).toBe('Element')
    expect(picker.tag).toBe('my-datepicker')
    expect(picker.attrs).toEqual([{ name: 'locale', value: 'en-GB' }])
  })

  it('takes objects through prop, as web components expect', () => {
    // Attributes are strings; anything richer has to be a property.
    const picker = element('my-datepicker')().prop('range', {
      from: '2026-01-01',
      to: '2026-12-31',
    })
    expect(picker.props).toEqual([
      { name: 'range', value: { from: '2026-01-01', to: '2026-12-31' } },
    ])
  })

  it('listens for an event the framework has never heard of', () => {
    const picker = element('my-datepicker')().onCustom(
      'date-selected',
      event => String(event.detail.date),
      () => effect,
    )

    const [listener] = picker.listeners
    expect(listener.kind).toBe('custom')
    expect(listener.type).toBe('date-selected')

    // The decoder is what the runtime will run against the real event.
    if (listener.kind !== 'custom')
      throw new Error('expected a custom listener')
    expect(
      listener.decode(
        new CustomEvent('date-selected', {
          detail: { date: '2026-09-17' },
        }),
      ),
    ).toBe('2026-09-17')
  })

  it('infers the handler payload from the decoder', () => {
    // No annotation on `chosen`: it is whatever `decode` returned.
    element('my-datepicker')().onCustom(
      'date-selected',
      (event): { date: string } => ({ date: String(event.detail.date) }),
      chosen => {
        const date: string = chosen.date
        void date
        // @ts-expect-error the payload is what the decoder returned, nothing more
        void chosen.nope
        return effect
      },
    )
  })

  it('sits anywhere an element sits, with no special case', () => {
    const tree = div('before', element('my-widget')(), 'after')
    expect(tree.children.map(c => c._type)).toEqual(['Text', 'Element', 'Text'])
  })
})

describe('the decoder table', () => {
  it('is the single source of the event surface', () => {
    // EventName is the table's keys, so a name that is not in it is not an
    // event -- there is no second list to forget to update.
    const names = Object.keys(decoders).sort()
    expect(names).toEqual([
      'blur',
      'change',
      'click',
      'compositionend',
      'compositionstart',
      'dragover',
      'drop',
      'focus',
      'input',
      'keydown',
      'keyup',
      'paste',
      'pointercancel',
      'pointerdown',
      'pointermove',
      'pointerup',
      'scroll',
      'submit',
      'touchcancel',
      'touchend',
      'touchmove',
      'touchstart',
    ])
    const assertName: EventName = 'keydown'
    expect(names).toContain(assertName)
  })

  it('decodes an event into the payload its handler is promised', () => {
    // What the runtime will do: take the raw event, run the table's decoder.
    // No DOM needed -- RawEvent is structural, so a literal will do.
    const raw: RawEvent = {
      type: 'input',
      target: {
        value: 'typed',
        checked: false,
        selectionStart: 2,
        selectionEnd: 4,
      },
      currentTarget: null,
      eventPhase: 2,
      bubbles: true,
      cancelable: false,
      composed: false,
      defaultPrevented: false,
      isTrusted: true,
      timeStamp: 0,
      composedPath: () => [],
      preventDefault: () => {},
      stopPropagation: () => {},
      stopImmediatePropagation: () => {},
    }
    expect(decoders.input(raw)).toEqual({
      value: 'typed',
      selectionStart: 2,
      selectionEnd: 4,
    })
  })

  it('agrees with the platform about which event each name delivers', () => {
    // The one unchecked step in the table is the claim that `keydown` really
    // delivers a KeyboardEvent. lib.dom already knows that, so the claim is
    // asserted against it rather than against MDN by eye -- at the type level,
    // so it needs no DOM to run. A wrong mapping makes one of these `false`,
    // and `true` is not assignable to `false`.
    //
    // This file is the only place a DOM type appears; src/dom has none.
    type Satisfies<Platform, Expected> = Platform extends Expected
      ? true
      : false

    const mapping: [
      Satisfies<KeyboardEvent, RawEventFor<'keydown'>>,
      Satisfies<KeyboardEvent, RawEventFor<'keyup'>>,
      Satisfies<MouseEvent, RawEventFor<'click'>>,
      Satisfies<Event, RawEventFor<'input'>>,
      Satisfies<Event, RawEventFor<'change'>>,
      Satisfies<CustomEvent, RawCustomEvent>,
      Satisfies<PointerEvent, RawEventFor<'pointerdown'>>,
      Satisfies<PointerEvent, RawEventFor<'pointermove'>>,
      Satisfies<PointerEvent, RawEventFor<'pointerup'>>,
      Satisfies<PointerEvent, RawEventFor<'pointercancel'>>,
    ] = [true, true, true, true, true, true, true, true, true, true]

    expect(mapping).toHaveLength(10)
  })
})
