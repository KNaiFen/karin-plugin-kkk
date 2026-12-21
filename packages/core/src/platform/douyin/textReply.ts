import type { Elements, ImageElement } from 'node-karin'
import { logger, segment } from 'node-karin'

import { formatDeliveryError, isAmbiguousDeliveryTimeoutError } from '@/module/utils/DeliveryError'
import type { DouyinTextForwardConfig } from '@/types/config/douyin'

import { exactImageIdentity } from '../imageDedupe'
import type { DouyinArticleImage, DouyinNormalizedArticleContent } from './articleContent'
import type { DouyinGraphicBaseImage } from './graphicReply'
import { pickChromiumImageUrl } from './image'
import { countDouyinTitleGraphemes } from './longTextCard'

export type DouyinArticleMarkdownBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; markdownUrl: string; alt: string }

export type DouyinMixedBodyBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; element: ImageElement }

export type DouyinForwardMeta = {
  source: string
  summary: string
  prompt: string
  news: Array<{ text: string }>
}

const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)\]\(\s*<?([^>\s)]+)>?(?:\s+[^)]*)?\)/g
const DEFAULT_FORWARD_TEXT_CHUNK_CHARS = 600

const pickNonEmpty = (...values: unknown[]): string[] => {
  const result: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}

/**
 * 清理抖音文章正文 Markdown 标记，使其在 QQ 纯文本消息中清晰易读。
 */
