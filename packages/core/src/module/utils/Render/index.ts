import { unlink } from 'node:fs/promises'
import pathModule from 'node:path'
import { pathToFileURL } from 'node:url'

import type {
  DataTypeMap,
  DynamicRenderPath,
  ExtractDataTypeFromPath,
  TypedRenderRequest
} from '@kkk/template-contracts'
import type { ElementTypes, ImageElement, Message } from 'node-karin'
import { common, db, karinPathHtml, logger, render, segment } from 'node-karin'
import reactServerRender from 'template/server'

import { Common, Root } from '@/module'
import { getBrowserLaunchOptions } from '@/module/utils/BrowserRuntime'
import { Config } from '@/module/utils/Config'

import {
  recordLongTaskCompletionAnchor,
  replyAndRecordLongTaskCompletionAnchor
} from '../LongTaskCompletionNotify'
import { isSemverGreater } from '../semver'
import type { ImageBufferFormat, ImageSlice, PaginationOptions, RenderImageOptions, RenderImageType } from './pagination'
import {
  clampNumber,
  DEFAULT_PAGE_MAX_ASPECT_RATIO,
  DEFAULT_PAGE_TRIGGER_ASPECT_RATIO,
  detectImageBufferFormat,
  getImageMetadata,
  normalizeRenderedImageBuffer,
  paginateRenderedImageBuffer
} from './pagination'
import { createPosterPalettePlugin, createQrCodePlugin } from './plugins'
import { embedWatermark } from './wm'

type RenderNavigationOptions = {
  waitUntil: 'load' | 'domcontentloaded'
  timeout: number
}

type DomPaginationBlock = {
  top: number
  bottom: number
  avoidSplit: boolean
  explicit: boolean
  keepWithNext?: boolean
}

type DomPaginationSnapshot = {
  x: number
  y: number
  width: number
  height: number
  blocks: DomPaginationBlock[]
  lineBoxes?: Array<{ top: number; bottom: number }>
}

type PageSegment = {
  top: number
  height: number
}

type DomPaginationPage = {
  waitForSelector: (selector: string, options?: { timeout?: number }) => Promise<unknown>
  evaluate: (pageFunction: string) => Promise<unknown>
}

type ReplyRenderedImagesOptions = {
  forwardThreshold?: number
  source?: string
  summary?: string
  prompt?: string
  news?: Array<{ text: string }>
}

type ForwardIdentity = {
  id: string | number
  name: string
}

type SendRenderedImagesDirect<T = unknown> = (images: ElementTypes[]) => Promise<T>

const jpegRenderTemplateTypes = new Set(['bilibili', 'douyin', 'xiaohongshu'])
const jpegRenderPaths = new Set(['other/external-post'])
const DEFAULT_JPEG_QUALITY = 95
const DOM_PAGINATION_VIEWPORT_WIDTH = 3200
const DOM_PAGINATION_VIEWPORT_HEIGHT = 2200
const DOM_PAGINATION_ASSET_WAIT_MS = 6_000

const DOM_PAGINATION_SNAPSHOT_SCRIPT = `(selector => {
  const container = document.querySelector(selector);
  if (!container) return null;

  const containerRect = container.getBoundingClientRect();
  if (!containerRect.width || !containerRect.height) return null;

  const atomicTags = new Set(['img', 'figure', 'video', 'canvas', 'svg', 'pre', 'table', 'blockquote']);
  const textTags = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li']);
  const semanticTags = new Set(['section', 'article']);
  const blocks = [];
  const lineBoxes = [];
  const ignored = new WeakSet();
  const range = document.createRange();
  const collectLines = element => {
    const walker = document.createTreeWalker(element, window.NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim() || ignored.has(node.parentElement)) continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width > 0 && rect.height > 0) lineBoxes.push({
          top: rect.top - containerRect.top,
          bottom: rect.bottom - containerRect.top
        });
      }
    }
  };
  const textContainers = [];

  for (const element of container.querySelectorAll('*')) {
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const positioned = style.position === 'absolute' || style.position === 'fixed';
    if (ignored.has(element.parentElement) || element.hasAttribute('data-page-ignore') ||
      element.getAttribute('aria-hidden') === 'true' || style.display === 'none' || style.visibility === 'hidden' ||
      (positioned && (Number(style.zIndex) < 0 || (style.pointerEvents === 'none' && rect.height >= containerRect.height * 0.8)))) {
      ignored.add(element);
      continue;
    }

    const tag = element.tagName.toLowerCase();
    const explicit = ['data-page-block', 'data-page-avoid-split', 'data-page-keep-with-next'].some(name => element.hasAttribute(name));
    if (!explicit && (style.display === 'inline' || style.display === 'contents')) continue;
    if (rect.height < 8 || (!explicit && rect.width < containerRect.width * 0.35)) continue;
    const avoidSplit = element.hasAttribute('data-page-avoid-split') || atomicTags.has(tag);
    const blockLike = atomicTags.has(tag) || textTags.has(tag) || semanticTags.has(tag);
    if (rect.height > 96 && (['p', 'li', 'blockquote', 'pre'].includes(tag) ||
      (tag === 'div' && Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent.trim())))) {
      if (!textContainers.some(parent => parent.contains(element))) textContainers.push(element);
    }

    if (!explicit && !blockLike && element.childElementCount > 0) {
      const hasLargeChild = Array.from(element.children).some(child => {
        const childRect = child.getBoundingClientRect();
        return childRect.height >= rect.height * 0.65 && childRect.width >= rect.width * 0.65;
      });
      if (hasLargeChild) continue;
    }

    if (!explicit && !blockLike && element.childElementCount === 0 && rect.height < 18) continue;

    blocks.push({
      top: rect.top - containerRect.top,
      bottom: rect.bottom - containerRect.top,
      avoidSplit,
      explicit,
      keepWithNext: /^h[1-6]$/.test(tag) || element.hasAttribute('data-page-keep-with-next')
    });
  }

  textContainers.forEach(collectLines);
  const mergedLines = [];
  for (const line of lineBoxes.sort((a, b) => a.top - b.top)) {
    const last = mergedLines[mergedLines.length - 1];
    if (last && last.bottom - line.top > Math.min(last.bottom - last.top, line.bottom - line.top) * 0.4) {
      last.bottom = Math.max(last.bottom, line.bottom);
    } else {
      mergedLines.push(line);
    }
  }

  return {
    x: containerRect.left + window.scrollX,
    y: containerRect.top + window.scrollY,
    width: containerRect.width,
    height: containerRect.height,
    blocks,
    lineBoxes: mergedLines
  };
})`

