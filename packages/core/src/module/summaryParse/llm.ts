import fs from 'node:fs'
import path from 'node:path'

import { recordFailureTraceStep } from '@/module/utils/ErrorTrace'
import { shouldRetryLLMRequestError } from '@/module/utils/llmRetry'
import { executeSafeAxiosRequest } from '@/module/utils/OutboundRequest'
import type { summaryParseConfig } from '@/types/config/app'

import { renderSummaryInputForLLM } from './input'
import { logSummaryMessage, logSummaryProgress } from './progress'
import { getSummarySystemPrompt } from './prompt'
import {
  bufferToDataUrl,
  detectMimeTypeFromBase64,
  extractText,
  getTraceIdFromFetchHeaders,
  normalizeLocalFileUrlPath,
  postResponsesRequest
} from './responsesClient'
import type {
  NormalizedMultimodalImage,
  SummaryInput,
  SummaryTaskProgressContext
} from './types'

type ResponsesInputItem =
  | {
    type: 'input_text'
    text: string
  }
  | {
    type: 'input_image'
    image_url: string
  }

type ResponsesRequest = {
  model: string
  input: Array<{
    role: 'system' | 'user'
    content: ResponsesInputItem[]
  }>
  stream: true
  tools?: Array<{ type: 'web_search' }>
  tool_choice?: 'required'
  reasoning?: {
    effort: NonNullable<summaryParseConfig['llm']['reasoningEffort']>
  }
}

export class ResponsesEndpointConfigurationError extends Error {
  readonly code = 'RESPONSES_ENDPOINT_CONFIGURATION_INVALID'

  constructor (message: string) {
    super(message)
    this.name = 'ResponsesEndpointConfigurationError'
  }
}

export const buildResponsesEndpoint = (config: summaryParseConfig): string => {
  const baseUrl = String(config.llm.baseUrl ?? '').trim()
  if (!baseUrl) {
    throw new ResponsesEndpointConfigurationError('LLM Base URL 未配置，请填写支持 Responses API 的 API 基地址')
  }

  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new ResponsesEndpointConfigurationError('LLM Base URL 格式无效，应为 http:// 或 https:// 开头的 API 基地址')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ResponsesEndpointConfigurationError('LLM Base URL 仅支持 http:// 或 https:// 协议')
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ResponsesEndpointConfigurationError('LLM Base URL 不能包含账号、查询参数或片段，请只填写 API 基地址')
  }

  const basePath = url.pathname.replace(/\/+$/, '')
  if (/(?:^|\/)responses$/i.test(basePath) || /(?:^|\/)chat\/completions$/i.test(basePath)) {
    throw new ResponsesEndpointConfigurationError('LLM Base URL 应填写 API 基地址（例如 https://api.example.com/v1），不要填写 /responses 或 /chat/completions 端点')
  }

  url.pathname = `${basePath || ''}/responses`
  return url.toString()
}

export const canUseSummaryLLM = (config: summaryParseConfig): boolean => {
  return Boolean(
    config.switch &&
    config.llm.baseUrl?.trim() &&
    config.llm.apiKey?.trim() &&
    config.llm.model?.trim()
  )
}

const imageMimeByExtension: Record<string, string> = {
  '.apng': 'image/apng',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
}

const detectMimeTypeFromFilePath = (filePath: string): string => {
  const extension = path.extname(filePath).toLowerCase()
  return imageMimeByExtension[extension] ?? 'image/jpeg'
}

const detectMimeTypeFromHeaders = (headers?: Record<string, unknown>): string | undefined => {
  const contentType = headers?.['content-type'] ?? headers?.['Content-Type']
  const normalized = typeof contentType === 'string' ? contentType.trim().toLowerCase() : ''
  if (!normalized || !normalized.startsWith('image/')) return undefined
  return normalized.split(';')[0]
}

