import type { ExternalPostCardData, ExternalPostContentBlock } from '@kkk/template-contracts'
import { type ElementTypes, logger, type Message } from 'node-karin'

import { Render, replyRenderedImages } from '@/module'
import { decodeHtmlEntities, escapeHtmlAttribute, extractHtmlImage, htmlImageTagPattern, normalizeExternalPostUrl, sanitizeExternalPostHtml, stripHtmlTags } from '@/module/utils/html'
import { formatDeliveryError, isAmbiguousDeliveryTimeoutError } from '@/module/utils/Render'

import { collectHtmlImageUrls, exactImageIdentity, type HtmlImageDedupeOptions } from './imageDedupe'

export { sanitizeExternalPostHtml } from '@/module/utils/html'
export type {
  ExternalPostCardData,
  ExternalPostContentBlock,
  ExternalPostPagination,
  ExternalPostPlatformKey
} from '@kkk/template-contracts'

export const normalizeExternalPostText = (value: unknown): string => {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

export const truncateExternalPostText = (value: unknown, maxLength = 900): string => {
  const normalized = normalizeExternalPostText(value)
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength)}...`
}

const pushHtmlBlock = (
  blocks: ExternalPostContentBlock[],
  html: string
): void => {
  const sanitized = sanitizeExternalPostHtml(html)
  if (decodeHtmlEntities(stripHtmlTags(sanitized, undefined, ' ')).trim()) {
    blocks.push({ type: 'html', html: sanitized, trusted: false })
  }
}

export const createExternalPostContentFromHtml = (
  html: unknown,
  fallbackImages: string[] = [],
  options: HtmlImageDedupeOptions = {}
): ExternalPostContentBlock[] => {
  const { html: source, images } = collectHtmlImageUrls(
    String(html ?? '').replace(/\\"/g, '"'),
    fallbackImages.map(normalizeExternalPostUrl),
    options
  )
  const identify = options.dedupeIdentity ?? exactImageIdentity
  const blocks: ExternalPostContentBlock[] = []
  let cursor = 0
  for (const { 0: tag, index } of source.matchAll(htmlImageTagPattern)) {
    pushHtmlBlock(blocks, source.slice(cursor, index))
    const key = identify(extractHtmlImage(tag).url)
    const url = images.get(key)
    if (url) blocks.push({ type: 'image', url })
    images.delete(key)
    cursor = index + tag.length
  }

  pushHtmlBlock(blocks, source.slice(cursor))

  for (const url of images.values()) blocks.push({ type: 'image', url })

  return blocks
}

type ExternalPostPartLike =
  | { type: 'text', text?: unknown }
  | { type: 'image', url?: unknown }
  | { type: 'sticker', url?: unknown, desc?: unknown }
  | { type: 'link', url?: unknown, title?: unknown }
  | { type: 'video', cover?: unknown }

export const createExternalPostContentFromParts = (
  parts: ExternalPostPartLike[]
): ExternalPostContentBlock[] => {
  const blocks: ExternalPostContentBlock[] = []

  for (const part of parts) {
    if (part.type === 'text') {
      const text = String(part.text ?? '').trim()
      if (text) blocks.push({ type: 'text', text })
      continue
    }

    if (part.type === 'image') {
      const url = normalizeExternalPostUrl(part.url)
      if (url) blocks.push({ type: 'image', url })
      continue
    }

    if (part.type === 'sticker') {
      const url = normalizeExternalPostUrl(part.url)
      if (url) blocks.push({ type: 'image', url, alt: normalizeExternalPostText(part.desc || '表情') })
      continue
    }

    if (part.type === 'link') {
      const url = normalizeExternalPostUrl(part.url)
      const title = normalizeExternalPostText(part.title || url)
      if (url && title) {
        blocks.push({ type: 'html', html: `<p><a href="${escapeHtmlAttribute(url)}">${title}</a></p>` })
      }
      continue
    }

    if (part.type === 'video') {
      const cover = normalizeExternalPostUrl(part.cover)
      if (cover) blocks.push({ type: 'image', url: cover, alt: '视频封面' })
    }
  }

  return blocks
}

export const createExternalPostStats = (
  entries: Array<[string, unknown]>
): ExternalPostCardData['stats'] => {
  return entries
    .map(([label, value]) => [label, normalizeExternalPostText(value)] as const)
    .filter(([, value]) => value && value !== '0')
    .map(([label, value]) => ({ label, value }))
}

export const createExternalPostMeta = (
  entries: Array<[string, unknown]>
): ExternalPostCardData['meta'] => {
  return entries
    .map(([label, value]) => [label, normalizeExternalPostText(value)] as const)
    .filter(([, value]) => Boolean(value))
    .map(([label, value]) => ({ label, value }))
}

export const renderExternalPostCard = async (
  event: Message,
  data: ExternalPostCardData,
  options?: {
    extraImages?: ElementTypes[]
  }
): Promise<boolean> => {
  let renderedPages: Awaited<ReturnType<typeof Render>>
  try {
    const startedAt = Date.now()
    logger.debug(`[ExternalPostCard] ${data.platform.label} 开始渲染完整长卡`)
    renderedPages = await Render(event, 'other/external-post', data, { multiPage: true })
    logger.debug(`[ExternalPostCard] ${data.platform.label} 完整长卡渲染完成，共 ${renderedPages.length} 页，耗时 ${Date.now() - startedAt}ms`)
  } catch (error) {
    logger.warn(`[ExternalPostCard] ${data.platform.label} 渲染卡生成失败，回退文本/原图发送: ${formatDeliveryError(error)}`)
    return false
  }

  try {
    const img = [
      ...renderedPages,
      ...((options?.extraImages ?? []).filter(Boolean))
    ]
    await replyRenderedImages(event, img, {
      source: '图片合集',
      summary: `查看${img.length}张图片消息`,
      prompt: `${data.platform.label}解析结果`,
      news: [{ text: `点击查看${data.platform.label}解析结果` }]
    })
    return true
  } catch (error) {
    if (isAmbiguousDeliveryTimeoutError(error)) {
      logger.warn(`[ExternalPostCard] ${data.platform.label} 渲染卡投递回执不确定，停止重发: ${formatDeliveryError(error)}`)
      return true
    }
    logger.warn(`[ExternalPostCard] ${data.platform.label} 渲染卡投递失败，回退文本/原图发送: ${formatDeliveryError(error)}`)
    return false
  }
}
