import { describe, expect, it } from 'vitest'
import { getTime, log, noop, pure, updateState } from './index'

/**
 * The combinators are one object, built at module load and spread into every
 * effect. These pin what has to stay true of it.
 */
describe('the shared combinator block', () => {
  const effects = [
    pure(1),
    noop(),
    getTime(),
    log('x'),
    updateState<{ n: number }, never>(s => s),
  ]

  it('gives every effect the same methods, whatever built it', () => {
    for (const effect of effects) {
      const methods = Object.entries(effect)
        .filter(([, v]) => typeof v === 'function')
        .map(([k]) => k)
      expect(methods.sort()).toEqual([
        'and',
        'apply',
        'applyIf',
        'as',
        'flatMap',
        'map',
        'void',
      ])
    }
  })

  it('shares one function per method rather than allocating per effect', () => {
    // What the dedup buys. If these ever stop being identical, the block is
    // being rebuilt somewhere and the saving is gone.
    const [first, ...rest] = effects
    for (const effect of rest) {
      expect(effect.flatMap).toBe(first.flatMap)
      expect(effect.map).toBe(first.map)
      expect(effect.apply).toBe(first.apply)
    }
  })

  it('still binds to the effect it was spread into', () => {
    // The methods close over nothing, so they read `this`. A shared block would
    // be silently wrong if any of them captured the effect at build time
    // instead.
    const chained = pure(1).flatMap(n => pure(n + 1))
    expect(chained._type).toBe('FlatMap')
    expect(chained._type === 'FlatMap' && chained.effect).toMatchObject({
      _type: 'Return',
      value: 1,
    })
    expect(pure(7).apply(e => e)._type).toBe('Return')
    expect(pure(7).void()._type).toBe('FlatMap')
  })
})
