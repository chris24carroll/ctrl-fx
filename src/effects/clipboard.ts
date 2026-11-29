import { suspend, type Effect } from './effect'
import type { Result } from '../utils/result'

export type ClipboardError = {
  _type: 'ClipboardError'
  cause: 'NotAllowed' | 'NotSupported' | 'UnexpectedError'
  message: string
}

export function clipboardError(
  cause: ClipboardError['cause'],
  message: string,
): ClipboardError {
  return { _type: 'ClipboardError', cause, message }
}

/** An effect describing a clipboard text read. */
export function readClipboard<State, Event>(): Effect<
  State,
  Event,
  Result<string, ClipboardError>
> {
  return suspend({ _type: 'ReadClipboard', input: undefined })
}

/** An effect describing a clipboard write of `text`. */
export function writeClipboard<State, Event>(
  text: string,
): Effect<State, Event, Result<void, ClipboardError>> {
  return suspend({ _type: 'WriteClipboard', input: text })
}