type SnapkaBrowser = Awaited<ReturnType<typeof import('@snapka/puppeteer')['snapka']['launch']>>

let sharedDomPaginationBrowserPromise: Promise<SnapkaBrowser> | null = null

const getConfiguredPaginationOptions = (): PaginationOptions => {
  const triggerAspectRatio = clampNumber(
    Number(Config.app.multiPageTriggerAspectRatio),
    DEFAULT_PAGE_TRIGGER_ASPECT_RATIO,
    1.2,
    10
  )
  const maxAspectRatio = clampNumber(
    Number(Config.app.multiPageMaxAspectRatio),
    DEFAULT_PAGE_MAX_ASPECT_RATIO,
    1.1,
    triggerAspectRatio
  )

  return {
    enabled: Config.app.multiPageRender !== false,
    triggerAspectRatio,
    maxAspectRatio
  }
}

const getConfiguredJpegQuality = (): number => {
  return clampNumber(
    Number(Config.app.renderImageQuality),
    DEFAULT_JPEG_QUALITY,
    1,
    100
  )
}

const getConfiguredRenderImageFormat = (): 'auto' | RenderImageType => {
  const format = Config.app.renderImageFormat
  if (format === 'png' || format === 'jpeg') return format
  return 'auto'
}

const shouldUseDomAwarePagination = (): boolean => {
  return process.env.VITEST !== 'true'
}

const getDomPaginationBrowser = async (protocolTimeout: number): Promise<SnapkaBrowser> => {
  if (!sharedDomPaginationBrowserPromise) {
    const launchPromise = import('@snapka/puppeteer')
      .then(({ snapka }) => snapka.launch(getBrowserLaunchOptions(protocolTimeout)))
      .then(handle => {
        handle.browser.once('disconnected', () => {
          if (sharedDomPaginationBrowserPromise === launchPromise) sharedDomPaginationBrowserPromise = null
        })
        return handle
      })
      .catch(error => {
        sharedDomPaginationBrowserPromise = null
        throw error
      })
    sharedDomPaginationBrowserPromise = launchPromise
  }

  return await sharedDomPaginationBrowserPromise
}

export const getRenderImageOptions = (path: DynamicRenderPath | string): RenderImageOptions => {
  const templateType = path.split('/')[0]
  const defaultOptions: RenderImageOptions = (jpegRenderTemplateTypes.has(templateType) || jpegRenderPaths.has(path))
    ? {
      type: 'jpeg',
      quality: getConfiguredJpegQuality(),
      omitBackground: false
    }
    : {
      type: 'png',
      omitBackground: true
    }

  const configuredFormat = getConfiguredRenderImageFormat()
  if (configuredFormat === 'auto') {
    return defaultOptions
  }

  if (configuredFormat === 'jpeg') {
    return {
      ...defaultOptions,
      type: 'jpeg',
      quality: getConfiguredJpegQuality()
    }
  }

  const { quality: _quality, ...pngOptions } = defaultOptions
  return {
    ...pngOptions,
    type: 'png'
  }
}

export const getRenderNavigationOptions = (path: DynamicRenderPath | string): RenderNavigationOptions => {
  if (path === 'other/external-post') {
    return {
      waitUntil: 'domcontentloaded',
      timeout: Config.app.RenderWaitTime * 1000
    }
  }

  return {
    waitUntil: 'load',
    timeout: Config.app.RenderWaitTime * 1000
  }
}

