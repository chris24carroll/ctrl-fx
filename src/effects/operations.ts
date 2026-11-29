import type { DbEffect } from './db/effect'
import type { DbName, DbVersion, ObjectStore } from './db/index'
import type { DbSetupEffect } from './db/setup'
import type { HttpRequest } from './http'
import type { InternalLocation } from '../utils/url/location'
import type { Effect } from './effect'
import type { ElementSize } from './elementsize'
import type { ScrollOptions } from './scroll'
import type { ScrollRestoration } from './history'
import type { DownloadInput, StorageTarget, TaskId } from './platform'
/**
 * What an interpreter is asked to do.
 *
 * One variant per side effect the framework knows how to perform. An effect
 * carries exactly one of these; the interpreter switches on `_type` and does
 * the real work, which is the only place anything actually happens.
 *
 * Declared apart from the builders so this file reads as an inventory: what
 * the framework can do, in one list, without fifty function bodies between
 * the entries.
 */

type Alert = {
  _type: 'Alert'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  input: any
}

type AfterCommit<State, Event> = {
  _type: 'AfterCommit'
  input: Effect<State, Event, void>
}

type Async<State, Event> = {
  _type: 'Async'
  input: { effect: Effect<State, Event, void>; delayInMillis: number }
}

type CancelTask = {
  _type: 'CancelTask'
  input: TaskId
}

type ClearAppBadge = {
  _type: 'ClearAppBadge'
  input: void
}

type ReadClipboard = {
  _type: 'ReadClipboard'
  input: void
}

type WriteClipboard = {
  _type: 'WriteClipboard'
  input: string
}

type SetAppBadge = {
  _type: 'SetAppBadge'
  input: number
}

type SetDocumentTitle = {
  _type: 'SetDocumentTitle'
  input: string
}

type Confirm = {
  _type: 'Confirm'
  input: string
}

type FireEvent<Event> = {
  _type: 'FireEvent'
  input: Event
}

type GenerateUuid = {
  _type: 'GenerateUuid'
  input: void
}

type GetNotificationPermission = {
  _type: 'GetNotificationPermission'
  input: void
}

type RequestNotificationPermission = {
  _type: 'RequestNotificationPermission'
  input: void
}

type GetLocation = {
  _type: 'GetLocation'
  input: void
}

type GetState = {
  _type: 'GetState'
  input: void
}

type IsOnline = {
  _type: 'IsOnline'
  input: void
}

type GetViewportSize = {
  _type: 'GetViewportSize'
  input: void
}

type GetTime = {
  _type: 'GetTime'
  input: void
}

type GetRandom = {
  _type: 'GetRandom'
  input: void
}

type Prompt = {
  _type: 'Prompt'
  input: { message: string; default: string | undefined }
}

type Log = {
  _type: 'Log'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  input: any
}

type MakeHttpRequest = {
  _type: 'MakeHttpRequest'
  input: HttpRequest
}

type OpenDatabase = {
  _type: 'OpenDatabase'
  input: {
    db: DbName
    version: DbVersion
    setup: (oldVersion: DbVersion) => DbSetupEffect<void>
  }
}

type RunDbTransaction = {
  _type: 'RunDbTransaction'
  input: {
    db: DbName
    objectStores: readonly ObjectStore[]
    mode: 'readonly' | 'readwrite'
    effect: DbEffect<void>
  }
}

type Product<State, Event, A, B> = {
  _type: 'Product'
  input: [Effect<State, Event, A>, Effect<State, Event, B>]
}

type ScheduleTask<State, Event> = {
  _type: 'ScheduleTask'
  input: {
    task: Effect<State, Event, void>
    initialDelayInMillis: number
    repeatIntervalInMillis: number | undefined
    taskId: TaskId | undefined
  }
}

type SetTimeout = {
  _type: 'SetTimeout'
  input: number
}

type UpdateState<State> = {
  _type: 'UpdateState'
  input: (state: State) => State
}

/**
 * A state update whose DOM commit is handed to
 * `document.startViewTransition` instead of running synchronously.
 *
 * Its own operation rather than a flag on `UpdateState`: anything that
 * rebuilds an operation -- `mapState` is the only such place -- has to name
 * the case it is producing, and both interpreters' exhaustiveness checks
 * reject a build that leaves it unhandled. A boolean could be dropped in the
 * rebuild and nothing would say so. See `updateStateWithViewTransition`.
 */
type PerformViewTransition<State> = {
  _type: 'PerformViewTransition'
  input: (state: State) => State
}

