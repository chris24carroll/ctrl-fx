import { describe, expect, it } from 'vitest'
import {
  savedScrollFrom,
  scrollStateKey,
  withSavedScroll,
  type ScrollPosition,
} from './scroll'

/**
 * The scroll offset the framework records on a history entry has to survive a
 * round trip through `history.state`: written by the interpreter on a push,
 * read back by the popstate decoder on a traversal. These are the two halves
 * of that, and the DOM interpreter is the only thing between them.
 */

const position: ScrollPosition = { top: 420, left: 12 }

describe('recording a scroll offset on a history entry', () => {
  it('reads back what was written', () => {
    expect(savedScrollFrom(withSavedScroll(null, position))).toEqual(position)
  })

  it('keeps what was already on the entry', () => {
    const written = withSavedScroll({ mine: 'kept' }, position) as Record<
      string,
      unknown
    >
    expect(written.mine).toBe('kept')
    expect(savedScrollFrom(written)).toEqual(position)
  })

  it('namespaces the key, so an app storing its own values is unaffected', () => {
    const written = withSavedScroll({ scroll: 'mine' }, position) as Record<
      string,
      unknown
    >
    expect(written.scroll).toBe('mine')
    expect(scrollStateKey).toBe('ctrl-fx:scroll')
  })

  it('copies the position rather than holding the caller’s object', () => {
    const mutable = { top: 1, left: 2 }
    const written = withSavedScroll(null, mutable)
    mutable.top = 99
    expect(savedScrollFrom(written)).toEqual({ top: 1, left: 2 })
  })

  it('replaces a non-object state rather than throwing', () => {
    expect(savedScrollFrom(withSavedScroll('a string', position))).toEqual(
      position,
    )
  })
})

describe('reading an offset off an entry that has none', () => {
  // Every shape the popstate decoder can be handed: the entry the app loaded
  // on, an entry pushed before the app opted in, and a state object written by
  // something other than ctrl-fx.
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'manual'],
    ['a number', 7],
    ['an unrelated object', { page: 3 }],
    ['the key holding null', { [scrollStateKey]: null }],
    ['the key holding a string', { [scrollStateKey]: 'top' }],
    ['the key missing top', { [scrollStateKey]: { left: 0 } }],
    [
      'the key with a non-numeric top',
      { [scrollStateKey]: { top: '0', left: 0 } },
    ],
  ])('returns undefined for %s', (_name, state) => {
    expect(savedScrollFrom(state)).toBeUndefined()
  })
})
