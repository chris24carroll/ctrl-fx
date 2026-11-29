import { describe, expect, it } from 'vitest'
import { id, makeDom } from '../dom'
import {
  preventDefault,
  stopPropagation,
  stopPropagationAndPreventDefault,
  type EventActions,
} from '../dom/events'
import { makeEffects, type Effect } from '../effects'
import {
  click,
  defaultTestConfig,
  newTestData,
  one,
  testApplication,
} from '../testing'
import type { RealWindow } from './realdom'
import { TaskRegistry } from './taskreg'
import { makeWindow } from './testing'
import { makeTestingInterpreter } from './testinginterpreter'

/**
 * The three shorthands for tagging a handler's effect with what the runtime
 * should do to the native event. Each wraps its effect in `async(effect, 0)`
 * before tagging it, so the actions reach the event manager while the handler
 * is still on the stack rather than whenever the effect happens to finish.
 *
 * The testing interpreter runs an `async` inner effect synchronously, ignoring
 * the delay, so the timing itself is not observable here -- what these check
 * is that the right actions come out and that the inner effect still runs.
 */

type State = { ran: string[] }

const dom = makeDom<State, never>()
const fx = makeEffects<State, never>()

/** Interprets `effect` and reports both what it produced and what it did. */
function run(effect: Effect<State, never, EventActions>) {
  const win = makeWindow()
  const { interpreter } = makeTestingInterpreter(
    newTestData(),
    win as unknown as RealWindow,
    defaultTestConfig(),
  )

  let state: State = { ran: [] }
  let actions: EventActions | undefined

  interpreter<State, never, EventActions>(
    effect,
    {
      onComplete: produced => {
        actions = produced
      },
      onFireEvent: () => {},
      getState: () => state,
      setState: next => {
        state = next
      },
      afterCommit: () => {},
    },
    new TaskRegistry(),
  )

  return { actions, ran: state.ran }
}

const mark = (name: string) =>
  fx.updateState(s => ({ ...s, ran: [...s.ran, name] }))

describe('tagging a handler effect with event actions', () => {
  it('asks for preventDefault', () => {
    expect(run(preventDefault(mark('a'))).actions).toEqual({
      preventDefault: true,
    })
  })

  it('asks for stopPropagation', () => {
    expect(run(stopPropagation(mark('a'))).actions).toEqual({
      stopPropagation: true,
    })
  })

  it('asks for both', () => {
    expect(run(stopPropagationAndPreventDefault(mark('a'))).actions).toEqual({
      stopPropagation: true,
      preventDefault: true,
    })
  })

  it.each([
    ['preventDefault', preventDefault<State, never>],
    ['stopPropagation', stopPropagation<State, never>],
    [
      'stopPropagationAndPreventDefault',
      stopPropagationAndPreventDefault<State, never>,
    ],
  ])('still runs the effect it was given (%s)', (_name, wrap) => {
    expect(run(wrap(mark('a'))).ran).toEqual(['a'])
  })
})

describe('what the runtime does with them', () => {
  // The fake DOM drops `defaultPrevented`, so only stopPropagation is visible
  // from outside: it is the one with a consequence for other listeners.
  const view = (state: State) =>
    dom
      .button(id('both'))(`ran:${state.ran.join(',')}`)
      .on('click', stopPropagation(mark('first')))
      .on('click', mark('second'))

  it('stops a second listener on the same element', () => {
    const after = testApplication<State>(view, { ran: [] }).run(
      click(one('#both')),
    )
    expect(after.state.ran).toEqual(['first'])
  })
})
