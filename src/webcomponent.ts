/**
 * Mounting a ctrl-fx component as a native custom element.
 *
 * Its own entry point (`ctrl-fx/webcomponent`) rather than part of
 * `ctrl-fx/extras`: it constructs a `ComponentManager` directly, so unlike the
 * modules there it is not an ordinary consumer of the public API. It is also
 * the only module that touches `customElements`, which an application
 * embedding ctrl-fx in someone else's page needs and one rendering a whole
 * page does not.
 */
import type { Component } from './dom/components'
import { ComponentManager } from './internal/cmpmgr'
import { domInterpreter } from './internal/dominterpreter'
import type { RealElement, RealWindow } from './internal/realdom'
import { realStyleRegistry } from './internal/styleregistry'

/** Options for `defineWebComponent`. */
export type WebComponentOptions<Event> = {
  /**
   * The DOM event name to dispatch for a given component event. Defaults to
   * `'event'` for every one of them, which is only useful for a component
   * with a single event.
   */
  events?: (event: Event) => string
}

/**
 * Registers a ctrl-fx component as a custom element.
 *
 * The component becomes the root of its own tree, and a root has no parent
 * component to receive what it fires -- so the events it fires are re-emitted
 * as DOM `CustomEvent`s on the element itself, with the typed event as
 * `detail`. They are dispatched `composed: true` so they cross the shadow
 * boundary, which is what lets the host page listen with a plain
 * `addEventListener` and never know ctrl-fx is involved.
 *
 * The tree is mounted into a shadow root, so the component's `css` applies to
 * it and nothing else, in either direction.
 *
 * @param tagName the custom element's name, which must contain a hyphen
 * @param component the component to mount
 * @param options optional configuration
 */
export function defineWebComponent<State, Event>(
  tagName: string,
  component: Component<State, void, Event>,
  options?: WebComponentOptions<Event>,
): void {
  class CtrlFxElement extends HTMLElement {
    private mgr: ComponentManager | null = null

    connectedCallback(): void {
      const shadow = this.attachShadow({ mode: 'open' })
      const mount = document.createElement('div')
      shadow.appendChild(mount)

      this.mgr = new ComponentManager(
        component as Component<unknown, unknown, unknown>,
        mount as unknown as RealElement,
        globalThis.window as unknown as RealWindow,
        domInterpreter,
        realStyleRegistry(),
        {
          onRootEvent: event => {
            const eventName = options?.events
              ? options.events(event as Event)
              : 'event'
            this.dispatchEvent(
              new CustomEvent(eventName, {
                detail: event,
                bubbles: true,
                composed: true,
              }),
            )
          },
        },
      )
    }

    disconnectedCallback(): void {
      this.mgr?.destroy()
      this.mgr = null
    }
  }

  customElements.define(tagName, CtrlFxElement)
}
