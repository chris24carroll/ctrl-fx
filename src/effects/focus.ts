/**
 * Keyboard focus: moving it to an element, and giving it back afterwards.
 *
 * Giving it back is a pair, `rememberFocus` and `restoreFocus`, under a key the
 * caller chooses, because the element that had focus has no name to look it up
 * by: it is whatever `document.activeElement` was. A dialog remembers focus as
 * it opens, takes it, and restores it on closing, so the person lands where
 * they were.
 */
import { suspend, type Effect } from './effect'
import type { Result } from '../utils/result'

export type FocusElementError = {
  _type: 'FocusElementError'
  cause: 'ElementNotFound'
  selector: string
}

export function focusElementError(selector: string): FocusElementError {
  return { _type: 'FocusElementError', cause: 'ElementNotFound', selector }
}

/**
 * An effect describing a move of focus to the element matching `selector`.
 * An element that cannot take focus by default needs a `tabindex`, which `-1`
 * allows without putting it in the tab order. With `select`, the text of a
 * field that takes focus is selected too. With `caret`, the caret of a field is
 * put at that index.
 */
export function focusElement<State, Event>(
  selector: string,
  options: { select?: boolean; caret?: number } = {},
): Effect<State, Event, Result<void, FocusElementError>> {
  return suspend({
    _type: 'FocusElement',
    input: selector,
    ...(options.select === true ? { select: true } : {}),
    ...(options.caret !== undefined ? { caret: options.caret } : {}),
  })
}

/**
 * An effect describing a note of the element that has focus now, under `key`,
 * for `restoreFocus`. Nothing is noted when nothing but the page has focus,
 * and a second note under the same key replaces the first.
 */
export function rememberFocus<State, Event>(
  key: string,
): Effect<State, Event, void> {
  return suspend({ _type: 'RememberFocus', input: key })
}

/**
 * An effect describing a return of focus to the element noted under `key`, and
 * forgetting it. It does nothing if none was noted or the element has since
 * left the page.
 */
export function restoreFocus<State, Event>(
  key: string,
): Effect<State, Event, void> {
  return suspend({ _type: 'RestoreFocus', input: key })
}
