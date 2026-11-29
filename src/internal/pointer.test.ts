import { describe, expect, it } from 'vitest'
import { fixedView, id, makeDom, nodeGroup } from '../dom'
import { makeEffects, type ElementRect } from '../effects'
import {
  click,
  firePointer,
  newTestData,
  one,
  testApplication,
} from '../testing'

/**
 * A drag as an app writes it: `pointerdown` on a grip starts one, the document
 * hears the moves and the end for as long as it lasts, and `measureElements`
 * says where the rows are.
 */

type State = {
  log: string[]
  dragging: number | null
  rects: readonly ElementRect[]
}

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const note = (what: string) =>
  fx.updateState(s => ({ ...s, log: [...s.log, what] }))

const view = (state: State) =>
  dom.div(
    dom
      .span(id('grip'))('grip')
      .on('pointerdown', p =>
        fx
          .updateState(s => ({ ...s, dragging: p.pointerId }))
          .and(
            note(`down ${p.clientX},${p.clientY} ${p.pointerType} ${p.button}`),
          ),
      ),
    dom
      .button(id('read'))('read')
      .on(
        'click',
        fx
          .measureElements('.row')
          .flatMap(rects => fx.updateState(s => ({ ...s, rects }))),
      ),
    dom.div(['class', 'row'], ['id', 'a'])('a'),
    dom.div(['class', 'row'], ['id', 'b'])('b'),
    dom.div(['class', 'row'])('c'),
    ...(state.dragging !== null
      ? [
          fixedView<State, never>('drag')(
            nodeGroup<State, never>()
              .on('pointermove', p => note(`move ${p.clientY}`))
              .on('pointerup', p =>
                note(`up ${p.pointerId}`).and(
                  fx.updateState(s => ({ ...s, dragging: null })),
                ),
              )
              .on('pointercancel', () =>
                note('cancel').and(
                  fx.updateState(s => ({ ...s, dragging: null })),
                ),
              ),
          ),
        ]
      : []),
  )

const initial: State = { log: [], dragging: null, rects: [] }

const start = (rects: Record<string, readonly ElementRect[]> = {}) =>
  testApplication<State>(view, initial, undefined, {
    ...newTestData(),
    elementRects: rects,
  })

describe('pointer events', () => {
  it('reach the element they were fired on, with the pointer read off them', () => {
    const after = start().run(
      firePointer(one('#grip'), 'pointerdown', {
        clientX: 5,
        clientY: 9,
        pointerType: 'touch',
      }),
    )
    expect(after.state.log).toEqual(['down 5,9 touch 0'])
    expect(after.state.dragging).toBe(1)
  })

  it('are heard at the document only while a view is listening there', () => {
    const idle = start().run(
      firePointer('document', 'pointermove', { clientY: 4 }),
    )
    expect(idle.state.log).toEqual([])

    const after = start().run(
      firePointer(one('#grip'), 'pointerdown', { pointerId: 7 }),
      firePointer('document', 'pointermove', { clientY: 40 }),
      firePointer('document', 'pointermove', { clientY: 55 }),
      firePointer('document', 'pointerup', { pointerId: 7 }),
      firePointer('document', 'pointermove', { clientY: 90 }),
    )
    expect(after.state.log).toEqual([
      'down 0,0 mouse 0',
      'move 40',
      'move 55',
      'up 7',
    ])
    expect(after.state.dragging).toBeNull()
  })

  it('are heard again by a second drag, once the first has ended', () => {
    const after = start().run(
      firePointer(one('#grip'), 'pointerdown', { pointerId: 1 }),
      firePointer('document', 'pointermove', { clientY: 10 }),
      firePointer('document', 'pointerup', { pointerId: 1 }),
      firePointer(one('#grip'), 'pointerdown', { pointerId: 2 }),
      firePointer('document', 'pointermove', { clientY: 20 }),
      firePointer('document', 'pointerup', { pointerId: 2 }),
    )
    expect(after.state.log).toEqual([
      'down 0,0 mouse 0',
      'move 10',
      'up 1',
      'down 0,0 mouse 0',
      'move 20',
      'up 2',
    ])
    expect(after.state.dragging).toBeNull()
  })

  it('end a drag when the browser cancels the pointer', () => {
    const after = start().run(
      firePointer(one('#grip'), 'pointerdown'),
      firePointer('document', 'pointercancel'),
    )
    expect(after.state.log).toEqual(['down 0,0 mouse 0', 'cancel'])
    expect(after.state.dragging).toBeNull()
  })
})

describe('measureElements', () => {
  it('reads the boxes the test data says the matching elements have', () => {
    const rects = [
      { id: 'a', top: 0, left: 0, width: 100, height: 20 },
      { id: 'b', top: 20, left: 0, width: 100, height: 20 },
    ]
    const after = start({ '.row': rects }).run(click(one('#read')))
    expect(after.state.rects).toEqual(rects)
  })

  it('reads none when the test data says nothing', () => {
    expect(start().run(click(one('#read'))).state.rects).toEqual([])
  })
})
