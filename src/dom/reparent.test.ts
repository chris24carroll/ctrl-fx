import { describe, expect, it } from 'vitest'
import { makeDom } from './index'
import { fixedView } from './views'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

type S = { wrapped: boolean }
const dom = makeDom<S, never>()
const fx = makeEffects<S, never>()
const { _, div, span, section, button } = dom
const mk = (id: string) => fixedView<S, never>(id)(_(span(id)))

/**
 * A view or component keeps its identity when it moves, so re-parenting one --
 * wrapping a flat list in a container, say -- adopts the existing node rather
 * than rebuilding it. That adoption pulls the node out of the child list the
 * differ is walking, which is why compareNodeSequences derives its cursor from
 * the last node it kept instead of carrying a pointer that can be adopted away.
 *
 * Getting it wrong throws HierarchyRequestError in a browser ("the new child
 * element contains the parent") and hangs the fake DOM, since both end up
 * splicing an element into its own subtree.
 */
describe('re-parenting a view', () => {
  it('moves a view into a newly created wrapper', () => {
    const app = (s: S) =>
      div(
        button('wrap').on(
          'click',
          fx.updateState(x => ({ ...x, wrapped: !x.wrapped })),
        ),
        ...(s.wrapped ? [section(mk('A'))] : [mk('A')]),
      )
    const after = testApplication(app, { wrapped: false }).run(
      click(one('button')),
    )
    expect(after.find('span').map(s => s.childNodes)).toEqual([['A']])
    expect(after.find('section')).toHaveLength(1)
  })

  it('moves several views into a newly created wrapper', () => {
    const app = (s: S) =>
      div(
        button('wrap').on(
          'click',
          fx.updateState(x => ({ ...x, wrapped: !x.wrapped })),
        ),
        ...(s.wrapped
          ? [section(mk('A'), mk('B'), mk('C'))]
          : [mk('A'), mk('B'), mk('C')]),
      )
    const after = testApplication(app, { wrapped: false }).run(
      click(one('button')),
    )
    expect(after.find('span').map(s => s.childNodes)).toEqual([
      ['A'],
      ['B'],
      ['C'],
    ])
  })
})