const applyWatermarkAndNormalizeImageBuffer = (
  buffer: Buffer,
  options: RenderImageOptions,
  renderPath: string,
  watermarkText: string
): { buffer: Buffer, format: ImageBufferFormat } => {
  const watermarked = embedWatermark(buffer, watermarkText) ?? buffer
  return normalizeRenderedImageBuffer(watermarked, options, renderPath)
}

const getRenderedImageExt = (format: ImageBufferFormat): 'jpg' | 'png' => {
  return format === 'jpeg' ? 'jpg' : 'png'
}

const getRenderedImageName = (
  path: string,
  index: number,
  format: ImageBufferFormat
): string => {
  const safePath = path.replace(/[^\w-]+/g, '_')
  return `${safePath}_${Date.now()}_${index + 1}.${getRenderedImageExt(format)}`
}

export class DomPaginationLimitError extends Error {
  constructor () {
    super('DOM 分页超过 200 页上限')
    this.name = 'DomPaginationLimitError'
  }
}

export const planDomPaginationPages = (
  snapshot: DomPaginationSnapshot,
  paginationOptions: PaginationOptions
): PageSegment[] => {
  const { width, blocks, lineBoxes = [] } = snapshot
  const height = Math.ceil(snapshot.height)
  if (width <= 0 || height <= 0) return []
  const maxPageHeight = Math.max(1, Math.floor(width * paginationOptions.maxAspectRatio))
  if (!paginationOptions.enabled || snapshot.height / width <= paginationOptions.triggerAspectRatio || height <= maxPageHeight) {
    return [{ top: 0, height }]
  }

  const minPageHeight = Math.min(Math.floor(width * 1.2), Math.floor(maxPageHeight * 0.55))
  const shortPageHeight = Math.max(80, Math.floor(width * 0.35))
  const overflowAllowance = Math.max(40, Math.floor(width * 0.36))
  const atomicBlocks = blocks.filter(block => block.avoidSplit && block.bottom - block.top <= maxPageHeight)
  const content = [...blocks, ...lineBoxes].sort((a, b) => a.top - b.top)
  const candidates = new Map<number, number>()
  const addCandidate = (point: number, bonus = 0) => {
    if (point > 0 && point < height && bonus >= (candidates.get(point) ?? 0)) candidates.set(point, bonus)
  }

  // 在小数坐标的行盒之间，选取仍在空隙内的整数边界；优先在段落/块间隙断页，避免在段内留下孤立单行。
  const blockGapBonus = Math.round(width * 0.14)
  for (const boxes of [blocks, lineBoxes]) {
    const isBlockList = boxes === blocks
    let bottom = 0
    for (const box of [...boxes].sort((a, b) => a.top - b.top)) {
      const gap = box.top - bottom
      if (gap >= 2) {
        const bonus = (isBlockList ? blockGapBonus : 0) + Math.min(gap, width * (isBlockList ? 0.04 : 0.02))
        addCandidate(Math.round(bottom + gap / 2), bonus)
      }
      if (isBlockList) {
        addCandidate(Math.floor(box.top), Math.round(width * 0.06))
        addCandidate(Math.ceil(box.bottom), Math.round(width * 0.06))
      }
      bottom = Math.max(bottom, box.bottom)
    }
  }

  const protectedSpans = [...atomicBlocks, ...lineBoxes]
  for (const block of blocks) {
    if (!block.keepWithNext) continue
    const next = content.find(box => box.top >= block.bottom - 1 && box.bottom > block.bottom)
    if (!next) continue
    const firstLine = lineBoxes.find(line => line.top >= next.top - 1 && line.bottom <= next.bottom)
    const bottom = firstLine?.bottom ?? next.bottom
    if (bottom - block.top <= maxPageHeight) protectedSpans.push({ top: block.top, bottom })
  }

  const merged: Array<{ top: number; bottom: number }> = []
  for (const span of protectedSpans.sort((a, b) => a.top - b.top)) {
    const last = merged.at(-1)
    if (last && span.top < last.bottom) last.bottom = Math.max(last.bottom, span.bottom)
    else merged.push({ top: span.top, bottom: span.bottom })
  }
  let spanIndex = 0
  const safe = [...candidates].sort(([a], [b]) => a - b).filter(([point]) => {
    while (merged[spanIndex] && merged[spanIndex].bottom <= point) spanIndex++
    return !merged[spanIndex] || merged[spanIndex].top >= point
  })

  const boundaries = [0]
  let start = 0
  while (start < height) {
    if (boundaries.length > 200) throw new DomPaginationLimitError()
    const target = Math.min(height, start + maxPageHeight)
    if (target === height) {
      boundaries.push(height)
      break
    }

    const crossing = atomicBlocks.filter(block => block.top < target && target < block.bottom && block.top > start)
    const relaxed = crossing.some(block => block.top < start + minPageHeight)
    const minimum = start + (relaxed ? Math.min(minPageHeight, shortPageHeight) : minPageHeight)
    let preferred: [number, number] | undefined
    let early: number | undefined
    let later: number | undefined
    for (const [point, bonus] of safe) {
      if (point <= start) continue
      if (point > target + overflowAllowance) break
      if (point > target) {
        later = point
        break
      }
      early = point
      if (point >= minimum && (!preferred || point + bonus >= preferred[0] + preferred[1])) preferred = [point, bonus]
    }
    start = preferred?.[0] ?? (crossing.length ? early ?? later : later ?? early) ?? target
    boundaries.push(start)
  }

  if (boundaries.length >= 3 && height - boundaries[boundaries.length - 2] < Math.floor(width * 0.45)) {
    const previousStart = boundaries[boundaries.length - 3]
    const lastStart = boundaries[boundaries.length - 2]
    if (height - previousStart <= maxPageHeight + overflowAllowance) {
      boundaries.splice(-2, 1)
    } else {
      const minBalancedHeight = Math.ceil(width * 0.4)
      const balanced = safe.findLast(([point]) => point < lastStart &&
        point - previousStart >= minBalancedHeight && point - previousStart <= maxPageHeight &&
        height - point >= minBalancedHeight && height - point <= maxPageHeight)
      if (balanced) boundaries[boundaries.length - 2] = balanced[0]
    }
  }

  return boundaries.slice(1).map((bottom, index) => ({ top: boundaries[index], height: bottom - boundaries[index] }))
}

