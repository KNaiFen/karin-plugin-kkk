import path from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'

import { karinPathTemp } from 'node-karin/root'

import { shouldRetryLLMRequestError } from '@/module/utils/llmRetry'
import { assertSafeFileUrlWithinRoot } from '@/module/utils/OutboundRequest'
import { Root } from '@/root'

export type ResponsesApiResponse = {
  output?: Array<Record<string, unknown>>
}

type ResponsesSseEvent = {
  type?: string
  delta?: string
  message?: string
  error?: {
    message?: string
  }
  response?: ResponsesApiResponse
}

type StreamedResponsesResult = {
  text: string
  response?: ResponsesApiResponse
}

export const detectMimeTypeFromBase64 = (base64: string, extendedFormats = false): string => {
  const normalized = base64.replace(/\s+/g, '')

  if (normalized.startsWith('/9j/')) return 'image/jpeg'
  if (normalized.startsWith('iVBORw0KGgo')) return 'image/png'
  if (normalized.startsWith('R0lGOD')) return 'image/gif'
  if (normalized.startsWith('UklGR')) return 'image/webp'
  if (extendedFormats && (normalized.startsWith('PHN2Zy') || normalized.startsWith('PD94bWwg'))) return 'image/svg+xml'
  if (extendedFormats && normalized.startsWith('Qk')) return 'image/bmp'

  return 'image/jpeg'
}

export const bufferToDataUrl = (buffer: Buffer, mimeType: string): string => {
  return `data:${mimeType};base64,${buffer.toString('base64')}`
}

const summaryCacheRoot = path.resolve(`${karinPathTemp}/${Root.pluginName}/`)

export const normalizeLocalFileUrlPath = (url: string): string => {
  const resolved = assertSafeFileUrlWithinRoot(url, summaryCacheRoot)
  if (/^\/[a-zA-Z]:\//.test(resolved)) {
    return path.normalize(resolved.slice(1))
  }
  return path.normalize(resolved)
}

const splitSseFrames = (buffer: string): { frames: string[]; remainder: string } => {
  const frames: string[] = []
  let cursor = 0

  while (cursor < buffer.length) {
    const nextLf = buffer.indexOf('\n\n', cursor)
    const nextCrLf = buffer.indexOf('\r\n\r\n', cursor)

    let boundaryIndex = -1
    let boundaryLength = 0

    if (nextLf >= 0 && (nextCrLf < 0 || nextLf < nextCrLf)) {
      boundaryIndex = nextLf
      boundaryLength = 2
    } else if (nextCrLf >= 0) {
      boundaryIndex = nextCrLf
      boundaryLength = 4
    }

    if (boundaryIndex < 0) break

    frames.push(buffer.slice(cursor, boundaryIndex))
    cursor = boundaryIndex + boundaryLength
  }

  return {
    frames,
    remainder: buffer.slice(cursor)
  }
}

const parseSseFrame = (rawEvent: string): { event?: string; payload: string | null } => {
  let eventName: string | undefined

  const dataLines = rawEvent
    .split(/\r?\n/)
    .map(line => line.trimEnd())
    .filter(line => {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim()
        return false
      }
      return line.startsWith('data:')
    })
    .map(line => line.slice('data:'.length).trimStart())

  if (dataLines.length === 0) {
    return {
      event: eventName,
      payload: null
    }
  }

  const payload = dataLines.join('\n').trim()
  return {
    event: eventName,
    payload: payload || null
  }
}

const getResponsesEventErrorMessage = (event: ResponsesSseEvent, eventName?: string): string | null => {
  const explicitError = typeof event.error?.message === 'string' ? event.error.message.trim() : ''
  if (explicitError) return explicitError

  const genericMessage = typeof event.message === 'string' ? event.message.trim() : ''
  if (genericMessage && (event.type === 'error' || eventName === 'error' || event.type === 'response.failed')) {
    return genericMessage
  }

  return null
}

const consumeReadableResponsesStream = async (stream: Readable): Promise<StreamedResponsesResult> => {
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let text = ''
  let completedResponse: ResponsesApiResponse | undefined

  const consumeFrame = (rawEvent: string): '[DONE]' | void => {
    const { event, payload } = parseSseFrame(rawEvent)
    if (!payload) return
    if (payload === '[DONE]') return '[DONE]'

    let parsed: ResponsesSseEvent
    try {
      parsed = JSON.parse(payload) as ResponsesSseEvent
    } catch (error) {
      throw new Error(`Responses 流式响应解析失败：${error instanceof Error ? error.message : String(error)}`)
    }

    const errorMessage = getResponsesEventErrorMessage(parsed, event)
    if (errorMessage) {
      throw new Error(`Responses 流式响应失败：${errorMessage}`)
    }

    const eventType = parsed.type ?? event
    if (eventType === 'response.output_text.delta' && typeof parsed.delta === 'string') {
      text += parsed.delta
      return
    }

    if (eventType === 'response.completed' && parsed.response && typeof parsed.response === 'object') {
      completedResponse = parsed.response
    }
  }

  for await (const chunk of stream) {
    buffer += chunk instanceof Uint8Array ? decoder.decode(chunk, { stream: true }) : decoder.decode() + String(chunk)

    const { frames, remainder } = splitSseFrames(buffer)
    buffer = remainder

    for (const rawEvent of frames) {
      const result = consumeFrame(rawEvent)
      if (result === '[DONE]') {
        return {
          text: text.trim(),
          response: completedResponse
        }
      }
    }
  }

  buffer += decoder.decode()
  if (buffer.trim()) {
    const { frames } = splitSseFrames(`${buffer}\n\n`)
    for (const rawEvent of frames) {
      const result = consumeFrame(rawEvent)
      if (result === '[DONE]') break
    }
  }

  return {
    text: text.trim(),
    response: completedResponse
  }
}

