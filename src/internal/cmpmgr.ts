import { componentPath, type ComponentPath } from './componentpath'
import type { Node } from '../dom/node'
import { containerDecoders, type ContainerListener } from '../dom/events'
import { getId } from '../dom/attrs'
import { type Component } from '../dom/components'
import type { NodeGroup } from '../dom/views'
import { nodeId } from '../dom/nodeid'
import type { Effect } from '../effects'
import { eq } from '../utils/object'
import { exhaustivenessCheck } from '../utils/assert'
import { EventManager } from './eventmgr'
import type { Interpreter, SetStateOptions } from './interpreter'
import type { RealDocument, RealElement, RealWindow } from './realdom'
import type { StyleRegistry } from './styleregistry'
import { TaskRegistry } from './taskreg'
import {
  closestComponentPath,
  componentNode,
  detach,
  internalElementNode,
  internalTextNode,
  realNodesFor,
  rootNode,
  updateAttrs,
  updateProps,
  updateText,
  viewNode,
  type ComponentNode,
  type ComponentState,
  type InternalNode,
  type ParentNode,
  type RootNode,
  type ViewNode,
} from './vdom'

/**
 * The optional wiring a caller may hand a `ComponentManager`.
 *
 * Named rather than positional because both are rare and unrelated: a caller
 * that wants the second should not have to say anything about the first.
 */
export type ComponentManagerOptions<Event> = {
  /**
   * Where an event fired by the *root* component goes.
   *
   * Events are delivered by walking up to the parent component and running
   * its `onEvent` listeners, and the root has no parent. `manageApplication`
   * types the root's Event as `never`, so there is nothing to deliver and it
   * passes none of this; a component mounted as a custom element has a real
   * Event type, and `defineWebComponent` passes a sink that re-dispatches it
   * as a DOM `CustomEvent`. Without one, a root event is discarded.
   */
  readonly onRootEvent?: (event: Event) => void
  /**
   * Paths already mounted -- and already past their `onRender` effects -- by
   * an earlier, unrelated `ComponentManager`. A prior `.run()` in
   * ctrl-fx/testing mounts a fresh manager each time but wants `onRender` to
   * behave as if the tree had persisted. Real first-time mounts are
   * unaffected.
   */
  readonly alreadyMountedPaths?: ReadonlySet<string>
}

export function manageComponent<State, Params, Event>(
  component: Component<State, Params, Event>,
  mountId: string,
  window: RealWindow,
  interpreter: Interpreter,
  styleRegistry: StyleRegistry,
): { runEffect: (effect: Effect<State, Event, void>) => void } {
  const mountNode = window.document.getElementById(mountId)
  if (!mountNode) {
    throw new Error(
      `Cannot attach component tree. Root node with id ${mountId} not found`,
    )
  }
  const mgr = new ComponentManager(
    component as Component<unknown, unknown, unknown>,
    mountNode,
    window,
    interpreter,
    styleRegistry,
  )
  return {
    runEffect: effect =>
      mgr.runEffect(effect as Effect<unknown, unknown, void>),
  }
}

/**
 * Splits a node group's registrations into the ones the event manager attaches
 * to the DOM and the effects to run once, on first mount.
 *
 * Keyed off the table's `target` rather than the event's name, so a second
 * lifecycle entry needs no change here.
 */
function partitionListeners(
  listeners: readonly ContainerListener<unknown, unknown>[],
): {
  mountEffects: Effect<unknown, unknown, void>[]
  domListeners: ContainerListener<unknown, unknown>[]
} {
  const mountEffects: Effect<unknown, unknown, void>[] = []
  const domListeners: ContainerListener<unknown, unknown>[] = []

  for (const listener of listeners) {
    if (containerDecoders[listener.type].target === 'lifecycle') {
      mountEffects.push(listener.handler as Effect<unknown, unknown, void>)
    } else {
      domListeners.push(listener)
    }
  }

  return { mountEffects, domListeners }
}

export class ComponentManager {
  private rootCompPath: ComponentPath

  private components: {
    [key: string]: ComponentNode
  } = {}