const captureDomPaginationSnapshot = async (
  page: Pick<DomPaginationPage, 'evaluate'>,
  selector: string
): Promise<DomPaginationSnapshot | null> => {
  return await page.evaluate(DOM_PAGINATION_SNAPSHOT_SCRIPT + '(' + JSON.stringify(selector) + ')') as DomPaginationSnapshot | null
}

const waitForDomPaginationAssets = async (
  page: DomPaginationPage,
  selector: string,
  timeoutMs: number
): Promise<void> => {
  await page.waitForSelector(selector, { timeout: timeoutMs })
  const waitMs = Math.min(timeoutMs, DOM_PAGINATION_ASSET_WAIT_MS)
  await page.evaluate(`(async () => {
    const container = document.querySelector(${JSON.stringify(selector)});

    const maxWaitMs = Math.max(500, Math.min(${JSON.stringify(waitMs)}, 6000));
    const images = Array.from(container.querySelectorAll('img'));

    await Promise.race([
      Promise.all(images.map(async image => {
        if (!image.complete) await new Promise(resolve => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => resolve(), { once: true });
        });
        await image.decode?.().catch(() => {});
      })),
      new Promise(resolve => setTimeout(resolve, maxWaitMs))
    ]);

    if ('fonts' in document && document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready.catch(() => undefined),
        new Promise(resolve => setTimeout(resolve, Math.min(2000, maxWaitMs)))
      ]);
    }

    await new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  })()`)
}

type DomPaginationCaptureOptions = {
  htmlPath: string
  selector?: string
  viewportWidth?: number
  viewportHeight?: number
  deviceScaleFactor?: number
  imageOptions: RenderImageOptions
  navigationOptions: RenderNavigationOptions
  paginationOptions: PaginationOptions
}

