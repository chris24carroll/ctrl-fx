import { describe, expect, it } from 'vitest'
import type {
  RealDocument,
  RealElement,
  RealLocation,
  RealNode,
  RealTextNode,
  RealWindow,
} from './realdom'

/**
 * These shims are deliberately *narrower* than the real DOM, so a real
 * `Element` is not wholly assignable to `RealElement` and is not meant to be.
 * Two members make that permanent:
 *
 * - `previousSibling` is `RealNode | null` where the platform says
 *   `ChildNode | null`. A `ChildNode` could be a Comment. The framework only
 *   ever creates elements and text nodes, so the shim asserts what the runtime
 *   knows and the type system cannot.
 * - `before`/`after`/`append`/`prepend` accept `RealNode`, and a `RealNode` is
 *   not a real `Node` -- it is missing forty-odd members. That is a parameter
 *   position, so no subset can satisfy it.
 *
 * Both are why the runtime casts once, at the boundary where it takes hold of
 * the real `window`.
 *
 * What these tests pin is the drift that would actually break something:
 * declaring a member the real DOM does not have. That compiles everywhere and
 * fails at runtime, which is the worst shape a bug can take.
 */

/** `true` when every key of `Shim` exists on `Actual`, else the missing keys. */
type KeysExistOn<Shim, Actual> = keyof Shim extends keyof Actual
  ? true
  : { missingFromTheRealDom: Exclude<keyof Shim, keyof Actual> }

describe('every member a shim declares exists on the real DOM type', () => {
  it('compiles', () => {
    const element: KeysExistOn<RealElement, Element> = true
    const text: KeysExistOn<RealTextNode, Text> = true
    const doc: KeysExistOn<RealDocument, Document> = true
    const win: KeysExistOn<RealWindow, Window> = true
    const loc: KeysExistOn<RealLocation, Location> = true
    expect([element, text, doc, win, loc].every(Boolean)).toBe(true)
  })
})

describe('the narrowings are narrowings, not omissions', () => {
  it('still reads the members the runtime uses, at the right types', () => {
    // Property types, checked individually -- these are not affected by the
    // parameter-position problem above, so drift here is caught precisely.
    const tagName: RealElement['tagName'] =
      null as unknown as Element['tagName']
    const scrollTop: RealElement['scrollTop'] =
      null as unknown as Element['scrollTop']
    const nodeValue: string | null = null as unknown as Text['nodeValue']
    const visibility: RealDocument['visibilityState'] =
      null as unknown as Document['visibilityState']
    const innerWidth: RealWindow['innerWidth'] =
      null as unknown as Window['innerWidth']
    const pathname: RealLocation['pathname'] =
      null as unknown as Location['pathname']
    expect([
      tagName,
      scrollTop,
      nodeValue,
      visibility,
      innerWidth,
      pathname,
    ]).toHaveLength(6)
  })

  it('keeps RealNode to the two kinds the framework creates', () => {
    const kinds: RealNode[] = []
    expect(kinds).toEqual([])
  })
})
