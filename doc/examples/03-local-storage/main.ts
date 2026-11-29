import { manageApplication } from 'ctrl-fx'
import { makeDom } from 'ctrl-fx/dom'
import { makeEffects } from 'ctrl-fx/effects'

// --- Types ---

type State = { text: string; savedText: string | null }

// --- DOM and effects ---

const { div, p, button, textarea, label } = makeDom<State, never>()
const {
  updateState,
  getLocalStorageItem,
  setLocalStorageItem,
  removeLocalStorageItem,
} = makeEffects<State, never>()

// --- Effects ---

const save = (text: string) =>
  setLocalStorageItem('note', text).and(
    updateState(() => ({ text: '', savedText: text })),
  )

const clear = removeLocalStorageItem('note').and(
  updateState(() => ({ text: '', savedText: null })),
)

// --- View ---

const view = (state: State) =>
  div(
    label('Note'),
    textarea()
      .prop('value', state.text)
      .on('input', e => updateState(s => ({ ...s, text: e.value }))),
    div(
      button('Save').on('click', save(state.text)),
      button('Clear').on('click', clear),
    ),
    label('Saved value'),
    p(state.savedText ?? '—'),
  )

// --- Mount ---

// Load any previously saved note from localStorage as the initial state.
const initialState = getLocalStorageItem('note').map(saved => ({
  text: '',
  savedText: saved,
}))

manageApplication(view, initialState)
