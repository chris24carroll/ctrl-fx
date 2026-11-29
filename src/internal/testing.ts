/**
 * The test harness: a fake window, a way to drive an application, and
 * assertions over the tree it renders.
 *
 * The fake DOM itself lives in `fakedom.ts`. The dispatchers below build plain
 * object literals for events, which is what a decoder reads.
 */
import {
  FakeDocument as Document,
  FakeElementNode as ElementNode,
  FakeNode as Node,
  FakeTextNode as TextNode,
  type ViewTransitionMode,
} from './fakedom'
import type { PointerData, RawEvent } from '../dom/events'
import type { Attr } from '../dom/attrs'
import type { Component } from '../dom/components'
import { pure } from '../effects'
import {
  defaultTestConfig,
  newTestData,
  type ClickModifiers,
  type KeyOptions,
  type DomElement,
  type DomNode,
  type Interaction,
  type TestableComponent,
  type TestableDom,
  type TestConfig,
  type TestData,
} from '../testing'
import { type NonEmptyArray } from '../utils/types'
import { exhaustivenessCheck } from '../utils/assert'
import { ComponentManager } from './cmpmgr'
import type { RealElement, RealWindow } from './realdom'
import { noopStyleRegistry } from './styleregistry'
import { makeTestingInterpreter } from './testinginterpreter'

export type RealLocation = {
  protocol: string
  hostname: string
  port: string
  pathname: string
  search: string
  hash: string
}

export class Window {
  document = new Document()
  innerWidth: number = 1024
  innerHeight: number = 768
  location: RealLocation = {
    protocol: 'http',
    hostname: 'localhost',
    port: '8080',
    pathname: '/',
    search: '',
    hash: '',
  }
  eventListeners: {
    type: string
    listener: (event: RawEvent) => void
    options: { capture?: boolean; passive?: boolean }
  }[] = []

  addEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    options: { capture?: boolean; passive?: boolean },
  ): void {
    this.eventListeners.push({
      type,
      listener,
      options,
    })
  }

  /**
   * Fans an event out to the window listeners registered for its type. The
   * real window has this; the fake one didn't need it until eventmgr's
   * popstate handling started re-dispatching 'locationchange' through it.
   * Copies the list first, since a listener may register or remove others.
   */
  dispatchEvent(event: { type: string }): void {
    this.eventListeners
      .filter(el => el.type === event.type)
      .slice()
      .forEach(el => el.listener(event as unknown as RawEvent))
  }

  removeEventListener(
    type: string,
    listener: (event: RawEvent) => void,
    useCapture: boolean,
  ): void {
    this.eventListeners = this.eventListeners.filter(el => {
      return !(
        el.type === type &&
        el.listener === listener &&
        (useCapture ? el.options.capture : !el.options.capture)
      )
    })
  }
}

function serializeElement(elem: ElementNode): DomElement {
  const attrs: Attr[] = Object.entries(elem.attributes).map(
    ([name, value]) => ({ name, value }),
  )
  const childNodes: DomNode[] = []
  let child = elem.firstChild
  while (child) {
    if (child instanceof TextNode) {
      childNodes.push(child.nodeValue)
    } else if (child instanceof ElementNode) {
      childNodes.push(serializeElement(child))
    }
    child = child.nextSibling
  }
  return {
    tag: elem.tagName,
    namespaceURI: elem.namespaceURI,
    attrs,
    childNodes,
  }
}

export function serializeDom(doc: Document): TestableDom {
  return {
    head: serializeElement(doc.head),
    body: serializeElement(doc.body),
  }
}

function dispatchClick(element: ElementNode, modifiers: ClickModifiers): void {
  const syntheticEvent = {
    type: 'click',
    target: null,
    eventPhase: 2,
    button: modifiers.button ?? 0,
    shiftKey: modifiers.shiftKey ?? false,
    ctrlKey: modifiers.ctrlKey ?? false,
    altKey: modifiers.altKey ?? false,
    metaKey: modifiers.metaKey ?? false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopImmediatePropagation() {
      this.propagationStopped = true
    },
  }

  for (const entry of element.eventListeners) {
    if (entry.type === 'click') {
      entry.listener(syntheticEvent as unknown as RawEvent)
      if (syntheticEvent.propagationStopped) {
        break
      }
    }
  }
}

