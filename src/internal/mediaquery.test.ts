import { describe, expect, it } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects, taskId, type TaskId } from '../effects'
import {
  changeMediaQuery,
  click,
  newTestData,
  one,
  testApplication,
} from '../testing'

/**
 * `matchesMediaQuery` reads whether a query matches now; `subscribeToMediaQuery`
 * hears about it changing. The pair exists because a subscription says nothing
 * about the present, and an app has to render before the first change arrives.
 */

const DARK = '(prefers-color-scheme: dark)'
const WIDE = '(min-width: 768px)'

type State = {
  dark: boolean | undefined
  changes: boolean[]
  taskId: TaskId | undefined
}

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

const initial: State = { dark: undefined, changes: [], taskId: undefined }

/** A fixed id, so re-subscribing replaces instead of adding. */
const FIXED_TASK = taskId('dark-watch')

const read = fx
  .matchesMediaQuery(DARK)
  .flatMap(matches => fx.updateState(s => ({ ...s, dark: matches })))

const subscribe = fx
  .subscribeToMediaQuery(DARK, matches =>
    fx.updateState(s => ({ ...s, changes: [...s.changes, matches] })),
  )
  .flatMap(taskId => fx.updateState(s => ({ ...s, taskId })))

const view = (state: State) =>
  dom.div(
    dom.button(id('read'))('read').on('click', read),
    dom.button(id('subscribe'))('subscribe').on('click', subscribe),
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
      .on(
        'click',
        fx
          .subscribeToMediaQuery(
            DARK,
            matches =>
              fx.updateState(s => ({ ...s, changes: [...s.changes, matches] })),
            FIXED_TASK,
          )
          .void(),
      ),
    dom.p(`dark:${state.dark}`),
  )

const start = (matching: readonly string[] = []) =>
  testApplication<State>(view, initial, undefined, {
    ...newTestData(),
    mediaQueries: { matching },
  })

describe('matchesMediaQuery', () => {
  it('reports a query the test data was seeded with', () => {
    expect(start([DARK]).run(click(one('#read'))).state.dark).toBe(true)
  })

  it('reports false for a query that was not seeded', () => {
    expect(start([WIDE]).run(click(one('#read'))).state.dark).toBe(false)
  })

  it('reports false when nothing was seeded at all', () => {
    expect(start().run(click(one('#read'))).state.dark).toBe(false)
  })
})

describe('subscribeToMediaQuery', () => {
  it('hands the handler the new answer on a change', () => {
    const after = start().run(
      click(one('#subscribe')),
      changeMediaQuery(DARK, true),
    )
    expect(after.state.changes).toEqual([true])
  })

  it('reports each change in order', () => {
    const after = start().run(
      click(one('#subscribe')),
      changeMediaQuery(DARK, true),
      changeMediaQuery(DARK, false),
      changeMediaQuery(DARK, true),
    )
    expect(after.state.changes).toEqual([true, false, true])
  })

  it('says nothing about the present, only about changes', () => {
    // Seeded as matching, and no change has happened -- so the subscriber has
    // heard nothing. This is why the read exists alongside it.
    const after = start([DARK]).run(click(one('#subscribe')))
    expect(after.state.changes).toEqual([])
  })

  it('ignores a change to a query it did not subscribe to', () => {
    const after = start().run(
      click(one('#subscribe')),
      changeMediaQuery(WIDE, true),
    )
    expect(after.state.changes).toEqual([])
  })

  it('moves what a later read reports', () => {
    const after = start().run(changeMediaQuery(DARK, true), click(one('#read')))
    expect(after.state.dark).toBe(true)
  })

  it('stops delivering once the task is cancelled', () => {
    const after = start().run(
      click(one('#subscribe')),
      changeMediaQuery(DARK, true),
      click(one('#cancel')),
      changeMediaQuery(DARK, false),
    )
    expect(after.state.changes).toEqual([true])
  })

  it('replaces rather than adds when handed an existing task id', () => {
    // Two subscriptions under one id must leave one listener, not two --
    // otherwise a view that re-subscribes on every render doubles up.
    const after = start().run(
      click(one('#resubscribe')),
      click(one('#resubscribe')),
      changeMediaQuery(DARK, true),
    )
    expect(after.state.changes).toEqual([true])
  })

  it('hands back a task id', () => {
    expect(start().run(click(one('#subscribe'))).state.taskId).toBeDefined()
  })
})
