/**
 * Reading from and rebuilding objects, plus deep equality.
 *
 * `eq` is here rather than in its own file because comparing objects is the
 * only part of it that takes any work -- the primitive cases are the base of
 * the recursion.
 */

// check two values for deep equality
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function eq(value1: any, value2: any): boolean {
  // check for different types
  if (typeof value1 !== typeof value2) {
    return false
  }

  // null and undefined checks
  if (value1 === null) {
    return value2 === null
  }

  if (value2 === null) {
    return false
  }

  if (value1 === undefined) {
    return value2 === undefined
  }

  if (value2 === undefined) {
    return false
  }

  // ignore functions
  if (typeof value1 === 'function') {
    return true
  }

  // primitive comparison
  if (typeof value1 !== 'object') {
    return value1 === value2
  }

  // recursively compare array items
  if (Array.isArray(value1)) {
    if (!Array.isArray(value2)) {
      return false
    }

    if (value1.length != value2.length) {
      return false
    }

    for (let i = 0; i < value1.length; i++) {
      if (!eq(value1[i], value2[i])) {
        return false
      }
    }

    return true
  } else if (Array.isArray(value2)) {
    return false
  }

  // recusively compare object key/value pairs
  if (typeof value1 === 'object') {
    const keys1 = Object.keys(value1)
    const keys2 = Object.keys(value2)

    if (keys1.length !== keys2.length) {
      return false
    }

    for (const key of keys1) {
      if (!Object.prototype.hasOwnProperty.call(value2, key)) {
        return false
      }

      if (!eq(value1[key], value2[key])) {
        return false
      }
    }

    return true
  }

  // if we get this far, we're working with some other type. Its hacky but we'll
  // just compare the string representations
  return `${value1}` === `${value2}`
}

export function toggle<K extends keyof O, O extends Record<K, boolean>>(
  obj: O,
  key: K,
): O {
  return {
    ...obj,
    [key]: !obj[key],
  }
}

export function pickFrom<T, K extends keyof T>(
  obj: T,
  ...keys: K[]
): Pick<T, K> {
  return keys.reduce(
    (acc, key) => {
      acc[key] = obj[key]
      return acc
    },
    {} as Pick<T, K>,
  )
}
