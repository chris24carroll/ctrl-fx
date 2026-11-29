/** Small operations over arrays. */

export function fold<A, B>(items: A[], initial: B, f: (a: A, b: B) => B): B {
  let b: B = initial

  let index = 0

  while (index < items.length) {
    b = f(items[index], b)
    index++
  }

  return b
}

export function exists<A>(
  items: A[],
  predicate: (item: A) => boolean,
): boolean {
  return fold(items, false, (item: A, acc: boolean) => {
    return acc || predicate(item)
  })
}

export function zipWithIndex<A>(as: readonly A[]): [A, number][] {
  return as.map((a, i) => [a, i])
}
