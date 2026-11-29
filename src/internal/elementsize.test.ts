import { describe, expect, it } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects, taskId, type ElementSize, type TaskId } from '../effects'
import { mapState } from '../effects/transform'
import { lensFromProp } from '../utils/lens'
import {
  click,
  newTestData,
  one,
  resizeElement,
  testApplication,
} from '../testing'

/**
 * `measureElement` reads an element's size now; `observeElementSize` hears
 * about it changing. As with media queries, a subscription says nothing about
 * the present, so the two come as a pair.
 */

const BOX = '#box'
const OTHER = '#other'

type State = {
  size: ElementSize | undefined
  measured: boolean
  sizes: ElementSize[]
  taskId: TaskId | undefined
  subscribed: string
}

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const initial: State = {
  size: undefined,
  measured: false,
  sizes: [],
  taskId: undefined,
  subscribed: '',
}

const FIXED_TASK = taskId('box-watch')

const record = (size: ElementSize) =>
  fx.updateState(s => ({ ...s, sizes: [...s.sizes, size] }))

const read = (selector: string) =>
  fx
    .measureElement(selector)
    .flatMap(size => fx.updateState(s => ({ ...s, size, measured: true })))

const subscribe = (selector: string) =>
  fx.observeElementSize(selector, record).flatMap(result =>
    fx.updateState(s => ({
      ...s,
      taskId: result._tag === 'success' ? result.value : s.taskId,
      subscribed: result._tag,
    })),
  )

const view = (state: State) =>
  dom.div(
    dom.div(id('box'))('box'),
    dom.button(id('read'))('read').on('click', read(BOX)),
    dom.button(id('read-missing'))('read').on('click', read('#nope')),
    dom.button(id('subscribe'))('subscribe').on('click', subscribe(BOX)),
    dom
      .button(id('subscribe-missing'))('subscribe')
      .on('click', subscribe('#nope')),
    dom
      .button(id('cancel'))('cancel')
      .on(
        'click',
        fx
          .getState()
          .flatMap(s =>
            s.taskId === undefined ? fx.noop() : fx.cancelTask(s.taskId),
          ),
      ),
    dom
      .button(id('resubscribe'))('resubscribe')
      .on('click', fx.observeElementSize(BOX, record, FIXED_TASK).void()),
    dom.p(`measured:${state.measured}`),
  )

const start = (elementSizes: Record<string, ElementSize> = {}) =>
  testApplication<State>(view, initial, undefined, {
    ...newTestData(),
    elementSizes,
  })

const size = (
  width: number,
  height = 10,
  scrollWidth = width,
): ElementSize => ({
  width,
  height,
  scrollWidth,
  scrollHeight: height,
})

describe('measureElement', () => {
  it('reads the size the test data was seeded with', () => {
    const after = start({ [BOX]: size(120, 30, 200) }).run(click(one('#read')))
    expect(after.state.size).toEqual(size(120, 30, 200))
  })

  it('reads zeros for an element that is there but was not seeded', () => {
    const after = start().run(click(one('#read')))
    expect(after.state.size).toEqual(size(0, 0, 0))
  })

  it('reads undefined when nothing matches, whatever was seeded', () => {
    const after = start({ '#nope': size(5) }).run(click(one('#read-missing')))
    expect(after.state.measured).toBe(true)
    expect(after.state.size).toBeUndefined()
  })

  it('moves with a resize', () => {
    const after = start().run(
      resizeElement(BOX, { width: 80, scrollWidth: 150 }),
      click(one('#read')),
    )
    expect(after.state.size).toEqual({
      width: 80,
      height: 0,
      scrollWidth: 150,
      scrollHeight: 0,
    })
  })

  it('keeps the fields a later resize leaves out', () => {
    const after = start().run(
      resizeElement(BOX, { width: 80, height: 20 }),
      resizeElement(BOX, { width: 90 }),
      click(one('#read')),
    )
    expect(after.state.size).toMatchObject({ width: 90, height: 20 })
  })
})

describe('observeElementSize', () => {
  it('hands the handler the new size on a change', () => {
    const after = start().run(
      click(one('#subscribe')),
      resizeElement(BOX, { width: 50, scrollWidth: 70 }),
    )
    expect(after.state.sizes).toEqual([
      { width: 50, height: 0, scrollWidth: 70, scrollHeight: 0 },
    ])
  })

  it('reports each change in order', () => {
    const after = start().run(
      click(one('#subscribe')),
      resizeElement(BOX, { width: 1 }),
      resizeElement(BOX, { width: 2 }),
      resizeElement(BOX, { width: 3 }),
    )
    expect(after.state.sizes.map(s => s.width)).toEqual([1, 2, 3])
  })

  it('says nothing about the present, only about changes', () => {
    const after = start({ [BOX]: size(99) }).run(click(one('#subscribe')))
    expect(after.state.sizes).toEqual([])
  })

  it('ignores a change to an element it did not subscribe to', () => {
    const after = start().run(
      click(one('#subscribe')),
      resizeElement(OTHER, { width: 5 }),
    )
    expect(after.state.sizes).toEqual([])
  })

  it('stops delivering once the task is cancelled', () => {
    const after = start().run(
      click(one('#subscribe')),
      resizeElement(BOX, { width: 1 }),
      click(one('#cancel')),
      resizeElement(BOX, { width: 2 }),
    )
    expect(after.state.sizes.map(s => s.width)).toEqual([1])
  })

  it('replaces rather than adds when handed an existing task id', () => {
    const after = start().run(
      click(one('#resubscribe')),
      click(one('#resubscribe')),
      resizeElement(BOX, { width: 1 }),
    )
    expect(after.state.sizes).toHaveLength(1)
  })

  it('hands back a task id', () => {
    const after = start().run(click(one('#subscribe')))
    expect(after.state.subscribed).toBe('success')
    expect(after.state.taskId).toBeDefined()
  })

  it('fails, without subscribing, when nothing matches', () => {
    const after = start().run(
      click(one('#subscribe-missing')),
      resizeElement('#nope', { width: 1 }),
    )
    expect(after.state.subscribed).toBe('failure')
    expect(after.state.sizes).toEqual([])
  })
})

describe('through mapState', () => {
  type Outer = { inner: State }

  it('runs the handler against the slice', () => {
    const lens = lensFromProp<Outer>()('inner')
    const outerDom = makeDom<Outer, never>()
    const t = testApplication<Outer>(
      () =>
        outerDom.div(
          outerDom.div(id('box'))('box'),
          outerDom
            .button(id('subscribe'))('subscribe')
            .on('click', mapState(subscribe(BOX), lens)),
        ),
      { inner: initial },
    ).run(click(one('#subscribe')), resizeElement(BOX, { width: 7 }))
    expect(t.state.inner.sizes.map(s => s.width)).toEqual([7])
  })
})
