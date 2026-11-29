import { manageApplication } from 'ctrl-fx'
import { makeDom } from 'ctrl-fx/dom'
import { makeEffects, resultT } from 'ctrl-fx/effects'

// --- Types ---

type Post = { id: number; title: string; body: string }

type State =
  { _tag: 'idle' } | { _tag: 'loading' } | { _tag: 'loaded'; posts: Post[] }

// --- DOM and effects ---

const { div, ul, li, p, button } = makeDom<State, never>()
const { updateState, getJson, alert } = makeEffects<State, never>()

// --- Effects ---

const loadPosts = updateState(state => ({ ...state, _tag: 'loading' })).and(
  getJson('https://jsonplaceholder.typicode.com/posts')
    .apply(resultT)
    .semiFlatMap(json =>
      updateState(() => ({
        _tag: 'loaded' as const,
        posts: json.decodeUnsafe<Post[]>().slice(0, 10),
      })),
    )
    .errorFlatMap(err => {
      const msg = 'message' in err ? err.message : 'HTTP error'
      return updateState(() => ({ _tag: 'idle' as const })).flatMap(() =>
        alert(`Could not load posts: ${msg}`),
      )
    })
    .merge(),
)

// --- View ---

const view = (state: State) => {
  switch (state._tag) {
    case 'idle':
      return div(button('Load Posts').on('click', loadPosts))
    case 'loading':
      return div(p('Loading…'))
    case 'loaded':
      return div(
        button('Reload').on('click', loadPosts),
        ul(...state.posts.map(post => li(p(post.title), p(post.body)))),
      )
  }
}

// --- Mount ---

manageApplication(view, { _tag: 'idle' })
