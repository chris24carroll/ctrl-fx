/**
 * Optional modules for application code, built on the public API and depending
 * on nothing in `internal/`. Nothing in the core framework imports them, so an
 * application pays for them only by importing this module.
 */
export * from './match'
export * from './routing'
export * from './svg'
export * from './swipe'
export * from './validation'
export type { SegmentParser, SegmentParsers } from './segments'
