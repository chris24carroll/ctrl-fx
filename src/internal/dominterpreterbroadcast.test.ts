import { afterEach, describe, expect, it } from 'vitest'
import { makeEffects, type Effect, type TaskId } from '../effects'
import { domInterpreter } from './dominterpreter'
import { TaskRegistry } from './taskreg'

/**
 * `SubscribeToBroadcastChannel` against the real interpreter.
 *
 * Almost nothing in `dominterpreter.ts` can be reached without a browser, but
 * this case can: `BroadcastChannel` is a Node global, and the subscription
 * path touches no window. That matters because the testing interpreter models
 * subscriptions with its own registry rather than channels, so what it proves
 * about re-subscribing says nothing about what production does.
 *
 * A channel does not receive its own posted messages, so every test here
 * sends from a separate one, and delivery is asynchronous.
 */

type State = { seen: string[] }

const fx = makeEffects<State, never>()

const record = (message: unknown) =>
  fx.updateState(s => ({ ...s, seen: [...s.seen, String(message)] }))

const senders: BroadcastChannel[] = []
const registries: TaskRegistry[] = []

afterEach(() => {
  // A channel left open keeps the event loop alive and leaks into the next
  // test, which is the very thing being measured here.
  senders.splice(0).forEach(channel => channel.close())
  registries.splice(0).forEach(registry => registry.cancelAll())
})

function driver() {
  let state: State = { seen: [] }
  const registry = new TaskRegistry()
  registries.push(registry)

  return {
    run: <A>(effect: Effect<State, never, A>): A | undefined => {
      let out: A | undefined
      domInterpreter<State, never, A>(
        effect,
        {
          onComplete: a => {
            out = a
          },
          onFireEvent: () => {},
          getState: () => state,
          setState: next => {
            state = next
          },
          afterCommit: () => {},
        },
        registry,
      )
      return out
    },
    seen: () => state.seen,
  }
}

/** Posts on `channel` from outside, then waits for delivery. */
async function post(channel: string, message: unknown): Promise<void> {
  const sender = new BroadcastChannel(channel)
  senders.push(sender)
  sender.postMessage(message)
  await new Promise(resolve => setTimeout(resolve, 10))
}

describe('subscribing to a broadcast channel', () => {
  it('delivers a message to the handler', async () => {
    const d = driver()
    d.run(fx.subscribeToBroadcastChannel('deliver', record))
    await post('deliver', 'hello')
    expect(d.seen()).toEqual(['hello'])
  })

  it('hands back a task id', () => {
    const d = driver()
    expect(d.run(fx.subscribeToBroadcastChannel('ids', record))).toBeDefined()
  })

  it('stops delivering once the task is cancelled', async () => {
    const d = driver()
    const id = d.run(fx.subscribeToBroadcastChannel('cancelled', record))
    d.run(fx.cancelTask(id as TaskId))
    await post('cancelled', 'hello')
    expect(d.seen()).toEqual([])
  })

  it('replaces rather than adds when handed an existing task id', async () => {
    // The bug this pins: `TaskRegistry.set` overwrites an entry without
    // running the cleanup it replaces, so without an explicit cancel the
    // first channel stayed open and delivered alongside the second -- and
    // nothing held its id any more, so it could never be closed.
    const d = driver()
    const id = taskFor(d, 'replaced')
    d.run(fx.subscribeToBroadcastChannel('replaced', record, id))
    await post('replaced', 'hello')
    expect(d.seen()).toEqual(['hello'])
  })

  it('leaves no channel behind when replaced twice', async () => {
    const d = driver()
    const id = taskFor(d, 'thrice')
    d.run(fx.subscribeToBroadcastChannel('thrice', record, id))
    d.run(fx.subscribeToBroadcastChannel('thrice', record, id))
    await post('thrice', 'hello')
    expect(d.seen()).toEqual(['hello'])
  })
})

/** Subscribes once and returns the id, for a test that then re-subscribes. */
function taskFor(d: ReturnType<typeof driver>, channel: string): TaskId {
  return d.run(fx.subscribeToBroadcastChannel(channel, record)) as TaskId
}
