/**
 * Where a component sits in the tree.
 *
 * A component's identity is its path from the root, not its position among its
 * siblings — that is what lets state survive a re-render that moves it. The
 * path is a linked list upwards, formatted as a URL-ish string when something
 * needs a key.
 */
import { nodeId, type NodeId } from '../dom/nodeid'

export type ComponentPath = {
  readonly nodeId: NodeId
  readonly parentComponentPath: ComponentPath | undefined
  format(): string
}

export function componentPath(
  id: NodeId | string,
  parentComponentPath?: ComponentPath,
): ComponentPath {
  return {
    parentComponentPath,
    nodeId: typeof id === 'string' ? nodeId(id) : id,
    format(): string {
      return formatComponentPath(this)
    },
  }
}

/** Renders a path as `/parent/child`, with each segment percent-encoded. */
export function formatComponentPath(path: ComponentPath): string {
  const parentStr = path.parentComponentPath
    ? formatComponentPath(path.parentComponentPath)
    : ''

  return parentStr + '/' + encodeURIComponent(path.nodeId.value)
}
