/**
 * Small value types the effects speak in, which belong to the platform rather
 * than to any one operation.
 *
 * These lived at the framework root, which meant `effects` imported from the
 * package entry point and the entry point imported effects back. Nothing about
 * them needs to be at the root -- only effects and its interpreters use them.
 */

/** The browser permission state for a feature such as notifications. */
export interface Permission {
  value: 'default' | 'granted' | 'denied'
  /** Returns true when the permission has been explicitly granted. */
  isGranted(): boolean
  /** Returns true when the user has not yet been prompted. */
  isDefault(): boolean
  /** Returns true when the permission has been explicitly denied. */
  isDenied(): boolean
}

/** Constructs a `Permission` value from a raw browser permission string. */
export function permission(
  value: 'default' | 'granted' | 'denied',
): Permission {
  return {
    value,
    isGranted() {
      return value === 'granted'
    },
    isDefault() {
      return value === 'default'
    },
    isDenied() {
      return value === 'denied'
    },
  }
}

/** A branded string containing a UUID v4. */
export type Uuid = string & { __brand: 'Uuid' }

/** Deterministically derives a UUID-shaped string from `input` by hashing it. Useful for generating stable node identifiers from content. */
export function uuidFromString(input: string): Uuid {
  let hash = 0

  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0
  }

  const hex = (hash >>> 0).toString(16).padStart(8, '0')

  const repeated = hex.repeat(4)

  return [
    repeated.slice(0, 8),
    repeated.slice(8, 12),
    repeated.slice(12, 16),
    repeated.slice(16, 20),
    repeated.slice(20, 32),
  ].join('-') as Uuid
}

/** A branded string that uniquely identifies a scheduled task. */
export type TaskId = string & { __brand: 'TaskId' }

/** Creates a typed TaskId from a plain string. */
export function taskId(id: string): TaskId {
  return id as TaskId
}

/** Which of the two Web Storage areas an operation reads or writes. */
export type StorageTarget = 'local' | 'session'

/** A file handed to the browser to save. */
export type DownloadInput = {
  filename: string
  content: string
  contentType: string
}