const consumeResponsesStream = async (stream: unknown): Promise<StreamedResponsesResult> => {
  if (stream instanceof Readable) {
    return consumeReadableResponsesStream(stream)
  }

  if (
    typeof stream === 'object' &&
    stream !== null &&
    'getReader' in stream &&
    typeof (stream as ReadableStream<Uint8Array>).getReader === 'function'
  ) {
    const reader = (stream as ReadableStream<Uint8Array>).getReader()
    const nodeStream = Readable.from((async function * () {
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value) yield Buffer.from(value)
        }
      } finally {
        reader.releaseLock()
      }
    })())

    return consumeReadableResponsesStream(nodeStream)
  }

  throw new Error('Responses 流式响应无效')
}

export const extractText = (response: ResponsesApiResponse): string => {
  const parts: string[] = []

  for (const output of response.output ?? []) {
    if (!output || typeof output !== 'object' || output.type !== 'message' || !Array.isArray(output.content)) continue

    for (const item of output.content) {
      if (!item || typeof item !== 'object') continue
      if ((item as { type?: unknown }).type !== 'output_text') continue

      const text = (item as { text?: unknown }).text
      if (typeof text === 'string' && text.trim()) {
        parts.push(text.trim())
      }
    }
  }

  return parts.join('\n').trim()
}

export const getTraceIdFromFetchHeaders = (headers?: Headers): string | undefined => {
  const traceId = headers?.get('x-siliconcloud-trace-id') ?? headers?.get('X-SiliconCloud-Trace-Id')
  return typeof traceId === 'string' && traceId.trim() ? traceId.trim() : undefined
}

const buildFetchStreamError = async (
  response: Response,
  guidedEndpoint?: string
): Promise<Error> => {
  const responseText = await response.text().catch(() => '')
  const detail = responseText.trim().slice(0, 500)
  const endpointNotFound = guidedEndpoint && response.status === 404
  const error = endpointNotFound
    ? new Error(`Responses 请求失败：HTTP 404。${guidedEndpoint} 未提供 Responses API；请确认 Base URL 是 API 基地址，并确认提供方支持 POST /responses。`)
    : new Error(detail
      ? `Responses 请求失败：HTTP ${response.status} ${response.statusText} - ${detail}`
      : `Responses 请求失败：HTTP ${response.status} ${response.statusText}`)

  if (!guidedEndpoint) return error

  Object.assign(error, {
    code: endpointNotFound ? 'RESPONSES_ENDPOINT_NOT_FOUND' : undefined,
    response: {
      status: response.status,
      headers: {
        'x-siliconcloud-trace-id': getTraceIdFromFetchHeaders(response.headers)
      }
    }
  })

  return error
}

export const postResponsesRequest = async (
  endpoint: string,
  apiKey: string,
  requestBody: string,
  timeoutMs: number,
  options?: {
    guideEndpointErrors: boolean
    onHeaders: (headers: Headers) => void
  }
): Promise<StreamedResponsesResult> => {
  const controller = new AbortController()
  const timer = timeoutMs > 0
    ? setTimeout(() => controller.abort(new Error(`Responses 请求超时（${timeoutMs}ms）`)), timeoutMs)
    : undefined

  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: requestBody,
      signal: controller.signal
    })
  } finally {
    // The timeout applies to response headers; a healthy stream may run longer.
    clearTimeout(timer)
  }

  if (!response.ok) throw await buildFetchStreamError(response, options?.guideEndpointErrors ? endpoint : undefined)
  if (!response.body) throw new Error('Responses 流式响应无正文')

  options?.onHeaders(response.headers)
  return consumeResponsesStream(response.body)
}

export const postResponsesWithRetry = async (
  llm: { baseUrl: string; apiKey: string; retryCount?: number; retryDelayMs?: number; timeoutMs?: number },
  requestBody: string,
  onRetry: (error: unknown) => void
): Promise<StreamedResponsesResult> => {
  const endpoint = (llm.baseUrl || '').replace(/\/+$/, '') + '/responses'
  const retryCount = Math.max(0, Number(llm.retryCount ?? 0))
  const retryDelayMs = Math.max(0, Number(llm.retryDelayMs ?? 0))
  const timeoutMs = Math.max(0, Number(llm.timeoutMs ?? 0))

  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      return await postResponsesRequest(endpoint, llm.apiKey, requestBody, timeoutMs)
    } catch (error) {
      if (attempt >= retryCount || !shouldRetryLLMRequestError(error)) throw error
      onRetry(error)
      if (retryDelayMs > 0) await sleep(retryDelayMs)
    }
  }

  throw new Error('Responses 请求失败')
}
