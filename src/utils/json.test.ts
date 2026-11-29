import { describe, expect, it } from 'vitest'
import {
  arrayValidator,
  downField,
  formatPath,
  intValidator,
  numberValidator,
  objectValidator,
  or,
  parseJson,
  stringValidator,
  undefinedValidator,
  validator,
  valid,
  type Validator,
} from './json'

describe('primitives', () => {
  it('accepts the right type and decodes the value', () => {
    expect(stringValidator.run('x')).toEqual({ _tag: 'valid', value: 'x' })
    expect(intValidator.run(3)).toEqual({ _tag: 'valid', value: 3 })
    expect(numberValidator.run(1.5)).toEqual({ _tag: 'valid', value: 1.5 })
  })

  it('rejects the wrong type, naming what it wanted and what it got', () => {
    const result = intValidator.run('3')
    expect(result).toMatchObject({
      _tag: 'invalid',
      expectedType: 'int',
      reason: 'expected int, got string',
      value: '3',
    })
  })

  it('distinguishes int from number', () => {
    expect(intValidator.run(1.5)._tag).toBe('invalid')
    expect(numberValidator.run(1.5)._tag).toBe('valid')
  })

  it('rejects NaN and Infinity as numbers, since JSON has neither', () => {
    expect(numberValidator.run(NaN)._tag).toBe('invalid')
    expect(numberValidator.run(Infinity)._tag).toBe('invalid')
  })

  it('does not confuse null with an object', () => {
    expect(objectValidator().run(null)).toMatchObject({
      _tag: 'invalid',
      reason: 'expected object, got null',
    })
  })
})

describe('a representative object type', () => {
  // A required int, an array of ints, and an optional string -- between them
  // these cover the cases a decoder has to get right.
  type MyType = {
    readonly a: number
    readonly b: readonly number[]
    readonly c?: string
  }

  const myTypeValidator = objectValidator(
    downField('a', intValidator),
    downField('b', arrayValidator(intValidator)),
    downField('c', or(stringValidator, undefinedValidator)),
  )

  it('decodes a document to the type that was wanted', () => {
    const result = myTypeValidator.run({ a: 1, b: [2, 3], c: 'four' })
    expect(result).toEqual({
      _tag: 'valid',
      value: { a: 1, b: [2, 3], c: 'four' },
    })
  })

  it('produces a type assignable to the hand-written one', () => {
    // The compile-time half of the claim. If `c` came out required, or `b` as
    // something other than numbers, this line would not build.
    const result = myTypeValidator.run({ a: 1, b: [2] })
    if (result._tag === 'valid') {
      const typed: MyType = result.value
      expect(typed.a).toBe(1)
      expect(typed.c).toBeUndefined()
    }
  })

  it('marks the field optional, not merely allowed to be undefined', () => {
    // The compile-time claim, stated so it can fail. This literal omits `c`
    // altogether, which builds only if `Decoded` gave it the `?` modifier --
    // a required `c: string | undefined` would make the literal incomplete.
    //
    // The assignment to `MyType` above does *not* prove this: TypeScript
    // accepts `c: string | undefined` where `c?: string` is wanted, so that
    // test passes either way.
    type Decodes<V> = V extends Validator<infer A> ? A : never
    const omitted: Decodes<typeof myTypeValidator> = { a: 1, b: [2] }
    expect(omitted).toEqual({ a: 1, b: [2] })
  })

  it('leaves an absent optional field absent rather than setting undefined', () => {
    const result = myTypeValidator.run({ a: 1, b: [] })
    expect(result._tag === 'valid' && result.value).toEqual({ a: 1, b: [] })
    expect(result._tag === 'valid' && 'c' in result.value).toBe(false)
  })

  it('rejects an optional field of the wrong type, naming both alternatives', () => {
    expect(myTypeValidator.run({ a: 1, b: [], c: 5 })).toMatchObject({
      _tag: 'invalid',
      expectedType: 'string | undefined',
    })
  })
})