export const cleanDouyinArticleTextChunk = (raw: string): string => {
  if (!raw) return ''

  let text = raw.replace(/\r\n?/g, '\n')

  // [文字](https://...) -> 文字（https://...）
  text = text.replace(/\[([^\]]+)\]\(\s*<?(https?:\/\/[^>\s)]+)>?(?:\s+"[^"]*")?\s*\)/g, (_m, label: string, url: string) => {
    const cleanLabel = label.trim()
    const cleanUrl = url.trim()
    if (!cleanLabel || cleanLabel === cleanUrl) return cleanUrl
    return `${cleanLabel}（${cleanUrl}）`
  })

  // 行级 Markdown：标题、引用、无序列表、分隔线
  text = text
    .split('\n')
    .map(line => {
      // 去除纯空白行（含 NBSP / 全角空格）
      if (/^[\s\u00a0\u3000]*$/.test(line)) return ''
      let cleaned = line.replace(/^\s*#{1,6}\s+/, '')
      cleaned = cleaned.replace(/^\s*>\s?/, '▎ ')
      cleaned = cleaned.replace(/^\s*[-*_]{3,}\s*$/, '')
      return cleaned.trimEnd()
    })
    .join('\n')

  // 行内强调与行内代码标记（避免破坏 URL 内部字符）
  text = text
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/(^|[\s\u4e00-\u9fff（(「『【])__([^_\n]+?)__(?=$|[\s\u4e00-\u9fff，。！？；：、）)」』】])/g, '$1$2')
    .replace(/~~([^~\n]+?)~~/g, '$1')
    .replace(/`([^`\n]+?)`/g, '$1')

  // 合并过多空行
  text = text.replace(/\n{3,}/g, '\n\n').trim()
  return text
}

/**
 * 将抖音文章的 Markdown 正文拆分为按原文顺序排列的文本块与图片块。
 */
export const parseDouyinArticleMarkdownBlocks = (markdown: string): DouyinArticleMarkdownBlock[] => {
  const source = String(markdown ?? '')
  if (!source.trim()) return []

  const blocks: DouyinArticleMarkdownBlock[] = []
  let cursor = 0

  for (const match of source.matchAll(MARKDOWN_IMAGE_PATTERN)) {
    const index = match.index ?? 0
    const before = cleanDouyinArticleTextChunk(source.slice(cursor, index))
    if (before) blocks.push({ type: 'text', text: before })

    const alt = String(match[1] ?? '').trim()
    const markdownUrl = String(match[2] ?? '').trim()
    if (markdownUrl) {
      blocks.push({ type: 'image', markdownUrl, alt })
    }
    cursor = index + match[0].length
  }

  const tail = cleanDouyinArticleTextChunk(source.slice(cursor))
  if (tail) blocks.push({ type: 'text', text: tail })

  return blocks
}

const findMatchingArticleImage = (
  markdownUrl: string,
  images: readonly DouyinArticleImage[]
): DouyinArticleImage | undefined => {
  const exact = images.find(image =>
    image.markdown_url === markdownUrl ||
    image.high_image_url === markdownUrl ||
    image.origin_image_url === markdownUrl
  )
  if (exact) return exact

  const targetId = exactImageIdentity(markdownUrl)
  if (!targetId) return undefined
  return images.find(image =>
    exactImageIdentity(image.markdown_url) === targetId ||
    exactImageIdentity(image.high_image_url) === targetId ||
    exactImageIdentity(image.origin_image_url) === targetId
  )
}

/**
 * 根据文章 Markdown 中出现的图片链接，查找对应的高清/原图候选 URL 列表。
 */
export const resolveArticleInlineImageCandidates = (
  markdownUrl: string,
  images: readonly DouyinArticleImage[]
): string[] => {
  const matched = findMatchingArticleImage(markdownUrl, images)
  if (!matched) return pickNonEmpty(markdownUrl)

  return pickNonEmpty(
    matched.high_image_url,
    matched.origin_image_url,
    matched.ai_high_image_url,
    matched.markdown_url,
    markdownUrl
  )
}

const selectImageWithBackups = (candidates: string[]): Pick<DouyinGraphicBaseImage, 'url' | 'backupUrls'> | null => {
  const filtered = pickNonEmpty(...candidates)
  if (!filtered.length) return null
  const url = pickChromiumImageUrl(...filtered) ?? filtered[0]
  const backupUrls = filtered.filter(candidate => candidate !== url)
  return { url, ...(backupUrls.length ? { backupUrls } : {}) }
}

/**
 * 收集抖音文章的全部高清原图（头图 + 正文插图 + 其余 fe_data 图片），按阅读顺序去重。
 */
export const collectDouyinArticleOriginalImages = (
  article: DouyinNormalizedArticleContent
): DouyinGraphicBaseImage[] => {
  const seen = new Set<string>()
  const result: DouyinGraphicBaseImage[] = []

  const pushCandidates = (candidates: string[]) => {
    const selected = selectImageWithBackups(candidates)
    if (!selected) return

    const keys = [selected.url, ...(selected.backupUrls ?? [])]
      .map(url => exactImageIdentity(url))
      .filter(Boolean)
    if (keys.length === 0 || keys.some(key => seen.has(key))) return
    keys.forEach(key => seen.add(key))
    result.push({ index: result.length, ...selected })
  }

  if (article.coverUrl) {
    const matchedCover = findMatchingArticleImage(article.coverUrl, article.images)
    pushCandidates(matchedCover
      ? [matchedCover.high_image_url, matchedCover.origin_image_url, article.coverUrl]
      : [article.coverUrl])
  }

  for (const block of parseDouyinArticleMarkdownBlocks(article.markdownOrText)) {
    if (block.type !== 'image') continue
    pushCandidates(resolveArticleInlineImageCandidates(block.markdownUrl, article.images))
  }

  for (const image of article.images) {
    pushCandidates([image.high_image_url, image.origin_image_url, image.ai_high_image_url, image.markdown_url])
  }

  return result
}

/**
 * 按段落边界拆分超长文本，避免合并转发中单个节点过长难以阅读或触发协议限制。
 */
export const splitTextIntoParagraphChunks = (
  text: string,
  maxChunkChars = DEFAULT_FORWARD_TEXT_CHUNK_CHARS
): string[] => {
  const normalized = text.trim()
  if (!normalized) return []
  if (countDouyinTitleGraphemes(normalized) <= maxChunkChars) return [normalized]

  const paragraphs = normalized.split(/\n{2,}/)
  const chunks: string[] = []
  let buffer = ''

  const flush = () => {
    if (buffer.trim()) chunks.push(buffer.trim())
    buffer = ''
  }

  const pushOversizedParagraph = (paragraph: string) => {
    const lines = paragraph.split('\n')
    for (const line of lines) {
      const candidate = buffer ? `${buffer}\n${line}` : line
      if (countDouyinTitleGraphemes(candidate) <= maxChunkChars) {
        buffer = candidate
        continue
      }
      flush()
      if (countDouyinTitleGraphemes(line) <= maxChunkChars) {
        buffer = line
        continue
      }
      // 极端单行超长文本按字素切片
      const graphemes = Array.from(new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }).segment(line), s => s.segment)
      for (let i = 0; i < graphemes.length; i += maxChunkChars) {
        chunks.push(graphemes.slice(i, i + maxChunkChars).join(''))
      }
    }
  }

  for (const paragraph of paragraphs) {
    const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph
    if (countDouyinTitleGraphemes(candidate) <= maxChunkChars) {
      buffer = candidate
      continue
    }
    flush()
    if (countDouyinTitleGraphemes(paragraph) <= maxChunkChars) {
      buffer = paragraph
    } else {
      pushOversizedParagraph(paragraph)
    }
  }

  flush()
  return chunks
}

export const shouldBundleDouyinTextForward = (
  stats: { imageCount: number; charCount: number },
  thresholds: DouyinTextForwardConfig
): boolean => {
  const maxImages = Number(thresholds.maxImages)
  const maxChars = Number(thresholds.maxChars)
  const exceedsImages = Number.isFinite(maxImages) && maxImages > 0 && stats.imageCount > maxImages
  const exceedsChars = Number.isFinite(maxChars) && maxChars > 0 && stats.charCount > maxChars
  return exceedsImages || exceedsChars
}

const buildDirectMixedElements = (
  headerImage: ImageElement | undefined,
  headerText: string,
  bodyBlocks: readonly DouyinMixedBodyBlock[]
): Elements[] => {
  const elements: Elements[] = []
  let textBuffer = ''

  const flushText = () => {
    const trimmed = textBuffer.trim()
    if (!trimmed) {
      textBuffer = ''
      return
    }
    const prefix = elements.length > 0 && elements[elements.length - 1]?.type === 'image' ? '\n' : ''
    elements.push(segment.text(`${prefix}${trimmed}`))
    textBuffer = ''
  }

  if (headerImage) {
    elements.push(headerImage)
  }

  if (headerText.trim()) {
    textBuffer = headerText.trim()
  }

  for (const block of bodyBlocks) {
    if (block.type === 'text') {
      const cleaned = block.text.trim()
      if (!cleaned) continue
      textBuffer = textBuffer ? `${textBuffer}\n\n${cleaned}` : cleaned
      continue
    }

    flushText()
    elements.push(block.element)
  }

  flushText()
  return elements
}

const buildForwardMixedNodes = (
  headerImage: ImageElement | undefined,
  headerText: string,
  bodyBlocks: readonly DouyinMixedBodyBlock[]
): Array<Elements[]> => {
  const nodes: Array<Elements[]> = []

  if (headerImage || headerText.trim()) {
    const headerNode: Elements[] = []
    if (headerImage) headerNode.push(headerImage)
    if (headerText.trim()) {
      const prefix = headerImage ? '\n' : ''
      headerNode.push(segment.text(`${prefix}${headerText.trim()}`))
    }
    if (headerNode.length > 0) nodes.push(headerNode)
  }

  for (const block of bodyBlocks) {
    if (block.type === 'image') {
      nodes.push([block.element])
      continue
    }

    for (const chunk of splitTextIntoParagraphChunks(block.text)) {
      nodes.push([segment.text(chunk)])
    }
  }

  return nodes
}

/**
 * 统一发送抖音图文/文章的文本混排结果：
 * - 图片数量和文字字数均未超过阈值：单条图文混排消息直接发送；
 * - 超过任一阈值：按段落与原图节点打包为合并转发消息发送（发送失败时回退直接发送）。
 */
export const deliverDouyinMixedTextReply = async (options: {
  headerImage?: ImageElement
  headerText?: string
  bodyBlocks: readonly DouyinMixedBodyBlock[]
  thresholds: DouyinTextForwardConfig
  source: string
  prompt: string
  newsText?: string
  sendDirect: (elements: Elements[]) => Promise<unknown>
  sendForward: (nodes: Array<Elements[]>, meta: DouyinForwardMeta) => Promise<unknown>
}): Promise<{ mode: 'empty' | 'direct' | 'forward'; imageCount: number; charCount: number }> => {
  const headerText = String(options.headerText ?? '').trim()
  const imageCount = (options.headerImage ? 1 : 0) + options.bodyBlocks.filter(block => block.type === 'image').length
  const combinedText = [
    headerText,
    ...options.bodyBlocks.filter((block): block is { type: 'text'; text: string } => block.type === 'text').map(block => block.text)
  ].filter(Boolean).join('\n')
  const charCount = countDouyinTitleGraphemes(combinedText)

  if (imageCount === 0 && charCount === 0) {
    return { mode: 'empty', imageCount: 0, charCount: 0 }
  }

  const shouldForward = shouldBundleDouyinTextForward({ imageCount, charCount }, options.thresholds)
  if (!shouldForward) {
    const elements = buildDirectMixedElements(options.headerImage, headerText, options.bodyBlocks)
    if (elements.length > 0) {
      await options.sendDirect(elements)
    }
    return { mode: 'direct', imageCount, charCount }
  }

  const nodes = buildForwardMixedNodes(options.headerImage, headerText, options.bodyBlocks)
  const summary = imageCount > 0
    ? `查看${nodes.length}条图文消息（共${imageCount}张图）`
    : `查看${nodes.length}条长文本消息`
  const newsLine = (options.newsText ?? options.prompt).trim().slice(0, 60) || '点击查看解析结果'

  try {
    await options.sendForward(nodes, {
      source: options.source,
      summary,
      prompt: options.prompt,
      news: [{ text: newsLine }]
    })
    return { mode: 'forward', imageCount, charCount }
  } catch (error) {
    if (isAmbiguousDeliveryTimeoutError(error)) {
      logger.warn(`[Douyin] 图文混排合并转发投递回执不确定，停止重发: ${formatDeliveryError(error)}`)
      return { mode: 'forward', imageCount, charCount }
    }
    logger.warn(`[Douyin] 图文混排合并转发发送失败，回退普通消息发送: ${formatDeliveryError(error)}`)
    const elements = buildDirectMixedElements(options.headerImage, headerText, options.bodyBlocks)
    if (elements.length > 0) {
      await options.sendDirect(elements)
    }
    return { mode: 'direct', imageCount, charCount }
  }
}
