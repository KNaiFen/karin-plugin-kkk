import { common, type ElementTypes, type Message, segment } from 'node-karin'

import { Config } from '@/module/utils/Config'
import { sendForwardAndRecordLongTaskCompletionAnchor } from '@/module/utils/LongTaskCompletionNotify'

import { logSummaryMessage } from './progress'
import type { SummaryInput } from './types'

export type ReplySourceEvent = Pick<Message, 'msg' | 'replyId' | 'bot' | 'contact'>

const tryParseStructuredString = (value: string): unknown => {
  const source = value.trim()
  if (!source) return value

  try {
    return JSON.parse(source)
  } catch {
    return value
  }
}

const collectReplySourceStrings = (value: unknown, depth = 0): string[] => {
  if (depth > 5 || value === null || value === undefined) return []

  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed ? [trimmed] : []
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return [String(value)]
  }

  if (Array.isArray(value)) {
    return value.flatMap(item => collectReplySourceStrings(item, depth + 1))
  }

  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .flatMap(item => collectReplySourceStrings(item, depth + 1))
  }

  return []
}

const extractReplyElementSourceStrings = (element: unknown): string[] => {
  if (!element || typeof element !== 'object') return []

  const payload = element as Record<string, unknown>
  const type = String(payload.type ?? '').trim()

  if (type === 'text') {
    const text = String(payload.text ?? '').trim()
    if (!text) return []

    const parsed = tryParseStructuredString(text)
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).type === 'markdown'
    ) {
      return collectReplySourceStrings((parsed as { data?: { content?: unknown } }).data?.content)
    }

    return collectReplySourceStrings(parsed)
  }

  if (type === 'json') {
    return collectReplySourceStrings(tryParseStructuredString(String(payload.data ?? '').trim()))
  }

  if (type === 'markdown') {
    return collectReplySourceStrings(payload.data)
  }

  return collectReplySourceStrings(payload)
}

const dedupeReplySourceStrings = (values: string[]): string[] => {
  const seen = new Set<string>()
  const result: string[] = []

  for (const value of values) {
    const normalized = value.trim()
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    result.push(normalized)
  }

  return result
}

export const readReplySourceMessage = async (event: ReplySourceEvent, businessName?: string): Promise<string> => {
  if (!event.replyId || !event.bot?.getMsg) return ''

  try {
    const reply = await event.bot.getMsg(event.contact, event.replyId)
    const elements = Array.isArray((reply as { elements?: unknown[] }).elements)
      ? (reply as { elements: unknown[] }).elements
      : []

    const sourceStrings = dedupeReplySourceStrings(
      elements.flatMap(element => extractReplyElementSourceStrings(element))
    )

    if (sourceStrings.length > 0) {
      return sourceStrings.join('\n')
    }

    return dedupeReplySourceStrings(collectReplySourceStrings(reply)).join('\n')
  } catch (error) {
    logSummaryMessage(`获取被回复消息失败，已忽略：${error instanceof Error ? error.message : String(error)}`, {
      level: 'warn',
      businessName
    })
    return ''
  }
}

export const buildSummaryReplyPlatformLabel = (inputs: SummaryInput[]): string => {
  const labels = Array.from(new Set(
    inputs
      .map(input => input.platformLabel.trim())
      .filter(Boolean)
  ))

  if (labels.length === 0) return '未知平台'
  if (labels.length === 1) return labels[0]
  return '多平台'
}

export const buildSummaryReplyTitle = (inputs: SummaryInput[]): string => {
  const titles = Array.from(new Set(
    inputs
      .map(input => input.title.trim())
      .filter(Boolean)
  ))

  if (titles.length === 0) return '无标题'
  if (titles.length === 1) return titles[0]

  const preview = titles.slice(0, 3).join('｜')
  return titles.length > 3
    ? `共${titles.length}条内容：${preview} 等`
    : `共${titles.length}条内容：${preview}`
}

const FORWARD_TEXT_MAX_LENGTH = 1200

const splitForwardText = (text: string): string[] => {
  const normalizedText = String(text ?? '').trim()
  if (!normalizedText) return []

  const paragraphs = normalizedText
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean)

  const chunks: string[] = []
  let currentChunk = ''

  for (const paragraph of paragraphs) {
    const nextChunk = currentChunk ? `${currentChunk}\n\n${paragraph}` : paragraph
    if (nextChunk.length <= FORWARD_TEXT_MAX_LENGTH) {
      currentChunk = nextChunk
      continue
    }

    if (currentChunk) {
      chunks.push(currentChunk)
      currentChunk = ''
    }

    if (paragraph.length <= FORWARD_TEXT_MAX_LENGTH) {
      currentChunk = paragraph
      continue
    }

    for (let index = 0; index < paragraph.length; index += FORWARD_TEXT_MAX_LENGTH) {
      chunks.push(paragraph.slice(index, index + FORWARD_TEXT_MAX_LENGTH))
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk)
  }

  return chunks
}

export const buildTextCollectionElements = (summaryText: string): ElementTypes[] => {
  const chunks = splitForwardText(summaryText)
  if (chunks.length === 0) {
    return [segment.text(summaryText)]
  }

  return chunks.map(chunk => segment.text(chunk))
}

const getForwardIdentity = (event: Message): { id: string | number, name: string } => {
  if (Config.app.fakeForward && event.sender?.userId && event.sender?.nick) {
    return {
      id: event.sender.userId,
      name: event.sender.nick
    }
  }

  return {
    id: event.bot.account.selfId,
    name: event.bot.account.name
  }
}

export const sendAiWorkflowCollection = async (
  event: Message,
  elements: ElementTypes[],
  options: Parameters<typeof sendForwardAndRecordLongTaskCompletionAnchor>[2]
): Promise<void> => {
  const identity = getForwardIdentity(event)
  const forwardMsg = common.makeForward(elements, String(identity.id), identity.name)
  await sendForwardAndRecordLongTaskCompletionAnchor(event, forwardMsg, options)
}