const readRemoteImageAsDataUrl = async (url: string): Promise<string> => {
  const { response } = await executeSafeAxiosRequest({
    url,
    method: 'GET',
    responseType: 'arraybuffer',
    timeout: 15000
  }, {
    profile: 'summary-inline-image'
  })
  const mimeType = detectMimeTypeFromHeaders(response.headers as Record<string, unknown>) ?? 'image/jpeg'
  return bufferToDataUrl(Buffer.from(response.data), mimeType)
}

const normalizeImageUrlForMultimodal = async (url: string): Promise<NormalizedMultimodalImage> => {
  if (!url) {
    return {
      deliveryMode: 'skip',
      reason: 'empty-url'
    }
  }

  if (url.startsWith('data:image/')) {
    return {
      url,
      deliveryMode: 'prebuilt-data-url'
    }
  }

  if (url.startsWith('base64://')) {
    const base64 = url.slice('base64://'.length)
    return {
      url: `data:${detectMimeTypeFromBase64(base64, true)};base64,${base64}`,
      deliveryMode: 'base64-data-url'
    }
  }

  if (url.startsWith('file://')) {
    try {
      const filePath = normalizeLocalFileUrlPath(url)
      const buffer = await fs.promises.readFile(filePath)
      return {
        url: bufferToDataUrl(buffer, detectMimeTypeFromFilePath(filePath)),
        deliveryMode: 'file-data-url'
      }
    } catch (error) {
      return {
        deliveryMode: 'skip',
        reason: error instanceof Error ? error.message : String(error)
      }
    }
  }

  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      return {
        url: await readRemoteImageAsDataUrl(url),
        deliveryMode: 'inline-data-url'
      }
    } catch (error) {
      return {
        deliveryMode: 'skip',
        reason: error instanceof Error ? error.message : String(error)
      }
    }
  }

  return {
    deliveryMode: 'skip',
    reason: 'unsupported-url-format'
  }
}

const buildTextOnlyUserContent = (inputs: SummaryInput[]): ResponsesInputItem[] => {
  return [{
    type: 'input_text',
    text: inputs
      .map((input, index) => `内容 ${index + 1}\n${renderSummaryInputForLLM(input)}`)
      .join('\n\n---\n\n')
  }]
}

const buildMultimodalUserContent = async (
  inputs: SummaryInput[],
  task?: SummaryTaskProgressContext
): Promise<ResponsesInputItem[]> => {
  const content: ResponsesInputItem[] = []
  let imageCount = 0

  for (const [inputIndex, input] of inputs.entries()) {
    content.push({
      type: 'input_text',
      text: inputIndex === 0
        ? renderSummaryInputForLLM({ ...input, blocks: [], asrTexts: [] })
        : `\n---\n内容 ${inputIndex + 1}\n${renderSummaryInputForLLM({ ...input, blocks: [], asrTexts: [] })}`
    })

    for (const block of input.blocks) {
      if (block.type === 'text') {
        content.push({ type: 'input_text', text: block.text })
        continue
      }

      if (block.type === 'html') {
        content.push({ type: 'input_text', text: block.text ?? '图片上下文' })
        continue
      }

      if (block.type !== 'image') continue

      imageCount += 1
      const normalized = await normalizeImageUrlForMultimodal(block.url)
      if (normalized.deliveryMode === 'skip') {
        logSummaryMessage(`图片 ${imageCount} 已跳过：${normalized.reason ?? 'unknown'}；${block.url}`, {
          taskId: task?.taskId,
          level: 'warn'
        })
      } else {
        logSummaryMessage(`图片 ${imageCount} 使用 ${normalized.deliveryMode}`, {
          taskId: task?.taskId,
          level: 'debug'
        })
      }

      content.push({ type: 'input_text', text: `图片：${block.alt ?? '图片'}` })
      if (normalized.url) {
        content.push({
          type: 'input_image',
          image_url: normalized.url
        })
      }
    }

    for (const item of input.asrTexts) {
      content.push({
        type: 'input_text',
        text: `视频转写（${item.title ?? '视频'}）：${item.text}`
      })
    }

    for (const frameSet of input.videoFrames) {
      content.push({
        type: 'input_text',
        text: `视频抽帧（${frameSet.title ?? '视频'}）：共 ${frameSet.images.length} 张画面`
      })

      for (const [frameIndex, frameImage] of frameSet.images.entries()) {
        imageCount += 1
        const normalized = await normalizeImageUrlForMultimodal(frameImage.url)
        if (normalized.deliveryMode === 'skip') {
          logSummaryMessage(`图片 ${imageCount} 已跳过：${normalized.reason ?? 'unknown'}；${frameImage.url}`, {
            taskId: task?.taskId,
            level: 'warn'
          })
        } else {
          logSummaryMessage(`图片 ${imageCount} 使用 ${normalized.deliveryMode}`, {
            taskId: task?.taskId,
            level: 'debug'
          })
        }

        content.push({
          type: 'input_text',
          text: `抽帧 ${frameIndex + 1}/${frameSet.images.length}：${frameImage.alt ?? '视频画面'}`
        })
        if (normalized.url) {
          content.push({
            type: 'input_image',
            image_url: normalized.url
          })
        }
      }
    }
  }

  return content
}

