/**
 * The runtime's UUID generator.
 *
 * Separate from `uuidFromString` in `effects/platform`, which derives a stable
 * id by hashing. This one is genuinely random, which is why generating one is
 * an effect rather than a plain call — an interpreter decides where the
 * randomness comes from, and a test supplies its own.
 */
import type { Uuid } from '../effects/platform'

export function generateUuid(): Uuid {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID() as Uuid
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0
    const v = c == 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  }) as Uuid
}

export type TimerId = ReturnType<typeof globalThis.setTimeout>