  private removedComponents: {
    [key: string]: ComponentNode
  } = {}

  // Mirrors `components` but for view()/fixedView() subtrees, which have no
  // state of their own but still need stable identity so their onRender
  // effects don't refire whenever an ancestor element is rebuilt (or, via
  // alreadyMountedPaths, whenever a fresh ComponentManager remounts them).
  // Keyed the same way as components: nodeId + enclosing *component* path
  // (nesting through another view doesn't add a path segment).
  private views: {
    [key: string]: ViewNode
  } = {}

  private addedComponents: ComponentPath[] = []

  // The keys `whenChanged` effects last ran for, by the path of the view or
  // component whose group registered them, one per registration in order.
  private watchedKeys: { [path: string]: readonly unknown[] } = {}

  private pendingRenderEffects: {
    path: ComponentPath
    effects: readonly Effect<unknown, unknown, void>[]
  }[] = []

  private interpreter: Interpreter

  private window: RealWindow
  private document: RealDocument

  private eventManager: EventManager
  private taskRegistry: TaskRegistry = new TaskRegistry()
  private styleRegistry: StyleRegistry

  // The commit seam. A commit is normally synchronous with the state update
  // that caused it; `updateStateWithViewTransition` breaks that apart, because
  // document.startViewTransition insists on owning the DOM mutation and calls
  // its callback asynchronously (it snapshots the old view first).
  //
  // `commitDepth` is >0 while a commit is running, so renders raised from
  // inside one -- a child's initialState, an onRender effect, the transition
  // callback itself -- join it instead of opening another.
  private commitDepth = 0
  // The path whose commit a scheduled transition callback is going to run,
  // while that callback is still pending. Covers only that window, not the
  // animation that follows: an update arriving mid-animation starts a fresh
  // transition and lets the browser skip the old one, which is what rapid
  // navigation wants.
  private pendingTransitionPath: string | undefined

  // See ComponentManagerOptions for what these two are for.
  private alreadyMountedPaths: ReadonlySet<string>
  private onRootEvent: ((event: unknown) => void) | undefined

  constructor(
    component: Component<unknown, unknown, unknown>,
    mountNode: RealElement,
    window: RealWindow,
    interpreter: Interpreter,
    styleRegistry: StyleRegistry,
    options?: ComponentManagerOptions<unknown>,
  ) {
    this.window = window
    this.document = this.window.document
    this.interpreter = interpreter
    this.styleRegistry = styleRegistry
    this.alreadyMountedPaths = options?.alreadyMountedPaths ?? new Set()
    this.onRootEvent = options?.onRootEvent

    this.eventManager = new EventManager(
      this.window,
      (effect, node, onResult) => {
        const componentPath = closestComponentPath(node)
        if (componentPath) {
          this.runEffect(effect, componentPath, onResult)
        }
      },
    )

    const rootCompPath = componentPath(nodeId('__root_component'))
    this.rootCompPath = rootCompPath

    const compNode = componentNode(component, rootCompPath.nodeId)

    const root: RootNode = rootNode(mountNode)
    root.append(compNode)
    this.components[componentPath(compNode.nodeId, undefined).format()] =
      compNode

    this.injectComponentCss(component)

    this.initialiseComponent(component, rootCompPath)
  }

  /** Runs a component's `initialState` effect and renders the result. */
  private initialiseComponent(
    component: Component<unknown, unknown, unknown>,
    path: ComponentPath,
  ): void {
    this.runEffect(component.initialState(component.params), path, state => {
      this.renderComponent(path, state)
    })
  }

  private injectComponentCss(
    component: Component<unknown, unknown, unknown>,
  ): void {
    if (!component.css) return
    const css =
      typeof component.css === 'function'
        ? component.css(component.params)
        : component.css
    this.styleRegistry.injectStyle(css)
  }

  getRootState(): ComponentState {
    return (
      this.components[this.rootCompPath.format()]?.state ?? {
        _type: 'Uninitialized',
      }
    )
  }