export const captureDomPaginatedElementBuffers = async ({
  htmlPath,
  selector = '#container',
  viewportWidth = DOM_PAGINATION_VIEWPORT_WIDTH,
  viewportHeight = DOM_PAGINATION_VIEWPORT_HEIGHT,
  deviceScaleFactor = 1,
  imageOptions,
  navigationOptions,
  paginationOptions
}: DomPaginationCaptureOptions): Promise<ImageSlice[] | null> => {
  if (!shouldUseDomAwarePagination() || !paginationOptions.enabled) {
    return null
  }

  const fileUrl = pathToFileURL(htmlPath).href

  try {
    const browserHandle = await getDomPaginationBrowser(Math.max(navigationOptions.timeout, 60_000))
    const page = await browserHandle.browser.newPage()

    try {
      await page.setViewport({
        width: viewportWidth,
        height: viewportHeight,
        deviceScaleFactor
      })

      await page.goto(fileUrl, {
        waitUntil: navigationOptions.waitUntil,
        timeout: navigationOptions.timeout
      })

      await waitForDomPaginationAssets(page, selector, navigationOptions.timeout)
      const snapshot = await captureDomPaginationSnapshot(page, selector)
      if (!snapshot) return null

      const pageSegments = planDomPaginationPages(snapshot, paginationOptions)
      if (pageSegments.length === 0) return null

      const x = Math.max(0, Math.floor(snapshot.x))
      const width = Math.max(1, Math.ceil(snapshot.width))
      const showBadge = pageSegments.length > 1
      const fontSize = Math.max(12, Math.min(44, Math.round(width * 0.018)))
      const continuationPaddingTop = Math.max(24, Math.round(width * 0.018))
      if (showBadge) {
        await page.evaluate(`(() => {
          const target = document.querySelector(${JSON.stringify(selector)});
          const style = window.getComputedStyle(target);
          const layout = { width: style.width, height: style.height, boxSizing: style.boxSizing };
          let background = 'transparent';
          for (let ancestor = target; ancestor; ancestor = ancestor.parentElement) {
            background = window.getComputedStyle(ancestor).backgroundColor;
            if (background && background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent') break;
          }
          const stage = document.createElement('div');
          stage.id = 'kkk-page-stage';
          Object.assign(stage.style, {
            width: '${width}px', flex: 'none', position: 'relative', overflow: 'hidden',
            backgroundColor: background, borderRadius: '28px', boxSizing: 'border-box'
          });
          const viewport = document.createElement('div');
          viewport.id = 'kkk-page-viewport';
          Object.assign(viewport.style, {
            width: '${width}px', height: '${pageSegments[0].height}px', position: 'relative', overflow: 'hidden'
          });
          const offset = document.createElement('div');
          offset.id = 'kkk-page-offset';
          Object.assign(offset.style, {
            position: 'absolute', top: '0', left: '0', width: layout.width,
            willChange: 'transform'
          });
          const badge = document.createElement('div');
          badge.id = 'kkk-dom-page-badge';
          Object.assign(badge.style, {
            width: 'max-content',
            margin: '${Math.round(fontSize * 0.55)}px ${Math.round(fontSize * 0.85)}px ${Math.round(fontSize * 0.65)}px auto',
            color: 'rgba(255,255,255,.9)',
            background: 'rgba(12,18,28,.74)',
            borderRadius: '999px',
            boxShadow: '0 3px 4px rgba(0,0,0,.28)',
            font: '700 ${fontSize}px/1 var(--kkk-sans-font, sans-serif)',
            padding: '${Math.round(fontSize * 0.52)}px ${Math.round(fontSize * 0.82)}px',
            whiteSpace: 'nowrap'
          });
          target.before(stage);
          stage.append(viewport, badge);
          viewport.append(offset);
          offset.append(target);
          Object.assign(target.style, { ...layout, borderRadius: '0' });
          const targetRect = target.getBoundingClientRect();
          const viewportRect = viewport.getBoundingClientRect();
          offset.style.left = (viewportRect.left - targetRect.left) + 'px';
          offset.style.top = (viewportRect.top - targetRect.top) + 'px';
        })()`)
      }

      const slices: ImageSlice[] = []
      for (const [index, segment] of pageSegments.entries()) {
        const clip = showBadge
          ? await page.evaluate(`(() => {
            const stage = document.getElementById('kkk-page-stage');
            stage.style.paddingTop = '${index === 0 ? 0 : continuationPaddingTop}px';
            document.getElementById('kkk-page-viewport').style.height = '${segment.height}px';
            document.getElementById('kkk-page-offset').style.transform = 'translateY(-${segment.top}px)';
            document.getElementById('kkk-dom-page-badge').textContent = '${index + 1} / ${pageSegments.length}';
            const rect = stage.getBoundingClientRect();
            return { x: rect.left + window.scrollX, y: rect.top + window.scrollY, width: rect.width, height: rect.height };
          })()`) as { x: number; y: number; width: number; height: number }
          : { x, y: Math.max(0, Math.floor(snapshot.y)), width, height: Math.ceil(snapshot.y + snapshot.height) - Math.floor(snapshot.y) }
        const buffer = await page.screenshot({
          type: imageOptions.type,
          ...(imageOptions.quality === undefined ? {} : { quality: imageOptions.quality }),
          omitBackground: imageOptions.omitBackground,
          captureBeyondViewport: true,
          clip
        })

        slices.push({
          buffer: Buffer.from(buffer),
          format: imageOptions.type
        })
      }

      return slices
    } finally {
      await page.close().catch(() => {})
    }
  } catch (error) {
    if (error instanceof DomPaginationLimitError) throw error
    logger.warn(`[Render] DOM 感知分页截图失败，回退像素分页: ${error instanceof Error ? error.message : String(error)}`)
    return null
  }
}

const getReplyForwardIdentity = (event: Message): { id: string | number, name: string } => {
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

export const formatDeliveryError = (error: unknown): string => {
  const seen = new Set<object>()
  const details: string[] = []
  for (let depth = 0; depth < 5 && error != null; depth++) {
    if (typeof error !== 'object') {
      details.push(String(error))
      break
    }
    if (seen.has(error)) break
    seen.add(error)
    const entry = error as Record<string, unknown>
    const summary = ['name', 'message', 'code', 'retcode', 'wording']
      .flatMap(key => typeof entry[key] === 'string' || typeof entry[key] === 'number'
        ? [key === 'message' || key === 'name' ? String(entry[key]) : key + '=' + String(entry[key])]
        : [])
      .join(' ')
    if (summary) details.push(summary)
    error = entry.cause
  }
  return details.join('；原因：') || String(error)
}

export const isAmbiguousDeliveryTimeoutError = (error: unknown): boolean => {
  const summary = formatDeliveryError(error)
  return !/\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED)\b/i.test(summary) &&
    /请求超时|Timeout:\s*NTEvent|\b(?:ETIMEDOUT|timed out|request timeout|action timeout|socket hang up)\b/i.test(summary)
}

