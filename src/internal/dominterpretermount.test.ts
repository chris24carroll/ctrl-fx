// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { toComponent } from '../index'
import { makeDom } from '../dom'
import { makeEffects } from '../effects'
import { manageComponent } from './cmpmgr'
import { domInterpreter } from './dominterpreter'
import { realStyleRegistry } from './styleregistry'
import type { RealWindow } from './realdom'

/**
 * Everything else exercising `ComponentManager` runs it against the testing
 * interpreter (see cmpmgr.test.ts) -- a real `document` and `domInterpreter`
 * have never driven it. This mounts a real application, dispatches a real
 * click, and checks the full loop: the DOM event reaches the handler, the
 * resulting effect updates state, and the real DOM is patched to match.
 */
describe('mounting an application against a real document', () => {
  it('reflects a real click through to a re-rendered real DOM', () => {
    type State = { clicks: number }
    const { div, button } = makeDom<State, never>()
    const { updateState } = makeEffects<State, never>()

    const app = (state: State) =>
      div(
        div(`clicks: ${state.clicks}`),
        button('bump').on(
          'click',
          updateState(s => ({ clicks: s.clicks + 1 })),
        ),
      )

    document.body.innerHTML = '<div id="app"></div>'
    manageComponent(
      toComponent(app, { clicks: 0 }),
      'app',
      window as unknown as RealWindow,
      domInterpreter,
      realStyleRegistry(),
    )

    const mount = document.getElementById('app') as HTMLElement
    expect(mount.textContent).toContain('clicks: 0')

    const buttonEl = mount.querySelector('button') as HTMLButtonElement
    buttonEl.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    buttonEl.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))

    expect(mount.textContent).toContain('clicks: 2')
  })
})
