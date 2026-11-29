/**
 * A stable identity for a node across renders.
 *
 * The differ needs to tell "the same node, changed" from "a different node in
 * the same position". Position alone can't do that once a list reorders, so a
 * node may carry an id the differ matches on instead.
 */
export type NodeId = { readonly value: string; eq(other: NodeId): boolean }

export function nodeId(value: string): NodeId {
  return {
    value,
    eq(other: NodeId) {
      return this.value === other.value
    },
  }
}

export function isNodeId(value: unknown): value is NodeId {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as NodeId).value === 'string' &&
    typeof (value as NodeId).eq === 'function'
  )
}