type AmbiguousDelivery = { ambiguousDelivery: true }
const ambiguousDelivery: AmbiguousDelivery = { ambiguousDelivery: true }

const sendRenderedImagesSequentially = async <T> (
  sendDirect: SendRenderedImagesDirect<T>,
  images: ElementTypes[],
  logPrefix: string
): Promise<T | AmbiguousDelivery> => {
  let latestSuccess: { result: T } | undefined
  let lastError: unknown
  let sent = 0
  let uncertain = false

  for (const image of images) {
    try {
      latestSuccess = { result: await sendDirect([image]) }
      sent++
    } catch (error) {
      lastError = error
      uncertain ||= isAmbiguousDeliveryTimeoutError(error)
      logger.warn(`[Render] ${logPrefix} 逐张图片发送失败: ${formatDeliveryError(error)}`)
    }
  }

  if (sent > 0 && sent < images.length) {
    logger.warn(`[Render] ${logPrefix} 逐张发送成功 ${sent} 张，失败或回执不确定 ${images.length - sent} 张`)
  }
  if (latestSuccess && (!uncertain || latestSuccess.result != null)) return latestSuccess.result
  if (uncertain) return ambiguousDelivery

  throw lastError ?? new Error(`${logPrefix} 逐张图片发送失败`)
}

const sendRenderedImagesDirectly = async <T> (
  sendDirect: SendRenderedImagesDirect<T>,
  images: ElementTypes[],
  logPrefix: string
): Promise<T | AmbiguousDelivery> => {
  try {
    return await sendDirect(images)
  } catch (error) {
    if (isAmbiguousDeliveryTimeoutError(error)) {
      logger.warn(`[Render] ${logPrefix} 图片投递回执不确定，停止重发: ${formatDeliveryError(error)}`)
      return ambiguousDelivery
    }
    if (images.length <= 1) throw error
    logger.warn(`[Render] ${logPrefix} 批量图片发送失败，回退逐张发送: ${formatDeliveryError(error)}`)
    return await sendRenderedImagesSequentially(sendDirect, images, logPrefix)
  }
}

export const replyRenderedImages = async (
  event: Message,
  images: ElementTypes[],
  options?: ReplyRenderedImagesOptions
): Promise<boolean> => {
  if (images.length === 0) return false

  const forwardThreshold = options?.forwardThreshold ?? 3
  if (images.length <= forwardThreshold) {
    await sendRenderedImagesDirectly(
      async payload => await replyAndRecordLongTaskCompletionAnchor(event, payload),
      images,
      '普通图片发送'
    )
    return true
  }

  const identity = getReplyForwardIdentity(event)
  const forwardMsg = common.makeForward(images, String(identity.id), identity.name)

  try {
    const result = await event.bot.sendForwardMsg(event.contact, forwardMsg, {
      source: options?.source ?? '图片合集',
      summary: options?.summary ?? `查看${images.length}张图片消息`,
      prompt: options?.prompt ?? '解析结果',
      news: options?.news ?? [{ text: '点击查看解析结果' }]
    })
    recordLongTaskCompletionAnchor(event, result)
    return true
  } catch (error) {
    if (isAmbiguousDeliveryTimeoutError(error)) {
      logger.warn(`[Render] 合并转发投递回执不确定，停止重发: ${formatDeliveryError(error)}`)
      return true
    }
    logger.warn(`[Render] 合并转发发送失败，回退普通图片发送: ${formatDeliveryError(error)}`)
    await sendRenderedImagesDirectly(
      async payload => await replyAndRecordLongTaskCompletionAnchor(event, payload),
      images,
      '普通图片发送'
    )
    return true
  }
}

export const sendRenderedImagesToContact = async (
  event: Pick<Message, 'bot' | 'contact'>,
  images: ElementTypes[],
  options: ReplyRenderedImagesOptions & {
    forwardIdentity?: ForwardIdentity
    sendDirect: (images: ElementTypes[]) => Promise<unknown>
  }
): Promise<unknown> => {
  if (images.length === 0) return false

  const forwardThreshold = options?.forwardThreshold ?? 3
  if (images.length <= forwardThreshold) {
    return await sendRenderedImagesDirectly(
      options.sendDirect,
      images,
      '联系人普通图片发送'
    )
  }

  const identity = options?.forwardIdentity ?? {
    id: event.bot.account.selfId,
    name: event.bot.account.name
  }
  const forwardMsg = common.makeForward(images, String(identity.id), identity.name)

  try {
    const result = await event.bot.sendForwardMsg(event.contact, forwardMsg, {
      source: options?.source ?? '图片合集',
      summary: options?.summary ?? `查看${images.length}张图片消息`,
      prompt: options?.prompt ?? '解析结果',
      news: options?.news ?? [{ text: '点击查看解析结果' }]
    })

    if (result && typeof result === 'object' && 'messageId' in (result as Record<string, unknown>) && !('message_id' in (result as Record<string, unknown>))) {
      return {
        ...(result as Record<string, unknown>),
        message_id: (result as Record<string, unknown>).messageId
      }
    }

    return result
  } catch (error) {
    if (isAmbiguousDeliveryTimeoutError(error)) {
      logger.warn(`[Render] 联系人合并转发投递回执不确定，停止重发: ${formatDeliveryError(error)}`)
      return ambiguousDelivery
    }
    logger.warn(`[Render] 联系人合并转发发送失败，回退普通图片发送: ${formatDeliveryError(error)}`)
    return await sendRenderedImagesDirectly(
      options.sendDirect,
      images,
      '联系人普通图片发送'
    )
  }
}

