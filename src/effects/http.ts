/**
 * HTTP: the vocabulary and the two builders that use it.
 *
 * The types and the builders were in separate directories until recently,
 * because a URL module that exported `getJson` had to import the effect system,
 * while the effect system imported that module's types back. Splitting HTTP out
 * of the URL code removed the cycle, and nothing outside these two builders
 * ever wants an `HttpRequest`, so both halves live here now.
 *
 * `operations.ts` importing `HttpRequest` from here is a type-only cycle --
 * erased at compile time, so there is no runtime import back into this module.
 */
import { suspend, type Effect } from './effect'
import { failure, success, type Result } from '../utils/result'

export type Method =
  'GET' | 'POST' | 'DELETE' | 'PUT' | 'PATCH' | 'HEAD' | 'OPTIONS'

export type HttpRequest = {
  readonly uri: string
  readonly method: Method
  readonly headers: Headers
  readonly body?: string | Blob // TODO:
}

export type Headers = {
  [key: string]: string
}

export type HttpResponse = {
  readonly status: number
  readonly headers: Headers
  readonly body: ResponseBody
}

export type HttpError = {
  _type: 'HttpError'
}

export type RequestError = {
  _type: 'RequestError'
  cause: 'RequestAborted' | 'NetworkFailure' | 'UnexpectedError'
  message: string
}

export type DecodingError = {
  _type: 'DecodingError'
  message: string
}

export class Json {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private wrapped: any

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(wrapped: any) {
    this.wrapped = wrapped
  }

  decodeUnsafe<A>(): A {
    return this.wrapped
  }
}

export class ResponseBody {
  private data: ArrayBuffer

  constructor(data: ArrayBuffer) {
    this.data = data
  }

  asString(): string {
    return new TextDecoder().decode(this.data)
  }

  asBlob(): Blob {
    return new Blob([this.data])
  }

  asArrayBuffer(): ArrayBuffer {
    return this.data
  }

  /** Base64-encodes the response body into a `data:` URI. `mimeType` isn't known to `ResponseBody` itself (it's not `data`, it lives on the response's headers) so the caller must supply it. */
  asDataUri(mimeType: string): string {
    const bytes = new Uint8Array(this.data)
    let binary = ''
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i])
    }
    return `data:${mimeType};base64,${btoa(binary)}`
  }

  asJson(): Result<Json, DecodingError> {
    try {
      return success(new Json(JSON.parse(this.asString())))
    } catch (err) {
      if (err instanceof SyntaxError) {
        return failure({ _type: 'DecodingError', message: err.message })
      } else {
        return failure({
          _type: 'DecodingError',
          message: `Unexpected decoding error: ${err}`,
        })
      }
    }
  }
}

/** An effect describing an HTTP request. */
export function makeHttpRequest<State, Event>(
  request: HttpRequest,
): Effect<State, Event, Result<HttpResponse, RequestError | HttpError>> {
  return suspend({ _type: 'MakeHttpRequest', input: request })
}

/** A GET whose response body is parsed as JSON. */
export function getJson<State, Event>(
  uri: string,
): Effect<
  State,
  Event,
  Result<Json, HttpError | RequestError | DecodingError>
> {
  return makeHttpRequest<State, Event>({
    uri,
    method: 'GET',
    headers: {},
  }).map(result => result.andThen(rsp => rsp.body.asJson()))
}
