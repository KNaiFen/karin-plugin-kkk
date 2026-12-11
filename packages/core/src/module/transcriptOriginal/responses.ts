import { logger } from 'node-karin'

import type { transcriptOriginalConfig } from '@/types/config/app'

import { extractText, postResponsesWithRetry } from '../summaryParse/responsesClient'
import type { SummaryInput } from '../summaryParse/types'
import { getTranscriptOriginalSystemPrompt } from './prompt'
import type { TranscriptOriginalResponsesResult } from './types'

type ResponsesInputItem =
  | {
    type: 'input_text'
    text: string
  }

type ResponsesRequest = {
  model: string
  input: Array<{
    role: 'system' | 'user'
    content: ResponsesInputItem[]
  }>
  stream: true
  reasoning?: {
    effort: transcriptOriginalConfig['llm']['reasoningEffort']
  }
}

const renderTranscriptOriginalInputForLLM = (input: SummaryInput): string => {
  const lines: string[] = [
    `平台：${input.platformLabel}`,
    `标题：${input.title}`
  ]

  if (input.shareContext) {
    lines.push(`用户附带文案：${input.shareContext}`)
  }

  lines.push('原始字幕：')
  for (const [index, item] of input.asrTexts.entries()) {
    lines.push(`### 视频 ${index + 1}${item.title?.trim() ? `：${item.title.trim()}` : ''}`)
    lines.push(item.text)
  }

  return lines.join('\n')
}

const buildResponsesUserContent = (inputs: SummaryInput[]): ResponsesInputItem[] => {
  const content: ResponsesInputItem[] = []
  for (const [index, input] of inputs.entries()) {
    content.push({
      type: 'input_text',
      text: `内容 ${index + 1}\n${renderTranscriptOriginalInputForLLM(input)}`
    })
  }
  return content
}

const buildResponsesPayload = (
  config: transcriptOriginalConfig,
  inputs: SummaryInput[]
): ResponsesRequest => {
  const payload: ResponsesRequest = {
    model: config.llm.model,
    stream: true,
    input: [
      {
        role: 'system',
        content: [{
          type: 'input_text',
          text: getTranscriptOriginalSystemPrompt(inputs, {
            markdownOutput: config.markdownRender?.enabled === true
          })
        }]
      },
      {
        role: 'user',
        content: buildResponsesUserContent(inputs)
      }
    ]
  }

  if (config.llm.reasoningEnabled) {
    payload.reasoning = {
      effort: config.llm.reasoningEffort
    }
  }

  return payload
}

export const summarizeTranscriptOriginalWithResponses = async (
  config: transcriptOriginalConfig,
  inputs: SummaryInput[]
): Promise<TranscriptOriginalResponsesResult> => {
  const payload = buildResponsesPayload(config, inputs)
  const requestBody = JSON.stringify(payload)
  const streamed = await postResponsesWithRetry(config.llm, requestBody, error => {
    logger.warn(`转写原文 Responses 请求失败，准备重试：${error instanceof Error ? error.message : String(error)}`)
  })

  const text = streamed.text || (streamed.response ? extractText(streamed.response) : '')

  if (!text) {
    throw new Error('转写原文失败：Responses 返回内容为空')
  }

  return {
    text
  }
}