/**
 * 渲染函数
 * 将指定路径的模板渲染为图片元素数组
 * 
 * @param event 消息事件对象，用于获取机器人账号信息
 * @template P 渲染路径，必须是有效的动态路径
 * @param path 渲染路径，格式为 "平台/组件ID" 或 "平台/分类/组件ID"
 * @param data 渲染数据，类型根据路径自动推断
 * @options 渲染选项
 * @returns 渲染结果图片元素数组的 Promise
 */
export const Render = async <P extends DynamicRenderPath> (
  event: Message,
  path: P,
  data?: ExtractDataTypeFromPath<P>,
  options?: {
    /**
     * 是否跳过水印嵌入
     */
    skipWatermark?: boolean
    /**
     * 单次渲染的智能分页设置。传 false 可避免长卡片被拆成多张图。
     */
    multiPage?: boolean | number
  }
): Promise<ImageElement[]> => {
  const pathParts = path.split('/')
  let templateType: string
  let templateName: string

  if (pathParts.length === 2) {
    // 二级路径：platform/templateName
    [templateType, templateName] = pathParts
  } else if (pathParts.length === 3) {
    // 三级路径：platform/category/templateName
    templateType = pathParts[0]
    templateName = `${pathParts[1]}/${pathParts[2]}`
  } else {
    throw new Error(`不支持的路径格式: ${path}`)
  }

  const outputDir = pathModule.join(karinPathHtml, Root.pluginName, templateType)

  // 检查是否有可用更新
  let hasUpdate = false
  if (!Config.app.RemoveWatermark && Config.app.autoUpdate === true) {
    try {
      const UPDATE_LOCK_KEY = 'kkk:update:lock'
      const lockedVersion = await db.get(UPDATE_LOCK_KEY)
      if (typeof lockedVersion === 'string' && lockedVersion.length > 0) {
        // 锁定版本必须严格大于当前版本才认为有可用更新
        hasUpdate = isSemverGreater(lockedVersion, Root.pluginVersion)
      }
    } catch {
      // 忽略错误，默认无更新
    }
  }

  const watermarkText = JSON.stringify({
    a: Date.now(),
    b: `Generated by karin-plugin-kkk v${Root.pluginVersion}, with source code open-sourced under the GPL-3.0 license`,
    c: `Sent by ${event?.bot?.account.selfId ?? 'unknown'}|${event?.bot?.account.name ?? 'unknown'}`
  })

  const watermarkTextBitSize = Config.app.RemoveWatermark ? undefined : Buffer.byteLength(watermarkText, 'utf8') * 8
  const useDarkTheme = path === 'other/external-post' ? false : Common.useDarkTheme()

  const renderRequest: TypedRenderRequest<keyof DataTypeMap> = {
    templateType: templateType as TypedRenderRequest<keyof DataTypeMap>['templateType'],
    templateName,
    scale: Math.min(2, Math.max(0.5, Number(Config.app.renderScale) / 100)),
    useDarkTheme,
    version: Config.app.RemoveWatermark ? undefined : {
      plugin: 'karin-plugin',
      pluginName: 'kkk',
      pluginVersion: Root.pluginVersion,
      releaseType: /^\d+\.\d+\.\d+$/.test(Root.pluginVersion) ? 'Stable' : 'Preview',
      poweredBy: 'Karin',
      frameworkVersion: Root.karinVersion,
      hasUpdate
    },
    watermarkTextBitSize,
    data: {
      ...data,
      useDarkTheme
    }
  }

  // 调用 SSR 渲染，生成 HTML 文件
  const result = await reactServerRender({
    request: renderRequest,
    outputDir,
    resourcePaths: {
      cssDir: pathModule.join(Root.pluginPath, 'lib'),
      imageDir: pathModule.join(Root.pluginPath, 'resources', 'image')
    },
    plugins: [
      createQrCodePlugin(),
      createPosterPalettePlugin()
    ]
  }).then((res: Awaited<ReturnType<typeof reactServerRender>>) => {
    if (!res.success || !res.htmlPath) {
      throw new Error(res.error)
    }
    return res
  }).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : '未知错误'
    throw new Error(`SSR渲染失败: ${message}`)
  })

  const imageOptions = getRenderImageOptions(path)
  const navigationOptions = getRenderNavigationOptions(path)
  const paginationOptions = getConfiguredPaginationOptions()
  if (options?.multiPage === false) {
    paginationOptions.enabled = false
  }

  const ret: ImageElement[] = []
  const renderOptions = {
    name: `${Root.pluginName}/${templateType}`,
    file: result.htmlPath,
    multiPage: false,
    selector: '#container',
    fullPage: false,
    type: imageOptions.type,
    ...(imageOptions.quality === undefined ? {} : { quality: imageOptions.quality }),
    pageGotoParams: navigationOptions,
    omitBackground: imageOptions.omitBackground
  }

  let resolvedImageSlices: ImageSlice[]
  try {
    const domPaginatedImages = await captureDomPaginatedElementBuffers({
      htmlPath: result.htmlPath,
      imageOptions,
      navigationOptions,
      paginationOptions
    })
    if (domPaginatedImages) {
      resolvedImageSlices = domPaginatedImages
    } else {
      const renderResult = await render.render(renderOptions)
      const images = Array.isArray(renderResult) ? renderResult : [renderResult]
      resolvedImageSlices = images.flatMap(image => {
        const imageBuffer = Buffer.from(image, 'base64')
        const normalizedImage = normalizeRenderedImageBuffer(imageBuffer, imageOptions, path)
        return paginateRenderedImageBuffer(
          normalizedImage.buffer,
          normalizedImage.format === 'unknown' ? imageOptions.type : normalizedImage.format,
          imageOptions,
          paginationOptions
        )
      })
    }
  } finally {
    await unlink(result.htmlPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') logger.debug(`[Render] 清理临时 HTML 失败: ${result.htmlPath}`, error)
    })
  }

  const imageStats: Array<{ index: number, type: RenderImageType, sizeMb: string, dimensions: string }> = []

  for (const pageBuffer of resolvedImageSlices) {
    let finalImageBuffer = pageBuffer.buffer
    let finalFormat: ImageBufferFormat = pageBuffer.format
    if (!options?.skipWatermark && !Config.app.RemoveWatermark) {
      const normalizedAfterWatermark = applyWatermarkAndNormalizeImageBuffer(
        finalImageBuffer,
        imageOptions,
        path,
        watermarkText
      )
      finalImageBuffer = normalizedAfterWatermark.buffer
      finalFormat = normalizedAfterWatermark.format
    }

    const metadata = getImageMetadata(finalImageBuffer)
    const dimensions = metadata.width && metadata.height
      ? `${metadata.width}x${metadata.height}`
      : 'unknown'

    imageStats.push({
      index: ret.length,
      type: finalFormat === 'unknown' ? imageOptions.type : finalFormat,
      sizeMb: (finalImageBuffer.length / (1024 * 1024)).toFixed(3),
      dimensions
    })

    ret.push(
      segment.image(
        'base64://' + finalImageBuffer.toString('base64'),
        {
          name: getRenderedImageName(
            path,
            ret.length,
            finalFormat === 'unknown' ? imageOptions.type : finalFormat
          ),
          size: finalImageBuffer.length,
          width: metadata.width,
          height: metadata.height
        }
      )
    )
  }

  const statsText = imageStats.map((stat, i) => `  [${i + 1}] 类型: ${stat.type}, 大小: ${stat.sizeMb}MB, 尺寸: ${stat.dimensions}`).join('\n')
  logger.debug(`[Render] 图片处理完成，准备入队发送:\n共 ${imageStats.length} 张图片:\n${statsText}`)
  return ret
}

