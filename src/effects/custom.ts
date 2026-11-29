/** The escape hatch: describing a call into a library the framework knows nothing about. */
import { suspend, type Effect } from './effect'
import type { Operation } from './operations'

/**
 * Creates a factory for effects that call an external library function. Use
 * this when you want to call a library whose logic would be too cumbersome or
 * impossible to reimplement using built-in effects. In production `f` is called
 * directly. In tests the `test` callback receives the arguments and a queue of
 * scripted return values (`data`), and must return `{ out, data }` where `data`
 * is the remaining queue after consuming one entry.
 *
 * @param f Production implementation. May return a Promise.
 * @param test Test-time implementation. Receives the scripted data queue and
 *   returns `{ out, data }` — `out` is the value to return, `data` is the
 *   remaining queue. Provide scripted values via `newTestData(queue)`.
 */
export function customEffect<State, Event, In, Out, Custom>(
  f: (args: In) => Out | Promise<Out>,
  test: (args: In, data: Custom) => { out: Out; data: Custom },
): (args: In) => Effect<State, Event, Out> {
  return (args: In) =>
    suspend({
      _type: 'CustomEffect',
      // The union pins the three type parameters to `unknown`, because an
      // interpreter switching on `_type` cannot know what any particular
      // custom effect traffics in. They were checked here, at the call to
      // `customEffect`, which is the only place they are knowable.
      input: { args, f, test },
    } as Operation<State, Event>)
}