type GetWindowScrollPosition = {
  _type: 'GetWindowScrollPosition'
  input: void
}

type SetScrollRestoration = {
  _type: 'SetScrollRestoration'
  input: ScrollRestoration
}

type GetStorageItem = {
  _type: 'GetStorageItem'
  input: { storage: StorageTarget; key: string }
}

type Go = {
  _type: 'Go'
  input: number
}

type PushState = {
  _type: 'PushState'
  input: InternalLocation
}

type ReplaceState = {
  _type: 'ReplaceState'
  input: InternalLocation
}

type SetStorageItem = {
  _type: 'SetStorageItem'
  input: { storage: StorageTarget; key: string; value: string }
}

type RemoveStorageItem = {
  _type: 'RemoveStorageItem'
  input: { storage: StorageTarget; key: string }
}

type ClearStorage = {
  _type: 'ClearStorage'
  input: { storage: StorageTarget }
}

type FocusElement = {
  _type: 'FocusElement'
  input: string
  /** Also select the text of a field. */
  select?: boolean
  /** Also put the caret of a field at this index. */
  caret?: number
}

type RememberFocus = {
  _type: 'RememberFocus'
  input: string
}

type RestoreFocus = {
  _type: 'RestoreFocus'
  input: string
}

type ScrollWindow = {
  _type: 'ScrollWindow'
  input: ScrollOptions
}

type ScrollElement = {
  _type: 'ScrollElement'
  input: { selector: string; options: ScrollOptions }
}

type ScrollIntoView = {
  _type: 'ScrollIntoView'
  input: { selector: string; block: 'start' | 'center' | 'end' | 'nearest' }
}

type Download = {
  _type: 'Download'
  input: DownloadInput
}

type PostBroadcastMessage = {
  _type: 'PostBroadcastMessage'
  input: { channel: string; message: unknown }
}

type SubscribeToBroadcastChannel<State, Event> = {
  _type: 'SubscribeToBroadcastChannel'
  input: {
    channel: string
    handler: (message: unknown) => Effect<State, Event, void>
    taskId: TaskId | undefined
  }
}

type MatchesMediaQuery = {
  _type: 'MatchesMediaQuery'
  input: string
}

type SubscribeToMediaQuery<State, Event> = {
  _type: 'SubscribeToMediaQuery'
  input: {
    query: string
    handler: (matches: boolean) => Effect<State, Event, void>
    taskId: TaskId | undefined
  }
}

type MeasureElement = {
  _type: 'MeasureElement'
  input: string
}

type MeasureElements = {
  _type: 'MeasureElements'
  input: string
}

type ObserveElementSize<State, Event> = {
  _type: 'ObserveElementSize'
  input: {
    selector: string
    handler: (size: ElementSize) => Effect<State, Event, void>
    taskId: TaskId | undefined
  }
}

type CustomEffect<In, Out, Custom> = {
  _type: 'CustomEffect'
  input: {
    args: In
    f: (args: In) => Out | Promise<Out>
    test: (args: In, data: Custom) => { out: Out; data: Custom }
  }
}

export type Operation<State, Event> =
  | AfterCommit<State, Event>
  | Alert
  | Async<State, Event>
  | CancelTask
  | ClearAppBadge
  | ClearStorage
  | Confirm
  | CustomEffect<unknown, unknown, unknown>
  | Download
  | FireEvent<Event>
  | FocusElement
  | GetLocation
  | GetNotificationPermission
  | RequestNotificationPermission
  | PostBroadcastMessage
  | ReadClipboard
  | WriteClipboard
  | GenerateUuid
  | GetState
  | GetStorageItem
  | GetTime
  | IsOnline
  | GetViewportSize
  | GetRandom
  | GetWindowScrollPosition
  | Log
  | MakeHttpRequest
  | MatchesMediaQuery
  | MeasureElement
  | MeasureElements
  | Go
  | ObserveElementSize<State, Event>
  | OpenDatabase
  | Product<State, Event, unknown, unknown>
  | Prompt
  | PushState
  | ReplaceState
  | RememberFocus
  | RemoveStorageItem
  | RestoreFocus
  | RunDbTransaction
  | ScheduleTask<State, Event>
  | ScrollElement
  | ScrollIntoView
  | ScrollWindow
  | SetScrollRestoration
  | SetAppBadge
  | SetDocumentTitle
  | SetStorageItem
  | SetTimeout
  | SubscribeToBroadcastChannel<State, Event>
  | SubscribeToMediaQuery<State, Event>
  | UpdateState<State>
  | PerformViewTransition<State>
