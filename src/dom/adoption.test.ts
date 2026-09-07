import { describe, expect, it } from 'vitest'
import { makeDom } from './index'
import { fixedView } from './views'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

/**
 * Known-broken, documented rather than silent. `it.fails` keeps the suite
 * green while these stand, and flips to failing the moment someone fixes one
 * -- which is the signal to delete the marker and keep the assertion.
 *
 * Both live in compareNodes' `removeOldAndAddNew`, which replaces an element
 * whose identity matched (same id, different tag):
 *
 *   const nextSibling = oldNode.nextSibling
 *   this.removeNode(oldNode, ...)
 *   const newInternalNode = this.convertNodeToInternalNode(newNode, ...)
 *   if (nextSibling) nextSibling.after(newInternalNode)
 *
 * Two problems. `after` puts the replacement one position too late, past the
 * sibling it should precede. And `nextSibling` is captured before a conversion
 * that can adopt an existing view or component -- possibly that very sibling --
 * leaving the anchor detached, so the new node is spliced into the subtree just
 * built. compareNodeSequences had the same adoption hazard and now derives its
 * anchor from the last node it kept; this function still does not.
 *
 * Both predate the 0.2.0 work: verified by reverting that change and seeing
 * identical failures.
 */

type S = { swapped: boolean }
const dom = makeDom<S, never>()
const fx = makeEffects<S, never>()
const { _, div, div_, p, span_, button_ } = dom
const viewA = fixedView<S, never>('A')(_(span_('A')))
const swap = fx.updateState((x: S) => ({ ...x, swapped: !x.swapped }))

describe('replacing an element that has a following sibling', () => {
  it('keeps the replacement in its original position', () => {
    const app = (s: S) =>
      div_(
        button_('swap').onClick(swap),
        ...(s.swapped
          ? [p(['id', 'slot'])('new'), span_('tail')]
          : [div(['id', 'slot'])('old'), span_('tail')]),
      )
    const after = testApplication(app, { swapped: false }).run(
      click(one('button')),
    )
    const kids = after
      .findOne('div')
      .childNodes.filter(n => typeof n !== 'string')
    expect(kids.map(k => (typeof k === 'string' ? k : k.tag))).toEqual([
      'button',
      'p',
      'span',
    ])
  })
})

describe('replacing an element whose successor is adopted by the replacement', () => {
  it('renders the replacement and moves the view into it', () => {
    const app = (s: S) =>
      div_(
        button_('swap').onClick(swap),
        ...(s.swapped
          ? [p(['id', 'slot'])(viewA)]
          : [div(['id', 'slot'])('old'), viewA]),
      )
    const after = testApplication(app, { swapped: false }).run(
      click(one('button')),
    )
    expect(after.find('p')).toHaveLength(1)
    expect(after.find('span').map(x => x.childNodes)).toEqual([['A']])
  })
})

describe('replacing an element whose successor is adopted, with more siblings after', () => {
  it('puts the replacement back in its own position, not at the end', () => {
    // The node after the replaced one is moved inside the replacement, so it
    // cannot be the anchor -- and there is still a sibling behind it, so
    // falling back to "append to the parent" would land the replacement last.
    const app = (s: S) =>
      div_(
        button_('swap').onClick(swap),
        ...(s.swapped
          ? [p(['id', 'slot'])(viewA), span_('tail')]
          : [div(['id', 'slot'])('old'), viewA, span_('tail')]),
      )
    const after = testApplication(app, { swapped: false }).run(
      click(one('button')),
    )
    const kids = after
      .findOne('div')
      .childNodes.filter(n => typeof n !== 'string')
    expect(kids.map(k => (typeof k === 'string' ? k : k.tag))).toEqual([
      'button',
      'p',
      'span',
    ])
  })
})