function pointerEvent(
  name: string,
  pointer: Partial<PointerData>,
): RawEvent & { propagationStopped: boolean } {
  const event = {
    type: name,
    target: null,
    eventPhase: 2,
    pointerId: pointer.pointerId ?? 1,
    pointerType: pointer.pointerType ?? 'mouse',
    button: pointer.button ?? 0,
    clientX: pointer.clientX ?? 0,
    clientY: pointer.clientY ?? 0,
    pressure: pointer.pressure ?? 0.5,
    ...(pointer.coalesced !== undefined
      ? { getCoalescedEvents: () => pointer.coalesced! }
      : {}),
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      event.defaultPrevented = true
    },
    stopImmediatePropagation() {
      event.propagationStopped = true
    },
  }
  return event as unknown as RawEvent & { propagationStopped: boolean }
}

function keyEvent(
  key: string,
  options: KeyOptions,
): RawEvent & { propagationStopped: boolean } {
  const into = options.into ?? 'other'
  const event = {
    type: 'keydown',
    target:
      into === 'field'
        ? { tagName: 'INPUT', type: 'text' }
        : into === 'control'
          ? { tagName: 'BUTTON' }
          : null,
    eventPhase: 2,
    key,
    code: key,
    shiftKey: options.shiftKey ?? false,
    ctrlKey: options.ctrlKey ?? false,
    altKey: options.altKey ?? false,
    metaKey: options.metaKey ?? false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      event.defaultPrevented = true
    },
    stopImmediatePropagation() {
      event.propagationStopped = true
    },
  }
  return event as unknown as RawEvent & { propagationStopped: boolean }
}

function dispatchKey(
  element: ElementNode,
  key: string,
  options: KeyOptions,
): void {
  const event = keyEvent(key, options)
  for (const entry of element.eventListeners) {
    if (entry.type === 'keydown') {
      entry.listener(event)
      if (event.propagationStopped) break
    }
  }
}

function dispatchPointer(
  element: ElementNode,
  name: string,
  pointer: Partial<PointerData>,
): void {
  const event = pointerEvent(name, pointer)
  for (const entry of element.eventListeners) {
    if (entry.type === name) {
      entry.listener(event)
      if (event.propagationStopped) break
    }
  }
}

function dispatchSubmit(element: ElementNode): void {
  const syntheticEvent = {
    type: 'submit',
    target: null,
    eventPhase: 2,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopImmediatePropagation() {
      this.propagationStopped = true
    },
  }

  for (const entry of element.eventListeners) {
    if (entry.type === 'submit') {
      entry.listener(syntheticEvent as unknown as RawEvent)
      if (syntheticEvent.propagationStopped) {
        break
      }
    }
  }
}

function dispatchCustomEvent(
  element: ElementNode,
  eventName: string,
  detail: unknown,
): void {
  const syntheticEvent = {
    type: eventName,
    detail,
    target: null,
    eventPhase: 2,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopImmediatePropagation() {
      this.propagationStopped = true
    },
  }

  for (const entry of element.eventListeners) {
    if (entry.type === eventName) {
      entry.listener(syntheticEvent as unknown as RawEvent)
      if (syntheticEvent.propagationStopped) {
        break
      }
    }
  }
}

function dispatchTextInput(element: ElementNode, value: string): void {
  const syntheticEvent = {
    type: 'input',
    target: {
      tagName: 'INPUT',
      value,
      selectionStart: value.length,
      selectionEnd: value.length,
    },
    eventPhase: 2,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopImmediatePropagation() {
      this.propagationStopped = true
    },
  }

  for (const entry of element.eventListeners) {
    if (entry.type === 'input') {
      entry.listener(syntheticEvent as unknown as RawEvent)
      if (syntheticEvent.propagationStopped) {
        break
      }
    }
  }
}

function querySelectorAllInApp(
  window: Window,
  selector: string,
): ElementNode[] {
  const appRoot = window.document.getElementById('app')
  if (!appRoot) return []
  const results: ElementNode[] = []
  let child: Node | null = appRoot.firstChild
  while (child) {
    if (child instanceof ElementNode) {
      results.push(...child.querySelectorAll(selector))
    }
    child = child.nextSibling
  }
  return results
}

