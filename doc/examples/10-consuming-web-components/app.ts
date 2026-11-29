import { makeDom } from 'ctrl-fx/dom'
import { makeEffects } from 'ctrl-fx/effects'

export type State = { rating: number }

const { div, p, element } = makeDom<State, never>()
const { updateState } = makeEffects<State, never>()

export const view = (state: State) =>
  div(
    element('rating-stars')()
      .prop('value', state.rating)
      .onCustom(
        'rating-change',
        event => event.detail as { value: number },
        ({ value }) => updateState(() => ({ rating: value })),
      ),
    p(`Rating: ${state.rating === 0 ? '—' : `${state.rating} / 5`}`),
  )

export const initialState: State = { rating: 0 }
