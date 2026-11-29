/** The three synchronous browser dialogs. */
import { suspend, type Effect } from './effect'

/** An effect describing a browser alert dialog. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function alert<State, Event>(message: any): Effect<State, Event, void> {
  return suspend({ _type: 'Alert', input: message })
}

/**
 * An effect describing a browser confirm dialog.
 * @returns true if confirmed
 */
export function confirm<State, Event>(
  message: string,
): Effect<State, Event, boolean> {
  return suspend({ _type: 'Confirm', input: message })
}

/**
 * An effect describing a browser prompt dialog.
 * @returns the entered string, or null if cancelled
 */
export function prompt<State, Event>(
  message: string,
  defaultValue?: string,
): Effect<State, Event, string | null> {
  return suspend({ _type: 'Prompt', input: { message, default: defaultValue } })
}