/**
 * 对已渲染的图片元素数组应用水印
 * 用于推送场景：渲染一次，按目标群逐个嵌入不同 bot 的水印
 */
export const applyWatermarkToImages = (
  images: ImageElement[],
  event: Message
): ImageElement[] => {
  if (Config.app.RemoveWatermark) return images

  const watermarkText = JSON.stringify({
    a: Date.now(),
    b: `Generated by karin-plugin-kkk v${Root.pluginVersion}, with source code open-sourced under the GPL-3.0 license`,
    c: `Sent by ${event?.bot?.account.selfId ?? 'unknown'}|${event?.bot?.account.name ?? 'unknown'}`
  })

  return images.map(img => {
    const base64Data = img.file.replace(/^base64:\/\//, '')
    const buffer = Buffer.from(base64Data, 'base64')
    const detectedFormat = detectImageBufferFormat(buffer)
    const normalized = applyWatermarkAndNormalizeImageBuffer(
      buffer,
      {
        type: detectedFormat === 'jpeg' ? 'jpeg' : 'png',
        quality: detectedFormat === 'jpeg' ? getConfiguredJpegQuality() : undefined,
        omitBackground: false
      },
      img.name ?? 'applyWatermarkToImages',
      watermarkText
    )
    const finalBuffer = normalized.buffer
    const format = normalized.format
    const metadata = getImageMetadata(finalBuffer)

    return segment.image('base64://' + finalBuffer.toString('base64'), {
      ...img,
      size: finalBuffer.length,
      width: metadata.width ?? img.width,
      height: metadata.height ?? img.height,
      name: img.name ?? `render.${getRenderedImageExt(format)}`
    })
  })
}
