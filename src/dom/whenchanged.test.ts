import { describe, expect, it } from 'vitest'
import { id, makeDom } from '../dom'
import { makeEffects } from '../effects'
import { click, one, testApplication } from '../testing'

type State = {
  readonly club: string
  readonly clicks: number
  readonly show: boolean
  readonly loads: readonly string[]
}

const { _, div, button, view } = makeDom<State, never>()
const fx = makeEffects<State, never>()

const initial: State = { club: 'a', clicks: 0, show: true, loads: [] }

const loaded = (club: string) =>
  fx.updateState(s => ({ ...s, loads: [...s.loads, club] }))

const controls = [
  button(id('b'))('b').on(
    'click',
    fx.updateState(s => ({ ...s, club: 'b' })),
  ),
  button(id('bump'))('bump').on(
    'click',
    fx.updateState(s => ({ ...s, clicks: s.clicks + 1 })),
  ),
  button(id('toggle'))('toggle').on(
    'click',
    fx.updateState(s => ({ ...s, show: !s.show })),
  ),
]

// The key is the club alone, though the view's params carry the clicks too,
// so the view re-renders when either changes.
const page = view<{ club: string; clicks: number }>('page', p =>
  _(div(`${p.club}:${p.clicks}`)).whenChanged(p.club, loaded(p.club)),
)

const withView = (state: State) =>
  div(
    ...controls,
    ...(state.show ? [page({ club: state.club, clicks: state.clicks })] : []),
  )

describe('whenChanged on a view', () => {
  it('runs when the view is first mounted', () => {
    expect(testApplication<State>(withView, initial).state.loads).toEqual(['a'])
  })

  it('runs again when the key changes', () => {
    const t = testApplication<State>(withView, initial).run(click(one('#b')))
    expect(t.state.loads).toEqual(['a', 'b'])
  })

  it('does not run when the view re-renders with the same key', () => {
    const t = testApplication<State>(withView, initial).run(click(one('#bump')))
    expect(t.state.clicks).toBe(1)
    expect(t.state.loads).toEqual(['a'])
  })

  it('does not run when something unrelated changes', () => {
    const t = testApplication<State>(
      state =>
        div(
          ...controls,
          div(`${state.clicks}`),
          page({ club: 'a', clicks: 0 }),
        ),
      initial,
    ).run(click(one('#bump')))
    expect(t.state.loads).toEqual(['a'])
  })

  it('runs again when the view is mounted again', () => {
    const t = testApplication<State>(withView, initial)
      .run(click(one('#toggle')))
      .run(click(one('#toggle')))
    expect(t.state.loads).toEqual(['a', 'a'])
  })
})

describe('whenChanged on the root group', () => {
  const root = (state: State) =>
    _(div(...controls, div(`${state.club}`))).whenChanged(
      state.club,
      loaded(state.club),
    )

  it('runs on mount, and when the key changes, and not otherwise', () => {
    const t = testApplication<State>(root, initial)
    expect(t.state.loads).toEqual(['a'])
    expect(t.run(click(one('#bump'))).state.loads).toEqual(['a'])
    expect(t.run(click(one('#b'))).state.loads).toEqual(['a', 'b'])
  })
})

describe('several whenChanged on one group', () => {
  it('runs only the ones whose key changed', () => {
    const both = view<{ club: string; clicks: number }>('both', p =>
      _(div('x'))
        .whenChanged(p.club, loaded(`club:${p.club}`))
        .whenChanged(p.clicks, loaded(`clicks:${p.clicks}`)),
    )
    const t = testApplication<State>(
      state =>
        div(...controls, both({ club: state.club, clicks: state.clicks })),
      initial,
    )
    expect(t.state.loads).toEqual(['club:a', 'clicks:0'])
    expect(t.run(click(one('#bump'))).state.loads).toEqual([
      'club:a',
      'clicks:0',
      'clicks:1',
    ])
  })
})
