/** Talking to the application's other tabs over a BroadcastChannel. */
import { suspend, type Effect } from './effect'
import type { TaskId } from './platform'

/** An effect describing a BroadcastChannel message post. */
export function postBroadcastMessage<State, Event>(
  channel: string,
  message: unknown,
): Effect<State, Event, void> {
  return suspend({ _type: 'PostBroadcastMessage', input: { channel, message } })
}

/**
 * An effect describing a BroadcastChannel subscription, with `handler` called for each message received.
 * @returns a TaskId that can be used to cancel the subscription
 */
export function subscribeToBroadcastChannel<State, Event>(
  channel: string,
  handler: (message: unknown) => Effect<State, Event, void>,
  taskId: TaskId | undefined = undefined,
): Effect<State, Event, TaskId> {
  return suspend({
    _type: 'SubscribeToBroadcastChannel',
    input: { channel, handler, taskId },
  })
}
