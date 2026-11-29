import { describe, expect, it } from 'vitest'
import { fireEvent, updateState } from '../effects'
import { lensFromProp } from '../utils/lens'
import { click, one, testApplication, type DomNode } from '../testing'
import { makeDom } from './index'
import type { Node } from './node'
import { component, componentElem } from './components'
import { nodeId } from './nodeid'
import { handleNodeEvent, mapNodeEvent, mapNodeState } from './mapnode'
import { _, view } from './views'

type App = { n: number; hits: number }
type Outer = { app: App; other: number }

const appLens = lensFromProp<Outer>()('app')

const inner = makeDom<App, never>()
const outer = makeDom<Outer, never>()

const text = (node: DomNode): string =>
  typeof node === 'string' ? node : node.childNodes.map(text).join('')

const start: Outer = { app: { n: 0, hits: 0 }, other: 0 }

const bumpN = updateState<App, never>(s => ({ ...s, n: s.n + 1 }))

/** An outer app that embeds `content` of `App` and has a button of its own. */
const embed = (content: (s: App) => Node<App, never>) =>
  testApplication(
    (s: Outer) =>
      outer.div(
        outer
          .button(['id', 'other'])('other')
          .on(
            'click',
            updateState<Outer, never>(o => ({ ...o, other: o.other + 1 })),
          ),
        mapNodeState(content(s.app), appLens),
        `other=${s.other}`,
      ),
    start,
  )