  /** Paths of components (past their initial render) and views currently mounted. */
  getMountedPaths(): ReadonlySet<string> {
    const componentPaths = Object.entries(this.components)
      .filter(([, node]) => node.hasRendered)
      .map(([path]) => path)
    return new Set([...componentPaths, ...Object.keys(this.views)])
  }

  destroy(): void {
    this.taskRegistry.cancelAll()
  }

  /**
   * Runs an effect in the context of a component: state reads and writes go
   * to that component, and an event it fires goes to that component's parent.
   * Defaults to the root, which is how a caller outside the framework runs
   * one.
   */
  runEffect<A>(
    effect: Effect<unknown, unknown, A>,
    componentPath: ComponentPath = this.rootCompPath,
    f: (a: A) => void = () => {},
  ): void {
    this.interpreter(
      effect,
      {
        onComplete: f,
        onFireEvent: event => {
          const component = this.components[componentPath.format()]
          if (component) {
            const parentCompPath = componentPath.parentComponentPath
            if (parentCompPath) {
              component.onEvent.forEach(listener => {
                const effect = listener(event)
                this.runEffect(effect, parentCompPath)
              })
            } else {
              this.onRootEvent?.(event)
            }
          }
        },
        getState: () => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return (this.components[componentPath.format()].state as any).value
        },
        setState: (state: unknown, options?: SetStateOptions) => {
          this.renderComponent(componentPath, state, options)
        },
        afterCommit: effect => {
          // A commit is running or is waiting on a transition callback, so the
          // DOM does not match the state yet. Join the list the commit flushes
          // when it finishes.
          if (
            this.commitDepth > 0 ||
            this.pendingTransitionPath !== undefined
          ) {
            this.pendingRenderEffects.push({
              path: componentPath,
              effects: [effect],
            })
            return
          }
          // Nothing is pending, so every state change so far has already been
          // committed and the DOM is current.
          this.runEffect(effect, componentPath)
        },
      },
      this.taskRegistry,
    )
  }

  /**
   * Accepts a new state for a component and decides when its DOM commit runs.
   * The state itself always moves synchronously -- see the comment on the
   * assignment below.
   */
  private renderComponent(
    componentPath: ComponentPath,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    state: any,
    options?: SetStateOptions,
  ): void {
    const component = this.components[componentPath.format()]
    if (!component) {
      return
    }

    // if state hasn't changed, nothing to do. Still correct once commits can
    // be deferred: after the assignment below, an equal value means a render
    // for it is already queued or already done.
    if (component.state._type === 'Ready' && eq(component.state.value, state)) {
      return
    }

    // Synchronous even when the commit is not. getState and the rest of the
    // effect chain must never see a stale value; it is only the DOM that is
    // allowed to lag, and only until the transition callback runs.
    component.state = { _type: 'Ready', value: state }

    if (this.commitDepth > 0) {
      this.commit(componentPath)
      return
    }

    if (this.pendingTransitionPath !== undefined) {
      // The pending callback renders this path from whatever the state is by
      // then, so committing now would only put the change into the snapshot
      // the browser is about to take as the "before" -- animating nothing.
      if (this.pendingTransitionPath === componentPath.format()) {
        return
      }
      // A different component. It has to commit, and it cannot join the
      // pending callback: that callback re-renders one path, and a parent's
      // diff stops at a component whose params are unchanged. Committing now
      // means the change lands in the old snapshot and appears rather than
      // animates.
      this.commit(componentPath)
      return
    }

    const startViewTransition = this.document.startViewTransition
    // Never on the initial mount: there is no old view to snapshot, so the
    // whole tree would animate in from nothing.
    if (options?.transition && startViewTransition && component.hasRendered) {
      this.pendingTransitionPath = componentPath.format()
      startViewTransition.call(this.document, () =>
        this.flushTransition(componentPath),
      )
      return
    }

    this.commit(componentPath)
  }

  private commit(componentPath: ComponentPath): void {
    this.commitDepth++
    try {
      this.commitRender(componentPath)
    } finally {
      this.commitDepth--
    }
  }

  /** Runs the commit that was waiting on a view transition's callback. */
  private flushTransition(componentPath: ComponentPath): void {
    this.pendingTransitionPath = undefined
    try {
      // The component may have been removed while the callback was pending.
      if (this.components[componentPath.format()]) {
        this.commit(componentPath)
      }
    } catch (e) {
      // Surface where a synchronous render error surfaces today -- via
      // window.onerror -- rather than as an unhandled rejection of the
      // transition's updateCallbackDone, which is a much quieter channel.
      setTimeout(() => {
        throw e
      })
    }
  }

  /**
   * Compares the keys of a group's `whenChanged` registrations with the ones
   * their effects last ran for, and queues the effects whose key differs, or
   * that are new. `runIn` is the component the effects run in, which for a
   * component is itself.
   *
   * Like `mount`, the first sight of a path in a manager that was told the
   * path is already mounted records the keys and runs nothing.
   */
  private noteWatches(
    path: ComponentPath,
    group: NodeGroup<unknown, unknown>,
    runIn: ComponentPath = path,
  ): void {
    const id = path.format()
    const previous = this.watchedKeys[id]
    if (previous === undefined && group.watches.length === 0) return

    const silent = previous === undefined && this.alreadyMountedPaths.has(id)
    const changed = group.watches.filter(
      (watch, i) =>
        i >= (previous?.length ?? 0) || !eq(previous?.[i], watch.key),
    )
    this.watchedKeys[id] = group.watches.map(watch => watch.key)
    if (silent || changed.length === 0) return

    this.pendingRenderEffects.push({
      path: runIn,
      effects: changed.map(watch => watch.effect),
    })
  }

  private commitRender(componentPath: ComponentPath): void {
    const component = this.components[componentPath.format()]
    if (!component || component.state._type !== 'Ready') {
      return
    }
    const state = component.state.value

    const isInitialMount = !component.hasRendered
    const wasAlreadyMounted = this.alreadyMountedPaths.has(
      componentPath.format(),
    )

    // Set before the render effects are flushed, not after: an onRender effect
    // that updates state re-enters here for this same path, and would queue
    // its own effects a second time -- forever -- if this still read false.
    component.hasRendered = true

    const newNodeGroup = component.component.view(
      state,
      component.component.params,
    )

    const { mountEffects, domListeners } = partitionListeners(
      newNodeGroup.listeners,
    )

    if (isInitialMount && !wasAlreadyMounted && mountEffects.length > 0) {
      this.pendingRenderEffects.push({
        path: componentPath,
        effects: mountEffects,
      })
    }

    component.containerListeners = domListeners
    this.noteWatches(componentPath, newNodeGroup)

    this.eventManager.setContainerListeners(component)

    const oldNodes = component.firstChild

    this.compareNodeSequences(
      oldNodes,
      newNodeGroup.nodes,
      component,
      componentPath,
    )

    const added = this.addedComponents.splice(0)
    added.forEach(childPath => {
      const cNode = this.components[childPath.format()]
      if (cNode) {
        this.initialiseComponent(cNode.component, childPath)
      }
    })

    // Flush render effects queued for this render pass (this component's own
    // onRender effects, plus any from views newly mounted directly within it)
    // now that the DOM for the whole pass has been built. Deferred rather than
    // run inline during diffing, since an effect could synchronously trigger
    // another render of a component whose vdom tree is still being traversed.
    //
    // Looped because running one can queue another: an onRender effect whose
    // chain contains an afterCommit adds to this list while it is draining.
    let pending = this.pendingRenderEffects.splice(0)
    while (pending.length > 0) {
      pending.forEach(({ path, effects }) => {
        effects.forEach(effect => this.runEffect(effect, path))
      })
      pending = this.pendingRenderEffects.splice(0)
    }
  }

  private compareNodeSequences(
    oldNodes: InternalNode | undefined,
    newNodes: readonly Node<unknown, unknown>[],
    parent: ParentNode,
    ancestorComponentPath: ComponentPath,
  ): void {
    const mutNewNodes = [...newNodes]

    // The cursor into the old child list cannot simply be carried across the
    // loop. convertNodeToInternalNode adopts existing views and components --
    // it reuses them by identity, from the registry -- and they may be adopted
    // out of *this* list, which detaches them and clears their sibling links.
    // A carried cursor would then anchor the next insertion against a node
    // that has just been moved inside the subtree we built, which throws
    // ("the new child element contains the parent") or corrupts the list.
    //
    // Deriving the cursor from the last node we kept avoids that: detach
    // repairs the surviving siblings' links, so a kept node's nextSibling is
    // always current, however much was adopted out from behind it.
    let lastKept: InternalNode | undefined = undefined
    let cursor = oldNodes

    while (mutNewNodes.length > 0) {
      const newNode = mutNewNodes.shift()!

      const correspondingOldNode = this.findCorrespondingOldNode(
        newNode,
        cursor,
        ancestorComponentPath,
      )

      if (correspondingOldNode) {
        if (correspondingOldNode !== cursor) {
          cursor?.before(correspondingOldNode)
        }
        this.compareNodes(correspondingOldNode, newNode, ancestorComponentPath)
        // compareNodes may have replaced that node rather than updating it in
        // place (removeOldAndAddNew). If it did, the replacement now occupies
        // the slot, and remembering the node that was removed would leave the
        // rest of the old children unreachable -- so they would never be
        // cleaned up and would linger on screen alongside their replacements.
        lastKept =
          correspondingOldNode.parent === parent
            ? correspondingOldNode
            : lastKept
              ? lastKept.nextSibling
              : parent.firstChild
        cursor = lastKept ? lastKept.nextSibling : parent.firstChild
      } else {
        const newInternalNode = this.convertNodeToInternalNode(
          newNode,
          ancestorComponentPath,
        )
        cursor = lastKept ? lastKept.nextSibling : parent.firstChild
        if (cursor) {
          cursor.before(newInternalNode)
        } else {
          parent.append(newInternalNode)
        }
        lastKept = newInternalNode
        cursor = newInternalNode.nextSibling
      }
    }

    let oldNode = lastKept ? lastKept.nextSibling : parent.firstChild

    while (oldNode) {
      const next = oldNode.nextSibling
      this.removeNode(oldNode, ancestorComponentPath)
      oldNode = next
    }
  }

  private removeNode(
    oldNode: InternalNode,
    ancestorComponentPath: ComponentPath,
  ): void {
    detach(oldNode)

    // `detach` takes the real node out for an element or text node, but a
    // component or view has none of its own -- so its descendants' real nodes
    // are still in the document, and nothing below removes them. Left alone,
    // a conditionally rendered view or component disappears from the vdom and
    // stays on screen; swap one for different content in the same slot and you
    // see both.
    //
    // Deliberately here rather than in `detach`, which is also how a view or
    // component gets picked up in order to be re-attached somewhere else (see
    // convertNodeToInternalNode). Tearing its DOM out on that path would be
    // wasted work at best.
    if (oldNode._type === 'ComponentNode' || oldNode._type === 'ViewNode') {
      realNodesFor(oldNode).forEach(realNode => realNode.remove())
    }

    // TODO: event listeners

    // An arrow rather than a function declaration, so it reads `this`
    // directly instead of needing an alias.
    const removeNodeRecords = (
      node: InternalNode,
      ancestorComponentPath: ComponentPath,
    ): void => {
      switch (node._type) {
        case 'InternalTextNode':
          return
        case 'InternalElementNode': {
          this.eventManager.setElementListeners(node)
          return
        }
        case 'ViewNode': {
          this.eventManager.removeContainerListeners(node)
          const viewPath = componentPath(
            node.nodeId,
            ancestorComponentPath,
          ).format()
          delete this.views[viewPath]
          delete this.watchedKeys[viewPath]
          return
        }
        case 'ComponentNode': {
          this.eventManager.removeContainerListeners(node)
          const compPath = componentPath(
            node.nodeId,
            ancestorComponentPath,
          ).format()
          delete this.components[compPath]
          delete this.watchedKeys[compPath]
          this.removedComponents[compPath] = node
          return
        }
      }
    }

    foldTree(
      oldNode,
      ancestorComponentPath,
      undefined,
      (node, ancestorComponentId) => {
        removeNodeRecords(node, ancestorComponentId)
      },
    )
  }

  private compareNodes(
    oldNode: InternalNode,
    newNode: Node<unknown, unknown>,
    ancestorComponentPath: ComponentPath,
  ): void {
    const parent = oldNode.parent

    const removeOldAndAddNew = () => {
      // Anchor on the node *before* this one. It survives both the removal and
      // the conversion; the node after does not, because converting newNode
      // can move an existing view or component -- possibly that very sibling --
      // into the subtree being built, leaving nothing valid to insert against.
      const prevSibling = oldNode.prevSibling
      const nextSibling = oldNode.nextSibling
      this.removeNode(oldNode, ancestorComponentPath)
      const newInternalNode = this.convertNodeToInternalNode(
        newNode,
        ancestorComponentPath,
      )
      if (prevSibling && prevSibling.parent === parent) {
        prevSibling.after(newInternalNode)
      } else if (nextSibling && nextSibling.parent === parent) {
        // `before`, not `after`: the replacement belongs where the old node
        // was, which is in front of this sibling rather than behind it.
        nextSibling.before(newInternalNode)
      } else if (parent) {
        parent.append(newInternalNode)
      }
    }

    switch (newNode._type) {
      case 'Text': {
        if (oldNode._type !== 'InternalTextNode') {
          removeOldAndAddNew()
          return
        }

        updateText(oldNode, newNode.text)
        return
      }

      case 'Element': {
        if (
          oldNode._type !== 'InternalElementNode' ||
          oldNode.tag !== newNode.tag ||
          oldNode.namespace !== newNode.namespace
        ) {
          removeOldAndAddNew()
          return
        }

        updateAttrs(oldNode, newNode.attrs)
        updateProps(oldNode, newNode.props)
        // Both sides: a reused element gaining its first listener needs
        // setElementListeners just as much as one changing or losing them.
        // Only skip when neither side has any.
        if (oldNode.eventListeners.length > 0 || newNode.listeners.length > 0) {
          oldNode.eventListeners = newNode.listeners
          this.eventManager.setElementListeners(oldNode)
        }

        // `children` is always an array -- `[]` for a void element like `br`
        // -- so this one case covers void and non-void alike.
        this.compareNodeSequences(
          oldNode.firstChild,
          newNode.children,
          oldNode,
          ancestorComponentPath,
        )
        return
      }

      case 'View': {
        if (
          oldNode._type !== 'ViewNode' ||
          !oldNode.nodeId.eq(newNode.nodeId)
        ) {
          removeOldAndAddNew()
          return
        }

        if (eq(oldNode.params, newNode.params)) {
          return
        }

        const newNodeGroup = newNode.render()
        oldNode.params = newNode.params
        // Only the DOM half. Mount effects belong to the first mount, and
        // this is a re-render.
        oldNode.containerListeners = partitionListeners(
          newNodeGroup.listeners,
        ).domListeners

        this.eventManager.setContainerListeners(oldNode)
        this.noteWatches(
          componentPath(newNode.nodeId, ancestorComponentPath),
          newNodeGroup,
          ancestorComponentPath,
        )

        this.compareNodeSequences(
          oldNode.firstChild,
          newNodeGroup.nodes,
          oldNode,
          ancestorComponentPath,
        )
        return
      }

      case 'Component': {
        if (
          oldNode._type !== 'ComponentNode' ||
          !oldNode.nodeId.eq(newNode.nodeId)
        ) {
          removeOldAndAddNew()
          return
        }

        if (oldNode.state._type !== 'Ready') {
          oldNode.component = newNode.component
          return
        }

        if (oldNode.onEvent.length > 0 || newNode.onEvent.length > 0) {
          oldNode.onEvent = newNode.onEvent
          this.eventManager.setContainerListeners(oldNode)
        }

        if (eq(oldNode.component.params, newNode.component.params)) {
          oldNode.component = newNode.component
          return
        }

        this.injectComponentCss(newNode.component)

        const newNodeGroup = newNode.component.view(
          oldNode.state.value,
          newNode.component.params,
        )

        oldNode.containerListeners = partitionListeners(
          newNodeGroup.listeners,
        ).domListeners
        this.eventManager.setContainerListeners(oldNode)
        this.noteWatches(
          componentPath(newNode.nodeId, ancestorComponentPath),
          newNodeGroup,
        )

        oldNode.component = newNode.component

        this.compareNodeSequences(
          oldNode.firstChild,
          newNodeGroup.nodes,
          oldNode,
          componentPath(newNode.nodeId, ancestorComponentPath),
        )
        return
      }

      default:
        exhaustivenessCheck(newNode)
    }
  }

  private convertNodeToInternalNode(
    node: Node<unknown, unknown>,
    ancestorComponentId: ComponentPath,
  ): InternalNode {
    switch (node._type) {
      case 'Text':
        return internalTextNode(this.document, node.text)

      case 'Element': {
        const internalElement = internalElementNode(
          this.document,
          node.tag,
          node.namespace,
          node.nodeId,
          node.attrs,
          node.listeners,
          node.props,
        )

        if (node.listeners.length > 0) {
          this.eventManager.setElementListeners(internalElement)
        }

        // Empty for a void element, so this loop runs zero times.
        node.children.forEach(childNode => {
          internalElement.append(
            this.convertNodeToInternalNode(childNode, ancestorComponentId),
          )
        })

        return internalElement
      }

      case 'View': {
        const viewId = componentPath(node.nodeId, ancestorComponentId).format()

        const existingView = this.views[viewId]
        if (existingView) {
          detach(existingView)
          this.compareNodes(existingView, node, ancestorComponentId)
          return existingView
        }

        const vNode = viewNode(node)
        const nodeGroup = node.render()
        const { mountEffects, domListeners } = partitionListeners(
          nodeGroup.listeners,
        )

        vNode.params = node.params
        vNode.containerListeners = domListeners
        nodeGroup.nodes.forEach(childNode => {
          vNode.append(
            this.convertNodeToInternalNode(childNode, ancestorComponentId),
          )
        })
        this.eventManager.setContainerListeners(vNode)
        this.views[viewId] = vNode

        if (!this.alreadyMountedPaths.has(viewId) && mountEffects.length > 0) {
          this.pendingRenderEffects.push({
            path: ancestorComponentId,
            effects: mountEffects,
          })
        }
        this.noteWatches(
          componentPath(node.nodeId, ancestorComponentId),
          nodeGroup,
          ancestorComponentId,
        )

        return vNode
      }

      case 'Component': {
        const compId = componentPath(node.nodeId, ancestorComponentId).format()

        const existingComp = this.components[compId]
        if (existingComp) {
          detach(existingComp)
          this.compareNodes(existingComp, node, ancestorComponentId)
          return existingComp
        }

        const cNode = componentNode(node.component, node.nodeId)
        if (node.onEvent.length > 0) {
          cNode.onEvent = node.onEvent
          this.eventManager.setContainerListeners(cNode)
        }

        this.injectComponentCss(node.component)
        this.components[compId] = cNode
        this.addedComponents.push(
          componentPath(node.nodeId, ancestorComponentId),
        )
        return cNode
      }

      default:
        return exhaustivenessCheck(node)
    }
  }

  /**
   * Return an old node that can be compared to `newNode`.
   *
   * If the old node represent the same node as `newNode`, return it.
   *
   * If the same node isn't found, return the first node if it is `comparable`,
   * otherwise return undefined. (We don't move nodes if they are comparable but
   * not the same).
   */
  private findCorrespondingOldNode(
    newNode: Node<unknown, unknown>,
    oldNodes: InternalNode | undefined,
    ancestorComponentPath: ComponentPath,
  ): InternalNode | undefined {
    if (typeof newNode !== 'string' && newNode._type === 'Component') {
      const registeredComponent =
        this.components[
          componentPath(newNode.nodeId, ancestorComponentPath).format()
        ]
      if (registeredComponent) {
        return registeredComponent
      }
    }

    if (typeof newNode !== 'string' && newNode._type === 'View') {
      const registeredView =
        this.views[
          componentPath(newNode.nodeId, ancestorComponentPath).format()
        ]
      if (registeredView) {
        return registeredView
      }
    }

    let next: InternalNode | undefined = oldNodes
    while (next) {
      if (getNodesRelationship(next, newNode) === 'same') {
        return next
      }

      next = next.nextSibling
    }

    if (oldNodes) {
      if (getNodesRelationship(oldNodes, newNode) === 'comparable') {
        return oldNodes
      }
    }

    return undefined
  }
}

