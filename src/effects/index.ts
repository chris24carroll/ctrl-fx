/**
 * The effect system's public surface.
 *
 * What was one 2,400-line file is now one module per subject. The split is by
 * *what the effect acts on* -- the clock, the clipboard, storage, history --
 * rather than by layer, so a builder sits next to the error type it returns and
 * next to its siblings.
 *
 * `db/` is nested under here for the same reason: nothing outside the effect
 * system imports it, and a `DbEffect` has no way to run except through
 * `runDbTransaction`. `utils/url/` stays outside, because the router and the DOM
 * layer's popstate handling both need URLs without needing effects.
 *
 * This module re-exports all of it, so `from 'ctrl-fx/effects'` stays the one
 * import an application needs and the internal layout can change without
 * touching a call site.
 */

// --- the effect itself ------------------------------------------------------
export {
  flatMap,
  isEffect,
  pure,
  suspend,
  type Effect,
  type FlatMap,
  type Return,
  type Suspend,
} from './effect'
export type { Operation } from './operations'

// --- values the effects speak in --------------------------------------------
export {
  permission,
  taskId,
  uuidFromString,
  type DownloadInput,
  type Permission,
  type StorageTarget,
  type TaskId,
  type Uuid,
} from './platform'

import { pure as pureEffect, type Effect } from './effect'
import { postBroadcastMessage, subscribeToBroadcastChannel } from './broadcast'
import {
  clearAppBadge,
  download,
  getNotificationPermission,
  log,
  requestNotificationPermission,
  setAppBadge,
  setDocumentTitle,
} from './browser'
import { readClipboard, writeClipboard } from './clipboard'
import { matchesMediaQuery, subscribeToMediaQuery } from './mediaquery'
import {
  measureElement,
  measureElements,
  observeElementSize,
} from './elementsize'
import {
  afterCommit,
  async,
  cancelTask,
  fireEvent,
  noop,
  product as productEffect,
  scheduleTask,
  setTimeout,
  traverse as traverseEffect,
} from './control'
import { openDatabase, runDbTransaction } from './database'
import { alert, confirm, prompt } from './dialog'
import {
  generateUuid,
  getRandom,
  getTime,
  getViewportSize,
  isOnline,
} from './environment'
import { focusElement, rememberFocus, restoreFocus } from './focus'
import {
  getLocation,
  go,
  pushState,
  replaceState,
  setScrollRestoration,
} from './history'
import { getJson, makeHttpRequest } from './http'
import { ResultTransformer, resultT as resultTEffect } from './result'
import {
  getWindowScrollPosition,
  scrollElement,
  scrollIntoView,
  scrollWindow,
} from './scroll'
import { getState, updateState, updateStateWithViewTransition } from './state'
import {
  clearLocalStorage,
  clearSessionStorage,
  getLocalStorageItem,
  getSessionStorageItem,
  removeLocalStorageItem,
  removeSessionStorageItem,
  setLocalStorageItem,
  setSessionStorageItem,
} from './storage'
import type { Result } from '../utils/result'

// --- the builders, by subject -----------------------------------------------
export { postBroadcastMessage, subscribeToBroadcastChannel } from './broadcast'
export { matchesMediaQuery, subscribeToMediaQuery } from './mediaquery'
export {
  elementSizeError,
  measureElement,
  measureElements,
  observeElementSize,
  type ElementRect,
  type ElementSize,
  type ElementSizeError,
} from './elementsize'
export {
  clearAppBadge,
  download,
  getNotificationPermission,
  log,
  requestNotificationPermission,
  setAppBadge,
  setDocumentTitle,
} from './browser'
export {
  clipboardError,
  readClipboard,
  writeClipboard,
  type ClipboardError,
} from './clipboard'
export {
  afterCommit,
  async,
  cancelTask,
  fireEvent,
  noop,
  product,
  scheduleTask,
  setTimeout,
  traverse,
} from './control'
export { customEffect } from './custom'
export { openDatabase, runDbTransaction } from './database'
export { alert, confirm, prompt } from './dialog'
export {
  generateUuid,
  getRandom,
  getTime,
  getViewportSize,
  isOnline,
} from './environment'
export {
  focusElement,
  focusElementError,
  rememberFocus,
  restoreFocus,
  type FocusElementError,
} from './focus'
export {
  getLocation,
  go,
  pushState,
  replaceState,
  setScrollRestoration,
  type ScrollRestoration,
} from './history'
export { getJson, makeHttpRequest } from './http'
export { ResultTransformer, resultT } from './result'
export {
  getWindowScrollPosition,
  savedScrollFrom,
  scrollElement,
  scrollElementError,
  scrollIntoView,
  scrollStateKey,
  scrollWindow,
  withSavedScroll,
  type ScrollElementError,
  type ScrollOptions,
  type ScrollPosition,
} from './scroll'
export { getState, updateState, updateStateWithViewTransition } from './state'
export {
  clearLocalStorage,
  clearSessionStorage,
  getLocalStorageItem,
  getSessionStorageItem,
  removeLocalStorageItem,
  removeSessionStorageItem,
  setLocalStorageItem,
  setSessionStorageItem,
} from './storage'
export { handleEvent, mapEvent, mapState } from './transform'

