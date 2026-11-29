import { describe, expect, it } from 'vitest'
import { boolean, int, string, uuid } from './segments'

describe('int', () => {
  it('parses base-10 integers', () => {
    expect(int('42')).toBe(42)
    expect(int('0')).toBe(0)
    expect(int('-7')).toBe(-7)
  })

  it.each(['', 'abc', '12abc', '1.5', '1e3', ' 1', '0x10', '+1'])(
    'rejects %j',
    segment => {
      expect(int(segment)).toBeUndefined()
    },
  )

  it('rejects an integer beyond the safe range', () => {
    expect(int('99999999999999999999')).toBeUndefined()
  })
})

describe('uuid', () => {
  const valid = '123e4567-e89b-12d3-a456-426614174000'

  it('returns a valid uuid as given', () => {
    expect(uuid(valid)).toBe(valid)
    expect(uuid(valid.toUpperCase())).toBe(valid.toUpperCase())
  })

  it.each([
    '',
    'not-a-uuid',
    '123e4567e89b12d3a456426614174000',
    `${valid}0`,
    '123e4567-e89b-12d3-a456-42661417400g',
  ])('rejects %j', segment => {
    expect(uuid(segment)).toBeUndefined()
  })
})

describe('string', () => {
  it('returns the segment unchanged', () => {
    expect(string('anything')).toBe('anything')
  })
})

describe('boolean', () => {
  it('reads true, false and a valueless flag', () => {
    expect(boolean('true')).toBe(true)
    expect(boolean('')).toBe(true)
    expect(boolean('false')).toBe(false)
  })

  it('ignores case', () => {
    expect(boolean('TRUE')).toBe(true)
    expect(boolean('False')).toBe(false)
  })

  it.each(['1', '0', 'yes', 'maybe', ' true'])('rejects %j', segment => {
    expect(boolean(segment)).toBeUndefined()
  })
})
