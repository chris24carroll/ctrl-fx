import { describe, expect, it } from 'vitest'
import { makeDom } from './index'
import { fixedView } from './views'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

/**
 * Replacing an element whose identity matched but whose tag changed, which
 * `compareNodes` cannot do in place.
 *
 * The replacement has to land in the position the old element held, and the
 * node it anchors against has to still be attached when it does. Converting
 * the new node can adopt an existing view or component -- including the old
 * element's own next sibling -- so an anchor chosen before the conversion may
 * be gone by the time it is used.
 */

type S = { swapped: boolean }
const dom = makeDom<S, never>()
const fx = makeEffects<S, never>()
const { _, div, p, span, button } = dom
const viewA = fixedView<S, never>('A')(_(span('A')))
const swap = fx.updateState((x: S) => ({ ...x, swapped: !x.swapped }))

describe('replacing an element that has a following sibling', () => {
  it('keeps the replacement in its original position', () => {
    const app = (s: S) =>
      div(
        button('swap').on('click', swap),
        ...(s.swapped
          ? [p(['id', 'slot'])('new'), span('tail')]
          : [div(['id', 'slot'])('old'), span('tail')]),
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
      div(
        button('swap').on('click', swap),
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
      div(
        button('swap').on('click', swap),
        ...(s.swapped
          ? [p(['id', 'slot'])(viewA), span('tail')]
          : [div(['id', 'slot'])('old'), viewA, span('tail')]),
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