export function makeWindow(): Window {
  const win = new Window()
  const root = win.document.createElement('div')
  root.setAttribute('id', 'app')
  win.document.body.append(root)
  return win
}

class TestableComponentImpl<
  State,
  Params,
  Event,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  Custom = {},
> implements TestableComponent<State, Params, Event, Custom> {
  readonly config: TestConfig
  readonly data: TestData<Custom>
  readonly dom: TestableDom
  private readonly _component: Component<State, Params, Event>
  readonly state: State
  private readonly _window: Window
  // Component paths already mounted by a previous ComponentManager in this
  // chain of .run() calls. Each .run() mounts a fresh ComponentManager (the
  // DOM/scheduler/subscriptions don't persist), so without this, onRender
  // effects would fire again on every chained .run() even though, from the
  // test's perspective, the component was already mounted.
  private readonly _mountedPaths: ReadonlySet<string>

  constructor(
    component: Component<State, Params, Event>,
    state: State,
    config: TestConfig,
    data: TestData<Custom>,
    dom: TestableDom,
    window: Window,
    mountedPaths: ReadonlySet<string>,
  ) {
    this._component = component
    this.state = state
    this.config = config
    this.data = data
    this.dom = dom
    this._window = window
    this._mountedPaths = mountedPaths
  }

  withConfig(
    config: TestConfig,
  ): TestableComponent<State, Params, Event, Custom> {
    return new TestableComponentImpl(
      this._component,
      this.state,
      config,
      this.data,
      this.dom,
      this._window,
      this._mountedPaths,
    )
  }

  withData(
    data: TestData<Custom>,
  ): TestableComponent<State, Params, Event, Custom> {
    return new TestableComponentImpl(
      this._component,
      this.state,
      this.config,
      data,
      this.dom,
      this._window,
      this._mountedPaths,
    )
  }

  run(
    ...interactions: Interaction[]
  ): TestableComponent<State, Params, Event, Custom> {
    const win = makeWindow()
    const {
      interpreter,
      getData,
      advanceTime,
      fireBroadcast,
      changeMediaQuery,
      resizeElement,
    } = makeTestingInterpreter(
      this.data,
      win as unknown as RealWindow,
      this.config,
    )

    const currentState = this.state
    const wrappedComponent: Component<State, Params, Event> = {
      ...this._component,
      initialState: (_params: Params) => pure(currentState),
    }

    const appNode = win.document.getElementById(
      'app',
    )! as unknown as RealElement
    const mgr = new ComponentManager(
      wrappedComponent as Component<unknown, unknown, unknown>,
      appNode,
      win as unknown as RealWindow,
      interpreter,
      noopStyleRegistry(),
      { alreadyMountedPaths: this._mountedPaths },
    )

    for (const interaction of interactions) {
      if ('_type' in interaction) {
        switch (interaction._type) {
          case 'AdvanceTime':
            advanceTime(interaction.milliseconds)
            break
          case 'ReceiveBroadcast':
            fireBroadcast(interaction.channel, interaction.message)
            break
          case 'ChangeMediaQuery':
            changeMediaQuery(interaction.query, interaction.matches)
            break
          case 'ResizeElement':
            resizeElement(interaction.selector, interaction.size)
            break
          case 'FireCustomEvent': {
            const qs = interaction.selector
            const cssSelector = qs.selector
            const results = win.document.body.querySelectorAll(cssSelector)
            results.forEach(el =>
              dispatchCustomEvent(
                el,
                interaction.eventName,
                interaction.detail,
              ),
            )
            break
          }
          case 'PressKey': {
            if (interaction.target === 'document') {
              win.document.dispatchEvent(
                keyEvent(interaction.key, interaction.options),
              )
              break
            }
            win.document.body
              .querySelectorAll(interaction.target.selector)
              .forEach(el =>
                dispatchKey(el, interaction.key, interaction.options),
              )
            break
          }
          case 'FirePointer': {
            if (interaction.target === 'document') {
              win.document.dispatchEvent(
                pointerEvent(interaction.name, interaction.pointer),
              )
              break
            }
            win.document.body
              .querySelectorAll(interaction.target.selector)
              .forEach(el =>
                dispatchPointer(el, interaction.name, interaction.pointer),
              )
            break
          }
          case 'Submit': {
            const qs = interaction.selector
            const cssSelector = qs.selector
            const results = win.document.body.querySelectorAll(cssSelector)
            results.forEach(el => dispatchSubmit(el))
            break
          }
          case 'TextInput': {
            const qs = interaction.selector
            const cssSelector = qs.selector
            const results = win.document.body.querySelectorAll(cssSelector)
            results.forEach(el => dispatchTextInput(el, interaction.value))
            break
          }
          default:
            exhaustivenessCheck(interaction)
        }
      } else {
        switch (interaction.type) {
          case 'Click': {
            const qs = interaction.selector
            const cssSelector = qs.selector
            const results = win.document.body.querySelectorAll(cssSelector)

            switch (qs._type) {
              case 'ExactlyOne':
                if (results.length !== 1)
                  throw new Error(
                    `Expected exactly one element matching '${cssSelector}', found ${results.length}`,
                  )
                break
              case 'OneOrMore':
                if (results.length === 0)
                  throw new Error(
                    `Expected at least one element matching '${cssSelector}', found 0`,
                  )
                break
              case 'ZeroOrOne':
                if (results.length > 1)
                  throw new Error(
                    `Expected zero or one element matching '${cssSelector}', found ${results.length}`,
                  )
                break
              case 'ZeroOrMore':
                break
              default:
                exhaustivenessCheck(qs)
            }

            results.forEach(el => dispatchClick(el, interaction.modifiers))
            break
          }
          default:
            exhaustivenessCheck(interaction.type)
        }
      }
    }

    const stateAfter = mgr.getRootState()
    const newState =
      stateAfter._type === 'Ready' ? (stateAfter.value as State) : currentState

    return new TestableComponentImpl(
      this._component,
      newState,
      this.config,
      getData(),
      serializeDom(win.document),
      win,
      mgr.getMountedPaths(),
    )
  }

  find(selector: string): readonly DomElement[] {
    return querySelectorAllInApp(this._window, selector).map(serializeElement)
  }

  findOne(selector: string): DomElement {
    const results = querySelectorAllInApp(this._window, selector)
    if (results.length !== 1)
      throw new Error(
        `findOne('${selector}'): expected 1 element, found ${results.length}`,
      )
    return serializeElement(results[0])
  }

  findOneOrMore(selector: string): NonEmptyArray<DomElement> {
    const results = querySelectorAllInApp(this._window, selector)
    if (results.length === 0)
      throw new Error(
        `findOneOrMore('${selector}'): expected at least 1 element, found 0`,
      )
    return results.map(serializeElement) as NonEmptyArray<DomElement>
  }

  findMaybeOne(selector: string): DomElement | undefined {
    const results = querySelectorAllInApp(this._window, selector)
    if (results.length > 1)
      throw new Error(
        `findMaybeOne('${selector}'): expected 0 or 1 elements, found ${results.length}`,
      )
    return results.length === 0 ? undefined : serializeElement(results[0])
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export function testableComponent<State, Params, Event, Custom = {}>(
  component: Component<State, Params, Event>,
  config: TestConfig,
  data?: TestData<Custom>,
): TestableComponent<State, Params, Event, Custom> {
  const initialData = data || newTestData<Custom>()
  const win = makeWindow()
  const { interpreter, getData } = makeTestingInterpreter(
    initialData,
    win as unknown as RealWindow,
    config,
  )

  const appNode = win.document.getElementById('app')! as unknown as RealElement
  const mgr = new ComponentManager(
    component as Component<unknown, unknown, unknown>,
    appNode,
    win as unknown as RealWindow,
    interpreter,
    noopStyleRegistry(),
  )

  const stateAfter = mgr.getRootState()
  const currentState =
    stateAfter._type === 'Ready'
      ? (stateAfter.value as State)
      : (undefined as State)

  return new TestableComponentImpl(
    component,
    currentState,
    config,
    getData(),
    serializeDom(win.document),
    win,
    mgr.getMountedPaths(),
  )
}

/** Wraps a component for testing, filling in the default config. */
export function testComponent<State, Params, Event, Custom = object>(
  component: Component<State, Params, Event>,
  config?: TestConfig,
  data?: TestData<Custom>,
): TestableComponent<State, Params, Event, Custom> {
  return testableComponent(component, config ?? defaultTestConfig(), data)
}

export type { ViewTransitionMode }
