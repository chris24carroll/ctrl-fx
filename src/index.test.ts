import { describe, expect, it } from 'vitest'
import * as root from './index'
import * as lens from './utils/lens'

describe('the root entry point', () => {
  it('exports the lens utilities, the same functions as the module holds', () => {
    expect(root.lensFromProp).toBe(lens.lensFromProp)
    expect(root.lensFromPath).toBe(lens.lensFromPath)
    expect(root.composeLenses).toBe(lens.composeLenses)
  })

  it('exports lensFromProp ready to use', () => {
    type State = { location: string; clicks: number }
    const location: root.Lens<State, string> =
      root.lensFromProp<State>()('location')
    const state: State = { location: '/', clicks: 0 }

    expect(location.get(state)).toBe('/')
    expect(location.set(state, '/about')).toEqual({
      location: '/about',
      clicks: 0,
    })
  })
})