// --- vocabulary borrowed from the neighbouring modules ----------------------
//
// Re-exported so an application that only imports `effects` still has names for
// everything the builders hand back.
export type { DbEffect } from './db/effect'
export type { DbSetupEffect } from './db/setup'
export type {
  ConstraintError,
  DbError,
  NotFoundError,
  UnexpectedError,
} from './db/errors'
export type { DbName, DbVersion, ObjectStore } from './db/index'
export type {
  DecodingError,
  Headers,
  HttpError,
  HttpRequest,
  HttpResponse,
  Json,
  Method,
  RequestError,
  ResponseBody,
} from './http'
export type { Fragment } from '../utils/url/fragment'
export type { InternalLocation } from '../utils/url/location'
export { formatLocation, parseInternalLocation } from '../utils/url/location'
export type { Path } from '../utils/url/path'
export type { QueryParam } from '../utils/url/queryparam'
export type { Lens } from '../utils/lens'
export type { Result } from '../utils/result'

/**
 * Returns all built-in effect constructors with `State` and `Event` pre-applied.
 * Call this once per module, passing your application's state and event types,
 * and destructure the effects you need. This removes the need to repeat the
 * type parameters at every call site.
 *
 * ```ts
 * const { updateState, getTime, scheduleTask } = makeEffects<MyState, MyEvent>()
 * ```
 *
 * Only builders that *need* the pre-application are here. `mapState` and
 * `mapEvent` take an effect as their argument, so both parameters are inferred
 * at the call site already; `customEffect` is a factory rather than a builder.
 * Import those three directly.
 *
 * The handful with extra type parameters of their own are written as methods,
 * because there is no way to apply two of a function's four parameters and
 * leave the rest open.
 */
export function makeEffects<State, Event>() {
  return {
    afterCommit: afterCommit<State, Event>,
    alert: alert<State, Event>,
    async: async<State, Event>,
    cancelTask: cancelTask<State, Event>,
    clearAppBadge: clearAppBadge<State, Event>,
    clearLocalStorage: clearLocalStorage<State, Event>,
    clearSessionStorage: clearSessionStorage<State, Event>,
    confirm: confirm<State, Event>,
    download: download<State, Event>,
    fireEvent: fireEvent<State, Event>,
    focusElement: focusElement<State, Event>,
    generateUuid: generateUuid<State, Event>,
    getJson: getJson<State, Event>,
    getLocalStorageItem: getLocalStorageItem<State, Event>,
    getLocation: getLocation<State, Event>,
    getNotificationPermission: getNotificationPermission<State, Event>,
    getRandom: getRandom<State, Event>,
    getSessionStorageItem: getSessionStorageItem<State, Event>,
    getState: getState<State, Event>,
    getTime: getTime<State, Event>,
    getViewportSize: getViewportSize<State, Event>,
    isOnline: isOnline<State, Event>,
    getWindowScrollPosition: getWindowScrollPosition<State, Event>,
    go: go<State, Event>,
    log: log<State, Event>,
    makeHttpRequest: makeHttpRequest<State, Event>,
    matchesMediaQuery: matchesMediaQuery<State, Event>,
    measureElement: measureElement<State, Event>,
    measureElements: measureElements<State, Event>,
    noop: noop<State, Event>,
    observeElementSize: observeElementSize<State, Event>,
    openDatabase: openDatabase<State, Event>,
    postBroadcastMessage: postBroadcastMessage<State, Event>,
    prompt: prompt<State, Event>,
    pushState: pushState<State, Event>,
    readClipboard: readClipboard<State, Event>,
    rememberFocus: rememberFocus<State, Event>,
    removeLocalStorageItem: removeLocalStorageItem<State, Event>,
    removeSessionStorageItem: removeSessionStorageItem<State, Event>,
    replaceState: replaceState<State, Event>,
    requestNotificationPermission: requestNotificationPermission<State, Event>,
    restoreFocus: restoreFocus<State, Event>,
    runDbTransaction: runDbTransaction<State, Event>,
    scheduleTask: scheduleTask<State, Event>,
    scrollElement: scrollElement<State, Event>,
    scrollIntoView: scrollIntoView<State, Event>,
    scrollWindow: scrollWindow<State, Event>,
    setScrollRestoration: setScrollRestoration<State, Event>,
    setAppBadge: setAppBadge<State, Event>,
    setDocumentTitle: setDocumentTitle<State, Event>,
    setLocalStorageItem: setLocalStorageItem<State, Event>,
    setSessionStorageItem: setSessionStorageItem<State, Event>,
    setTimeout: setTimeout<State, Event>,
    subscribeToBroadcastChannel: subscribeToBroadcastChannel<State, Event>,
    subscribeToMediaQuery: subscribeToMediaQuery<State, Event>,
    updateState: updateState<State, Event>,
    updateStateWithViewTransition: updateStateWithViewTransition<State, Event>,
    writeClipboard: writeClipboard<State, Event>,

    pure<A>(a: A): Effect<State, Event, A> {
      return pureEffect(a)
    },
    product<A, B>(
      effectA: Effect<State, Event, A>,
      effectB: Effect<State, Event, B>,
    ): Effect<State, Event, [A, B]> {
      return productEffect(effectA, effectB)
    },
    traverse<A, B>(
      as: readonly A[],
      f: (a: A) => Effect<State, Event, B>,
    ): Effect<State, Event, readonly B[]> {
      return traverseEffect(as, f)
    },
    resultT<A, E>(
      effect: Effect<State, Event, Result<A, E>>,
    ): ResultTransformer<State, Event, A, E> {
      return resultTEffect<State, Event, A, E>(effect)
    },
  }
}