const hasImageBlocks = (inputs: SummaryInput[]): boolean => {
  return inputs.some(input =>
    input.blocks.some(block => block.type === 'image') ||
    input.videoFrames.some(frameSet => frameSet.images.length > 0)
  )
}

const countImageBlocks = (inputs: SummaryInput[]): number => {
  return inputs.reduce((count, input) => (
    count +
    input.blocks.filter(block => block.type === 'image').length +
    input.videoFrames.reduce((frameCount, frameSet) => frameCount + frameSet.images.length, 0)
  ), 0)
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

const getTraceIdFromHeaders = (headers?: Record<string, unknown>): string | undefined => {
  const traceId = headers?.['x-siliconcloud-trace-id'] ?? headers?.['X-SiliconCloud-Trace-Id']
  return typeof traceId === 'string' && traceId.trim() ? traceId.trim() : undefined
}

const logTraceId = (traceId?: string, task?: SummaryTaskProgressContext): void => {
  if (!traceId) return
  logSummaryMessage(`LLM trace-id: ${traceId}`, {
    taskId: task?.taskId
  })
}

const buildResponsesPayload = async (
  config: summaryParseConfig,
  inputs: SummaryInput[],
  task?: SummaryTaskProgressContext
): Promise<ResponsesRequest> => {
  const payload: ResponsesRequest = {
    model: config.llm.model,
    stream: true,
    input: [
      {
        role: 'system',
        content: [{
          type: 'input_text',
          text: getSummarySystemPrompt(inputs, {
            webSearchEnabled: config.llm.webSearchEnabled === true
          })
        }]
      },
      {
        role: 'user',
        content: hasImageBlocks(inputs)
          ? await buildMultimodalUserContent(inputs, task)
          : buildTextOnlyUserContent(inputs)
      }
    ]
  }

  if (config.llm.webSearchEnabled) {
    payload.tools = [{ type: 'web_search' }]
    payload.tool_choice = 'required'
  }

  if (config.llm.reasoningEnabled) {
    payload.reasoning = {
      effort: config.llm.reasoningEffort ?? 'high'
    }
  }

  return payload
}

const countImageBlocksFromPayload = (payload: ResponsesRequest): number => {
  const userContent = payload.input[1]?.content
  if (!Array.isArray(userContent)) return 0
  return userContent.filter(item => item.type === 'input_image').length
}

const postSummaryRequest = async (
  config: summaryParseConfig,
  payload: ResponsesRequest,
  task?: SummaryTaskProgressContext
): Promise<string> => {
  let endpoint: string
  try {
    endpoint = buildResponsesEndpoint(config)
  } catch (error) {
    recordFailureTraceStep('summary.llm.responses.endpoint.invalid', {
      message: error instanceof Error ? error.message : String(error)
    })
    throw error
  }
  const retryCount = Math.max(0, Number(config.llm.retryCount ?? 0))
  const retryDelayMs = Math.max(0, Number(config.llm.retryDelayMs ?? 0))
  const timeoutMs = Math.max(0, Number(config.llm.timeoutMs ?? 0))
  const requestBody = JSON.stringify(payload)
  const approxBytes = Buffer.byteLength(requestBody, 'utf8')
  let lastError: unknown

  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      logSummaryProgress({
        scope: 'llm',
        stage: '准备请求',
        taskId: task?.taskId ?? 'unknown',
        totalLinks: task?.totalLinks,
        attempt: attempt + 1,
        totalAttempts: retryCount + 1,
        details: `model=${payload.model} images=${countImageBlocksFromPayload(payload)} approxBytes=${approxBytes}`
      })
      recordFailureTraceStep('summary.llm.responses.request.start', {
        endpoint,
        attempt: attempt + 1,
        totalAttempts: retryCount + 1,
        model: payload.model
      })

      const streamed = await postResponsesRequest(endpoint, config.llm.apiKey, requestBody, timeoutMs, {
        guideEndpointErrors: true,
        onHeaders: headers => logTraceId(getTraceIdFromFetchHeaders(headers), task)
      })
      const text = streamed.text || (streamed.response ? extractText(streamed.response) : '')

      if (!text) {
        throw new Error('LLM 返回内容为空')
      }

      return text
    } catch (error) {
      lastError = error

      if (typeof error === 'object' && error !== null && 'response' in error) {
        const traceId = getTraceIdFromHeaders((error as { response?: { headers?: Record<string, unknown> } }).response?.headers)
        logTraceId(traceId, task)
      }

      recordFailureTraceStep('summary.llm.responses.request.error', {
        endpoint,
        attempt: attempt + 1,
        message: error instanceof Error ? error.message : String(error)
      })

      const endpointNotFound = (error as { code?: unknown })?.code === 'RESPONSES_ENDPOINT_NOT_FOUND'
      if (endpointNotFound || attempt >= retryCount || !shouldRetryLLMRequestError(error)) {
        throw error
      }

      logSummaryMessage(`LLM 请求失败，准备重试：attempt ${attempt + 1}/${retryCount + 1}，${error instanceof Error ? error.message : String(error)}，${retryDelayMs}ms 后重试`, {
        taskId: task?.taskId,
        level: 'warn'
      })
      logSummaryProgress({
        scope: 'llm',
        stage: '重试等待',
        level: 'warn',
        taskId: task?.taskId ?? 'unknown',
        totalLinks: task?.totalLinks,
        attempt: attempt + 1,
        totalAttempts: retryCount + 1,
        details: retryDelayMs > 0 ? `等待 ${retryDelayMs}ms` : '立即重试'
      })

      if (retryDelayMs > 0) {
        await sleep(retryDelayMs)
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('LLM 请求失败')
}

export const summarizeWithOpenAICompatible = async (
  config: summaryParseConfig,
  inputs: SummaryInput[],
  task?: SummaryTaskProgressContext
): Promise<string> => {
  const payload = await buildResponsesPayload(config, inputs, task)

  logSummaryProgress({
    scope: 'llm',
    stage: '开始总结',
    taskId: task?.taskId ?? 'unknown',
    totalLinks: task?.totalLinks,
    details: `model=${config.llm.model} inputs=${inputs.length} images=${countImageBlocks(inputs)} webSearch=${config.llm.webSearchEnabled ? 'on' : 'off'} reasoning=${config.llm.reasoningEnabled ? (config.llm.reasoningEffort ?? 'high') : 'off'}`
  })

  const content = await postSummaryRequest(config, payload, task)
  logSummaryProgress({
    scope: 'llm',
    stage: '总结完成',
    level: 'info',
    taskId: task?.taskId ?? 'unknown',
    totalLinks: task?.totalLinks
  })
  return content
}
