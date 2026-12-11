import fs from 'node:fs'
import path from 'node:path'

import { logger } from 'node-karin'

import type { detailedSummaryParseConfig } from '@/types/config/app'

import { renderSummaryInputForLLM } from '../summaryParse/input'
import {
  bufferToDataUrl,
  detectMimeTypeFromBase64,
  extractText,
  normalizeLocalFileUrlPath,
  postResponsesWithRetry,
  type ResponsesApiResponse
} from '../summaryParse/responsesClient'
import type { SummaryInput } from '../summaryParse/types'
import { getDetailedSummarySystemPrompt } from './prompt'
import type { DetailedSummaryResponsesResult, DetailedSummarySource } from './types'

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
  include: string[]
  tools?: Array<{ type: 'web_search' }>
  tool_choice?: 'required'
  reasoning?: {
    effort: detailedSummaryParseConfig['llm']['reasoningEffort']
  }
}

const imageMimeByExtension: Record<string, string> = {
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
}

const normalizeImageUrl = async (url: string): Promise<string | null> => {
  if (!url) return null
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:image/')) {
    return url
  }
  if (url.startsWith('base64://')) {
    const base64 = url.slice('base64://'.length)
    return `data:${detectMimeTypeFromBase64(base64)};base64,${base64}`
  }
  if (url.startsWith('file://')) {
    const filePath = normalizeLocalFileUrlPath(url)
    const buffer = await fs.promises.readFile(filePath)
    const mimeType = imageMimeByExtension[path.extname(filePath).toLowerCase()] ?? 'image/jpeg'
    return bufferToDataUrl(buffer, mimeType)
  }
  return null
}

const buildResponsesUserContent = async (inputs: SummaryInput[]): Promise<ResponsesInputItem[]> => {
  const content: ResponsesInputItem[] = []

  for (const [index, input] of inputs.entries()) {
    content.push({
      type: 'input_text',
      text: `内容 ${index + 1}\n${renderSummaryInputForLLM(input)}`
    })

    for (const block of input.blocks) {
      if (block.type !== 'image') continue
      const imageUrl = await normalizeImageUrl(block.url)
      if (!imageUrl) continue
      content.push({
        type: 'input_text',
        text: `配图：${block.alt ?? '图片'}`
      })
      content.push({
        type: 'input_image',
        image_url: imageUrl
      })
    }

    for (const frameSet of input.videoFrames) {
      content.push({
        type: 'input_text',
        text: `视频抽帧（${frameSet.title ?? '视频'}）：共 ${frameSet.images.length} 张`
      })

      for (const frameImage of frameSet.images) {
        const imageUrl = await normalizeImageUrl(frameImage.url)
        if (!imageUrl) continue
        content.push({
          type: 'input_text',
          text: `抽帧：${frameImage.alt ?? '视频画面'}`
        })
        content.push({
          type: 'input_image',
          image_url: imageUrl
        })
      }
    }
  }

  return content
}

const buildResponsesPayload = async (
  config: detailedSummaryParseConfig,
  inputs: SummaryInput[]
): Promise<ResponsesRequest> => {
  const payload: ResponsesRequest = {
    model: config.llm.model,
    stream: true,
    input: [
      {
        role: 'system',
        content: [{
          type: 'input_text',
          text: getDetailedSummarySystemPrompt(inputs, {
            markdownOutput: config.markdownRender?.enabled === true
          })
        }]
      },
      {
        role: 'user',
        content: await buildResponsesUserContent(inputs)
      }
    ],
    include: ['web_search_call.action.sources']
  }

  if (config.llm.webSearchEnabled) {
    payload.tools = [{ type: 'web_search' }]
    payload.tool_choice = 'required'
  }

  if (config.llm.reasoningEnabled) {
    payload.reasoning = {
      effort: config.llm.reasoningEffort
    }
  }

  return payload
}

const buildSource = (value: unknown): DetailedSummarySource | null => {
  if (!value || typeof value !== 'object') return null

  const source = value as { title?: unknown; url?: unknown }
  const url = typeof source.url === 'string' ? source.url.trim() : ''
  if (!url) return null

  try {
    const parsed = new URL(url)
    return {
      title: typeof source.title === 'string' && source.title.trim() ? source.title.trim() : undefined,
      url,
      domain: parsed.hostname
    }
  } catch {
    return {
      title: typeof source.title === 'string' && source.title.trim() ? source.title.trim() : undefined,
      url,
      domain: ''
    }
  }
}

const extractSourcesFromAnnotations = (output: Record<string, unknown>): DetailedSummarySource[] => {
  if (output.type !== 'message' || !Array.isArray(output.content)) return []

  const result: DetailedSummarySource[] = []
  for (const item of output.content) {
    if (!item || typeof item !== 'object') continue
    const annotations = Array.isArray((item as { annotations?: unknown[] }).annotations)
      ? (item as { annotations: unknown[] }).annotations
      : []

    for (const annotation of annotations) {
      const source = buildSource(annotation)
      if (source) result.push(source)
    }
  }

  return result
}

const extractSourcesFromWebSearchCalls = (output: Record<string, unknown>): DetailedSummarySource[] => {
  if (output.type !== 'web_search_call') return []

  const sources = Array.isArray((output as { action?: { sources?: unknown[] } }).action?.sources)
    ? (output as { action: { sources: unknown[] } }).action.sources
    : []

  return sources
    .map(source => buildSource(source))
    .filter((source): source is DetailedSummarySource => Boolean(source))
}

const dedupeSources = (sources: DetailedSummarySource[]): DetailedSummarySource[] => {
  const seen = new Set<string>()
  const result: DetailedSummarySource[] = []

  for (const source of sources) {
    if (seen.has(source.url)) continue
    seen.add(source.url)
    result.push(source)
  }

  return result
}

const extractSources = (response: ResponsesApiResponse): DetailedSummarySource[] => {
  return dedupeSources(
    (response.output ?? []).flatMap(output => {
      if (!output || typeof output !== 'object') return []
      return [
        ...extractSourcesFromAnnotations(output),
        ...extractSourcesFromWebSearchCalls(output)
      ]
    })
  )
}

export const summarizeWithOpenAIResponses = async (
  config: detailedSummaryParseConfig,
  inputs: SummaryInput[]
): Promise<DetailedSummaryResponsesResult> => {
  const payload = await buildResponsesPayload(config, inputs)
  const requestBody = JSON.stringify(payload)
  const streamed = await postResponsesWithRetry(config.llm, requestBody, error => {
    logger.warn(`详细解析总结 Responses 请求失败，准备重试：${error instanceof Error ? error.message : String(error)}`)
  })
  const response = streamed.response
  const text = streamed.text || (response ? extractText(response) : '')

  if (!text) {
    throw new Error('详细解析总结失败：Responses 返回内容为空')
  }

  return {
    text,
    sources: response ? extractSources(response) : []
  }
}