describe('where a failure happened', () => {
  const validatorForNested = objectValidator(
    downField(
      'addresses',
      arrayValidator(objectValidator(downField('zip', stringValidator))),
    ),
  )

  it('reports the path from the root, not just the reason', () => {
    const result = validatorForNested.run({
      addresses: [{ zip: 'ok' }, { zip: 'ok' }, { zip: 90210 }],
    })

    expect(result._tag).toBe('invalid')
    expect(result._tag === 'invalid' && result.path).toEqual([
      { _tag: 'down_field', value: 'addresses' },
      { _tag: 'down_array', index: 2 },
      { _tag: 'down_field', value: 'zip' },
    ])
  })

  it('formats that path the way it would be written in code', () => {
    const result = validatorForNested.run({ addresses: [{ zip: 1 }] })
    expect(result._tag === 'invalid' && formatPath(result.path)).toBe(
      'addresses[0].zip',
    )
  })

  it('stops at the first failure', () => {
    let runs = 0
    const counting: Validator<string> = validator(value => {
      runs++
      return stringValidator.run(value)
    })

    objectValidator(
      downField('a', counting),
      downField('b', counting),
      downField('c', counting),
    ).run({ a: 1, b: 2, c: 3 })

    expect(runs).toBe(1)
  })
})

describe('map and andThen', () => {
  it('transforms a decoded value', () => {
    const lengthOf = stringValidator.map(s => s.length)
    expect(lengthOf.run('four')).toEqual({ _tag: 'valid', value: 4 })
  })

  it('passes a failure through untouched', () => {
    expect(stringValidator.map(s => s.length).run(7)._tag).toBe('invalid')
  })

  it('lets a second check run on the decoded value', () => {
    const evenOnly = intValidator.andThen(n =>
      n % 2 === 0
        ? valid(n)
        : {
            _tag: 'invalid' as const,
            path: [],
            value: n,
            expectedType: 'even',
            reason: `${n} is odd`,
          },
    )
    expect(evenOnly.run(4)._tag).toBe('valid')
    expect(evenOnly.run(5)).toMatchObject({ expectedType: 'even' })
  })

  it('shares one function per method rather than building them per validator', () => {
    expect(stringValidator.map).toBe(intValidator.map)
    expect(stringValidator.andThen).toBe(arrayValidator(intValidator).andThen)
  })
})

describe('the example in the parseJson doc comment', () => {
  // Kept runnable so it cannot quietly go stale. If the comment and this block
  // ever disagree, one of them is wrong.
  const bookValidator = objectValidator(
    downField('title', stringValidator),
    downField('pages', intValidator),
    downField('subtitle', or(stringValidator, undefinedValidator)),
  )

  const describeResult = (body: string) => {
    const result = parseJson(body, bookValidator)
    switch (result._tag) {
      case 'valid':
        return result.value.title
      case 'invalid':
        return `${formatPath(result.path)}: ${result.reason}`
    }
  }

  it('returns the title on success', () => {
    expect(describeResult('{"title":"Dune","pages":412}')).toBe('Dune')
  })

  it('produces the failure string the comment shows', () => {
    expect(describeResult('{"title":"Dune","pages":"412"}')).toBe(
      'pages: expected int, got string',
    )
  })
})

describe('parseJson', () => {
  const pointValidator = objectValidator(
    downField('x', numberValidator),
    downField('y', numberValidator),
  )

  it('parses and decodes in one step', () => {
    expect(parseJson('{"x":1,"y":2}', pointValidator)).toEqual({
      _tag: 'valid',
      value: { x: 1, y: 2 },
    })
  })

  it('turns a syntax error into an Invalid rather than throwing', () => {
    const result = parseJson('{"x":', pointValidator)
    expect(result._tag).toBe('invalid')
    expect(result._tag === 'invalid' && result.expectedType).toBe('json')
  })

  it('reports a decode failure with its path', () => {
    const result = parseJson('{"x":1,"y":"two"}', pointValidator)
    expect(result._tag === 'invalid' && formatPath(result.path)).toBe('y')
  })
})
