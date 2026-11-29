import { describe, expect, it } from 'vitest'
import { component, makeDom, nodeId } from './index'
import { view } from './views'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

type S = { show: boolean }
const dom = makeDom<S, never>()
const fx = makeEffects<S, never>()
const hide = fx.updateState(x => ({ ...x, show: false }))

/**
 * Removing a node has to take its real DOM with it. That is automatic for an
 * element or text node -- they own a real node, and `detach` removes it -- but
 * a component or view owns none, so its descendants' real nodes have to be
 * removed explicitly (see cmpmgr's removeNode).
 *
 * Getting this wrong is invisible in the vdom and obvious on screen: a
 * conditionally rendered view disappears from the tree and stays on the page,
 * and swapping one for different content in the same slot shows both.
 */
describe('removing a subtree', () => {
  it('plain element', () => {
    const app = (s: S) =>
      dom.div(
        dom.button('t').on('click', hide),
        ...(s.show ? [dom.span('gone?')] : []),
      )
    expect(
      testApplication(app, { show: true })
        .run(click(one('button')))
        .find('span'),
    ).toHaveLength(0)
  })

  it('view() subtree', () => {
    const v = view<S, unknown, never>('v', () => dom._(dom.span('gone?')))
    const app = (s: S) =>
      dom.div(
        dom.button('t').on('click', hide),
        ...(s.show ? [v(undefined)] : []),
      )
    expect(
      testApplication(app, { show: true })
        .run(click(one('button')))
        .find('span'),
    ).toHaveLength(0)
  })

  it('component subtree', () => {
    type CS = { n: number }
    type CE = { k: 'x' }
    const cDom = makeDom<CS, CE>()
    const child = component<CS, CE>(s => cDom._(cDom.span(`n:${s.n}`)), {
      n: 1,
    })
    const app = (s: S) =>
      dom.div(
        dom.button('t').on('click', hide),
        ...(s.show ? [dom.componentElem(child, nodeId('c'))] : []),
      )
    expect(
      testApplication(app, { show: true })
        .run(click(one('button')))
        .find('span'),
    ).toHaveLength(0)
  })

  it('view nested inside an element that is itself removed', () => {
    const v = view<S, unknown, never>('v', () => dom._(dom.span('gone?')))
    const app = (s: S) =>
      dom.div(
        dom.button('t').on('click', hide),
        ...(s.show ? [dom.section(v(undefined))] : []),
      )
    expect(
      testApplication(app, { show: true })
        .run(click(one('button')))
        .find('span'),
    ).toHaveLength(0)
  })

  it('view swapped for different content in the same slot', () => {
    const v = view<S, unknown, never>('v', () => dom._(dom.span('gone?')))
    const app = (s: S) =>
      dom.div(
        dom.button('t').on('click', hide),
        s.show ? v(undefined) : dom.p('replacement'),
      )
    const after = testApplication(app, { show: true }).run(click(one('button')))
    expect(after.find('p')).toHaveLength(1)
    expect(after.find('span')).toHaveLength(0)
  })
})
