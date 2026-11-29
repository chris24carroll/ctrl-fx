import type { NavigationKind } from '../dom/events'

/**
 * The window event behind `navigated`: a plain event carrying how the location
 * changed. Built in one place because two parts make it -- the interpreter for
 * a push or a replace, the event manager for a traversal.
 */
export function navigatedEvent(kind: NavigationKind): Event {
  return Object.assign(new Event('navigated'), { kind })
}