describe('mapNodeState', () => {
  it('maps a function handler: the click updates the slice only', () => {
    const t = embed(s =>
      inner.div(
        inner
          .button(['id', 'go'])(`n=${s.n}`)
          .on('click', () => bumpN),
      ),
    ).run(click(one('#go')))
    expect(text(t.dom.body)).toContain('n=1')
    expect(text(t.dom.body)).toContain('other=0')
  })

  it('maps a handler that is itself an effect', () => {
    const t = embed(s =>
      inner.div(inner.button(['id', 'go'])(`n=${s.n}`).on('click', bumpN)),
    ).run(click(one('#go')))
    expect(text(t.dom.body)).toContain('n=1')
  })

  it('maps the children of nested elements', () => {
    const t = embed(s =>
      inner.div(
        inner.div(
          inner.div(inner.button(['id', 'go'])(`n=${s.n}`).on('click', bumpN)),
        ),
      ),
    ).run(click(one('#go')))
    expect(text(t.dom.body)).toContain('n=1')
  })

  it('maps a custom listener', () => {
    const el = inner.div().onCustom(
      'thing',
      () => 1,
      () => bumpN,
    )
    const mapped = mapNodeState(el, appLens)
    if (mapped._type !== 'Element') throw new Error('expected an element')
    const [listener] = mapped.listeners
    expect(listener.kind).toBe('custom')
    if (listener.kind !== 'custom') return
    const effect = (listener.handler as (payload: number) => unknown)(1)
    expect(effect).toMatchObject({ _type: 'Suspend' })
    expect(listener.decode).toBe(
      (el.listeners[0] as { decode: unknown }).decode,
    )
  })

  it("keeps the element's own methods", () => {
    const mapped = mapNodeState(inner.div(), appLens)
    if (mapped._type !== 'Element') throw new Error('expected an element')
    expect(typeof mapped.on).toBe('function')
    expect(typeof mapped.apply).toBe('function')
  })

  it('leaves text alone', () => {
    const node = { _type: 'Text', text: 'hi' } as const
    expect(mapNodeState<App, Outer, never>(node, appLens)).toBe(node)
  })

  describe('a node group', () => {
    it('maps its nodes and keeps its methods', () => {
      const group = _<App, never>('a', 'b')
      const mapped = mapNodeState(group, appLens)
      expect(mapped.nodes).toHaveLength(2)
      expect(typeof mapped.on).toBe('function')
    })

    it('maps the effect of a whenChanged, and keeps its key', () => {
      const group = _<App, never>('a').whenChanged('k', bumpN)
      const mapped = mapNodeState(group, appLens)
      expect(mapped.watches).toHaveLength(1)
      expect(mapped.watches[0].key).toBe('k')
      const effect = mapped.watches[0].effect as unknown as {
        operation: { input: (o: Outer) => Outer }
      }
      expect(effect.operation.input(start).app.n).toBe(1)
    })

    it('maps an effect container listener (mount) and a function one (resize)', () => {
      const group = _<App, never>('a')
        .on('mount', bumpN)
        .on('resize', () => bumpN)
      const mapped = mapNodeState(group, appLens)
      const [mount, resize] = mapped.listeners
      const run = (effect: unknown) => {
        const e = effect as {
          operation: { input: (o: Outer) => Outer }
        }
        return e.operation.input(start)
      }
      expect(run(mount.handler).app.n).toBe(1)
      const afterResize = run(
        (resize.handler as (payload: unknown) => unknown)({
          width: 1,
          height: 1,
        }),
      )
      expect(afterResize.app.n).toBe(1)
      expect(afterResize.other).toBe(0)
    })
  })

  describe('a view', () => {
    it('keeps nodeId and params, and renders nothing until asked', () => {
      let renders = 0
      const v = view<App, number, never>('v', n => {
        renders++
        return inner.p(`n=${n}`)
      })(7)
      const mapped = mapNodeState(v, appLens)
      if (mapped._type !== 'View') throw new Error('expected a view')
      expect(mapped.nodeId).toBe(v.nodeId)
      expect(mapped.params).toBe(7)
      expect(renders).toBe(0)
      expect(mapped.render().nodes).toHaveLength(1)
      expect(renders).toBe(1)
    })

    it('maps the handlers of what it renders', () => {
      const t = embed(s =>
        inner.div(
          view<App, App, never>('v', a =>
            inner.button(['id', 'go'])(`n=${a.n}`).on('click', bumpN),
          )(s) as never,
        ),
      ).run(click(one('#go')))
      expect(text(t.dom.body)).toContain('n=1')
    })

    it('stays memoized: an unrelated outer change does not re-render it', () => {
      let renders = 0
      const content = (s: App) =>
        inner.div(
          view<App, number, never>('v', n => {
            renders++
            return inner.p(`n=${n}`)
          })(s.n) as never,
        )
      const rendersAfter = (...events: ReturnType<typeof click>[]) => {
        renders = 0
        embed(content).run(...events)
        return renders
      }
      // `run` mounts afresh and replays, so a run with no events is the
      // baseline.
      const baseline = rendersAfter()
      expect(rendersAfter(click(one('#other')))).toBe(baseline)
    })
  })

  describe('a component', () => {
    it('maps the parent listeners it was given, leaving its own state alone', () => {
      const counter = component<number, string>(
        n =>
          makeDom<number, string>()
            .button(['id', 'hit'])(`inner=${n}`)
            .on(
              'click',
              fireEvent<number, string>('hit').flatMap(() =>
                updateState<number, string>(c => c + 1),
              ),
            ),
        0,
      )
      const t = embed(() =>
        inner.div(
          componentElem<App, never, number, void, string>(
            counter,
            nodeId('counter'),
            undefined,
            () => bumpN,
          ) as never,
        ),
      ).run(click(one('#hit')))
      expect(text(t.dom.body)).toContain('inner=1')
      expect(text(t.dom.body)).toContain('other=0')
    })
  })
})

describe('mapNodeEvent', () => {
  it('re-types the events a tree fires', () => {
    const el = makeDom<App, string>()
      .div()
      .on('focus', fireEvent<App, string>('x'))
    const mapped = mapNodeEvent(el, e => e.length)
    if (mapped._type !== 'Element') throw new Error('expected an element')
    const effect = mapped.listeners[0].handler as {
      operation: { _type: string; input: unknown }
    }
    expect(effect.operation).toEqual({ _type: 'FireEvent', input: 1 })
  })
})

describe('handleNodeEvent', () => {
  type Request = { _tag: 'bump' }
  const requesting = makeDom<Outer, Request>()

  it('turns an event a tree fires into an effect on the host state', () => {
    const t = testApplication(
      (s: Outer) =>
        makeDom<Outer, never>().div(
          handleNodeEvent(
            requesting.div(
              requesting
                .button(['id', 'go'])(`other=${s.other}`)
                .on(
                  'click',
                  fireEvent<Outer, Request>({ _tag: 'bump' }).as({}),
                ),
            ),
            () =>
              updateState<Outer, never>(o => ({ ...o, other: o.other + 1 })),
          ),
        ),
      start,
    ).run(click(one('#go')))
    expect(text(t.dom.body)).toContain('other=1')
  })
})
