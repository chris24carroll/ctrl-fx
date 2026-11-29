/**
 * Things the browser does on the application's behalf that belong to no other
 * subject: the title bar, the app icon's badge, the console, saving a file, and
 * the notification permission.
 */
import { suspend, type Effect } from './effect'
import type { Permission } from './platform'

/** An effect describing a console log of `message`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function log<State, Event>(message: any): Effect<State, Event, void> {
  return suspend({ _type: 'Log', input: message })
}

/** An effect describing a `document.title` update. */
export function setDocumentTitle<State, Event>(
  title: string,
): Effect<State, Event, void> {
  return suspend({ _type: 'SetDocumentTitle', input: title })
}

/** An effect describing an app badge count update on the browser/OS icon. */
export function setAppBadge<State, Event>(
  count: number,
): Effect<State, Event, void> {
  return suspend({ _type: 'SetAppBadge', input: count })
}

/** An effect describing a clear of the app badge on the browser/OS icon. */
export function clearAppBadge<State, Event>(): Effect<State, Event, void> {
  return suspend({ _type: 'ClearAppBadge', input: undefined })
}

/** An effect describing a file download. */
export function download<State, Event>(
  filename: string,
  content: string,
  contentType: string = 'text/plain',
): Effect<State, Event, void> {
  return suspend({
    _type: 'Download',
    input: { filename, content, contentType },
  })
}

/** An effect describing a read of the current notification permission state. */
export function getNotificationPermission<State, Event>(): Effect<
  State,
  Event,
  Permission
> {
  return suspend({ _type: 'GetNotificationPermission', input: undefined })
}

/** An effect describing a notification permission request. */
export function requestNotificationPermission<State, Event>(): Effect<
  State,
  Event,
  Permission
> {
  return suspend({ _type: 'RequestNotificationPermission', input: undefined })
}