//   private removeNode(_node: InternalNode): void {

//   }

//   private compareElements(
//     _oldNode: InternalElementNode,
//     _newNode: Element<unknown, unknown>
//   ): void { }
// }

function getNodesRelationship(
  oldNode: InternalNode,
  newNode: Node<unknown, unknown>,
): 'same' | 'unrelated' | 'comparable' {
  if (oldNode._type === 'InternalTextNode' && newNode._type !== 'Text') {
    return 'unrelated'
  }

  switch (newNode._type) {
    // Text carries no identity, so two text nodes are always worth comparing
    // -- `updateText` will no-op if they match.
    case 'Text':
      return oldNode._type === 'InternalTextNode' ? 'comparable' : 'unrelated'

    case 'Element': {
      if (oldNode._type === 'InternalElementNode') {
        if (newNode.nodeId) {
          if (oldNode.nodeId) {
            return newNode.nodeId.eq(oldNode.nodeId) ? 'same' : 'unrelated'
          }
        } else if (oldNode.nodeId) {
          return 'unrelated'
        }

        const oldId = getId(oldNode.attrs)
        const newId = getId(newNode.attrs)

        if (newId) {
          if (oldId) {
            return oldId === newId ? 'same' : 'unrelated'
          } else {
            return 'unrelated'
          }
        } else if (oldId) {
          return 'unrelated'
        }

        // The namespace is part of an element's identity: patching an HTML
        // <title> into an SVG one would leave the wrong element in the tree
        // wearing the right attributes.
        return oldNode.tag === newNode.tag &&
          oldNode.namespace === newNode.namespace
          ? 'comparable'
          : 'unrelated'
      } else {
        return 'unrelated'
      }
    }
    case 'View':
      if (oldNode._type === 'ViewNode') {
        return newNode.nodeId.eq(oldNode.nodeId) ? 'same' : 'unrelated'
      } else {
        return 'unrelated'
      }
    case 'Component':
      if (oldNode._type === 'ComponentNode') {
        return newNode.nodeId.eq(oldNode.nodeId) ? 'same' : 'unrelated'
      } else {
        return 'unrelated'
      }

    default:
      return exhaustivenessCheck(newNode)
  }
}

export function foldTree<A>(
  root: InternalNode,
  ancestorComponentPath: ComponentPath,
  init: A,
  f: (node: InternalNode, ancestorComponentId: ComponentPath, acc: A) => A,
): A {
  let acc = init

  function visit(
    n: InternalNode,
    ancestorComponentPath: ComponentPath,
    moveThroushSiblings: boolean,
  ) {
    acc = f(n, ancestorComponentPath, acc)
    switch (n._type) {
      case 'InternalTextNode': {
        break
      }
      case 'InternalElementNode':
      case 'ViewNode': {
        if (n.firstChild) {
          visit(n.firstChild, ancestorComponentPath, true)
        }
        break
      }
      case 'ComponentNode': {
        if (n.firstChild) {
          visit(
            n.firstChild,
            componentPath(n.nodeId, ancestorComponentPath),
            true,
          )
        }
        break
      }

      default: {
        exhaustivenessCheck(n)
      }
    }

    if (moveThroushSiblings) {
      let next = n.nextSibling
      while (next) {
        visit(next, ancestorComponentPath, false)
        next = next.nextSibling
      }
    }
  }

  visit(root, ancestorComponentPath, false)
  return acc
}
