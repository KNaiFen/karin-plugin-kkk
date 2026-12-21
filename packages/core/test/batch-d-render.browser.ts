import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { Message } from 'node-karin'
import { PNG } from 'pngjs'
import reactServerRender from 'template/server'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

import { getBrowserLaunchOptions } from '../src/module/utils/BrowserRuntime'
import { QRCodeScanner } from '../src/module/utils/QRCodeScanner'
import { Render } from '../src/module/utils/Render'
import { createQrCodePlugin } from '../src/module/utils/Render/plugins'
import { normalizeDouyinArticleContent } from '../src/platform/douyin/articleContent'
import { buildDouyinWorkResultFromHtmlWork, parseDouyinHtmlWork } from '../src/platform/douyin/html'

const state = vi.hoisted(() => ({
  outputDir: '',
  dark: false,
  warn: vi.fn(),
  launch: vi.fn<typeof import('@snapka/puppeteer')['snapka']['launch']>(),
  avatarRequest: vi.fn()
}))
vi.mock('@snapka/puppeteer', () => ({ snapka: { launch: state.launch } }))
vi.mock('node-karin', () => ({
  get karinPathHtml () { return state.outputDir },
  logger: { debug: vi.fn(), warn: state.warn, info: vi.fn(), error: vi.fn(), yellow: String },
  render: { render: () => { throw new Error('不应回退到 Karin 渲染: ' + state.warn.mock.calls.flat().join(' ')) } },
  segment: { image: (file: string) => ({ type: 'image', file }) }
}))
vi.mock('@/module', () => ({
  Common: { useDarkTheme: () => state.dark },
  Root: { pluginName: 'karin-plugin-kkk', pluginVersion: '4.0.63', pluginPath: process.cwd() }
}))
vi.mock('@/module/utils/Config', () => ({
  Config: { app: {
    RemoveWatermark: true, RenderWaitTime: 20, renderScale: 100, renderImageFormat: 'png',
    multiPageRender: true, multiPageTriggerAspectRatio: 1.4, multiPageMaxAspectRatio: 1.1
  } }
}))
vi.mock('@/module/utils/OutboundRequest', () => ({ executeSafeAxiosRequest: state.avatarRequest }))

type BrowserHandle = Awaited<ReturnType<typeof import('@snapka/puppeteer')['snapka']['launch']>>
let handle: BrowserHandle
const resources = { cssDir: resolve('lib'), imageDir: resolve('resources/image') }
const avatarPng = new PNG({ width: 64, height: 64 })
for (let i = 0; i < avatarPng.data.length; i += 4) avatarPng.data.set([251, 92, 69, 255], i)
const avatarBytes = PNG.sync.write(avatarPng)
const picture = 'data:image/png;base64,' + avatarBytes.toString('base64')

beforeAll(async () => {
  await access(resolve(resources.cssDir, 'karin-plugin-kkk.css'))
  state.outputDir = await mkdtemp(resolve(tmpdir(), 'kkk-batch-d-browser-'))
  const { snapka } = await vi.importActual<typeof import('@snapka/puppeteer')>('@snapka/puppeteer')
  const options = getBrowserLaunchOptions(30_000)
  expect(options.executablePath, '先安装 Chromium 或设置 KKK_CHROME_EXECUTABLE_PATH').toBeTruthy()
  handle = await snapka.launch({ ...options, download: { ...options.download, enable: false } })
  console.info('Chromium:', await handle.browser.version())
  state.launch.mockResolvedValue(handle)
  vi.stubEnv('VITEST', 'false')
})

afterAll(async () => {
  await handle?.browser.close()
  if (state.outputDir) await rm(state.outputDir, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

it.each([false, true])('浅/深主题（dark=%s）下，头像下载成功、缺失或失败的二维码截图均可解码', async dark => {
  const page = await handle.browser.newPage()
  try {
    await page.setViewport({ width: 1500, height: 1800, deviceScaleFactor: 1 })
    for (const kind of ['avatar', 'none', 'failed'] as const) {
      state.avatarRequest.mockReset()
      if (kind === 'avatar') {
        state.avatarRequest.mockResolvedValueOnce({ response: { status: 200, headers: { 'content-type': 'image/png' }, data: avatarBytes } })
      } else if (kind === 'failed') {
        state.avatarRequest.mockRejectedValueOnce(new Error('头像下载超时'))
      }
      const shareUrl = kind === 'avatar'
        ? 'https://www.douyin.com/note/7491234567890000001'
        : 'https://www.douyin.com/article/7491234567890000001'
      const result = await reactServerRender<'douyin'>({
        request: {
          templateType: 'douyin', templateName: 'comment', scale: 0.5, useDarkTheme: dark,
          data: {
            useDarkTheme: dark, Type: '图集', CommentLength: 0, Region: '',
            suggestWrod: [], Resolution: null, Author: '作者', share_url: shareUrl,
            AuthorAvatar: kind === 'none' ? '' : 'https://example.test/avatar.png',
            Statistics: { digg_count: 0, comment_count: 0, share_count: 0, collect_count: 0 },
            CreateTime: 0, CommentsData: []
          }
        },
        outputDir: state.outputDir, resourcePaths: resources, plugins: [createQrCodePlugin()]
      })
      expect(result.success, result.error).toBe(true)
      await page.goto(pathToFileURL(result.htmlPath).href)
      const qr = await page.waitForSelector('[data-qr-code]')
      if (!qr) throw new Error('SSR 没有生成二维码')
      expect(await page.$eval('#container', container => container.getAttribute('data-theme'))).toBe(dark ? 'dark' : 'light')
      expect(Boolean(await qr.$('[data-qr-avatar]'))).toBe(kind === 'avatar')
      expect(state.avatarRequest).toHaveBeenCalledTimes(kind === 'none' ? 0 : 1)
      if (kind === 'avatar') {
        expect(await qr.$eval('[data-qr-avatar]', img => (img as HTMLImageElement).naturalWidth)).toBe(64)
      }
      const screenshot = await qr.screenshot({ type: 'jpeg', quality: 95 })
      expect(await QRCodeScanner.scanFromBuffer(Buffer.from(screenshot))).toBe(shareUrl)
      console.info(`二维码 dark=${dark}, ${kind}: ${screenshot.byteLength} bytes, ${shareUrl}`)
    }
  } finally {
    await page.close()
  }
})

it('音乐海报在 Chromium 中按主题渲染双形态，带头像的音乐直链仍可扫码', async () => {
  const page = await handle.browser.newPage()
  try {
    await page.setViewport({ width: 1500, height: 2000, deviceScaleFactor: 1 })
    const shareUrl = 'https://www.douyin.com/aweme/v1/play/?video_id=v0200fg10000abcdefghijklmnop&ratio=default&line=0&media_type=audio&format=mp3'
    for (const hasProfile of [false, true]) {
      const result = await reactServerRender<'douyin'>({
        request: {
          templateType: 'douyin', templateName: 'musicinfo', scale: 0.5, useDarkTheme: hasProfile,
          data: {
            useDarkTheme: hasProfile, image_url: picture, desc: '音乐海报', music_id: '123', create_time: '2026-12-15',
            username: '曲库作者', duration: 76, user_count: '42', is_pgc: true, has_author_profile: hasProfile,
            ...(hasProfile ? { avater_url: picture, fans: 0, cover_color_hsv: { h: 240, s: 0.5, v: 0.5 } } : {}),
            share_url: hasProfile ? shareUrl : ''
          }
        },
        outputDir: state.outputDir, resourcePaths: resources, plugins: [createQrCodePlugin()]
      })
      expect(result.success, result.error).toBe(true)
      await page.goto(pathToFileURL(result.htmlPath).href)
      const poster = await page.$eval('#container', el => ({
        gradient: getComputedStyle(el.firstElementChild!).backgroundImage,
        theme: el.getAttribute('data-theme'),
        title: el.querySelector('h1')?.textContent,
        hasProfile: el.textContent?.includes('粉丝: 0'),
        cover: el.querySelector<HTMLImageElement>('img[alt="音乐封面"]')?.naturalWidth
      }))
      expect(poster).toMatchObject({ theme: hasProfile ? 'dark' : 'light', title: '音乐海报', hasProfile, cover: 64 })
      expect(poster.gradient).toContain('linear-gradient')
      const qr = await page.$('[data-qr-code]')
      expect(Boolean(qr)).toBe(hasProfile)
      if (qr) {
        const jpeg = await qr.screenshot({ type: 'jpeg', quality: 95 })
        expect(await QRCodeScanner.scanFromBuffer(Buffer.from(jpeg))).toBe(shareUrl)
      }
    }
    console.info('音乐海报：浅色无账号、深色有账号及带头像直链扫码均通过')
  } finally {
    await page.close()
  }
})

it('真实 Chromium 长文截图不断开文本行、独占行 Emoji 或文章封面', async () => {
  const page = await handle.browser.newPage()
  const newPage = vi.spyOn(handle.browser, 'newPage').mockResolvedValueOnce(page)
  const originalScreenshot = page.screenshot.bind(page)
  const cuts: Array<{ splitText: number; splitImages: Array<string | null>; imageCount: number }> = []
  const screenshot = vi.spyOn(page, 'screenshot').mockImplementation(async options => {
    const observed = await page.evaluate(() => {
      const container = document.querySelector('#container')!
      const viewport = document.querySelector('#kkk-page-viewport')!.getBoundingClientRect()
      const visible = (box: DOMRect) => box.top < viewport.bottom - 1 && box.bottom > viewport.top + 1
      const split = (box: DOMRect) => visible(box) && (box.top < viewport.top - 1 || box.bottom > viewport.bottom + 1)
      const images = Array.from(container.querySelectorAll('img[data-apple-emoji], img[alt="文章封面"]'))
      const splitImages = images.filter(img => split(img.getBoundingClientRect())).map(img => img.getAttribute('alt'))
      const range = document.createRange()
      let splitText = 0
      for (const paragraph of container.querySelectorAll('p[data-page-block]')) {
        const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim()) continue
          range.selectNodeContents(node)
          for (const rect of range.getClientRects()) if (split(rect)) splitText++
        }
      }
      return { splitText, splitImages, imageCount: images.length }
    })
    cuts.push(observed)
    return await originalScreenshot(options)
  })
  state.dark = true
  try {
    const result = await Render({} as Message, 'douyin/article-work', {
      title: '分页验证', cover_url: picture, images: [],
      markdown: '开篇\n\n' + Array.from({ length: 80 }, (_, i) => i < 55
        ? '😀'
        : `连续正文第 ${i} 行 ${'文字覆盖行宽并触发折行。'.repeat(5)}`).join('  \n') + '\n\n' + '段末❤'.repeat(25),
      read_time: 2, dianzan: '0', pinglun: '0', shouchang: '0', share: '0', create_time: '2026-12-15',
      avater_url: picture, username: '作者', 抖音号: '123', 获赞: '0', 关注: '0', 粉丝: '0', share_url: ''
    })
    expect(result.length).toBeGreaterThan(2)
    expect(cuts).toHaveLength(result.length)
    for (const cut of cuts) expect(cut).toEqual({ splitText: 0, splitImages: [], imageCount: 81 })
    console.info(`文章分页：${cuts.length} 页，无切字或切图`)
  } finally {
    screenshot.mockRestore()
    newPage.mockRestore()
  }
})

it('在 Chromium 显示分享页回退文章的高清正文图和阅读时长', async () => {
  const markdownUrl = 'https://example.test/thumbnail.png'
  const item = {
    aweme_id: '7720176174617365786',
    aweme_type: 163,
    article_info: {
      article_title: '文章回退验证',
      article_content: JSON.stringify({ markdown: '正文\n\n![图片描述](' + markdownUrl + ' width=64 height=64)' }),
      fe_data: JSON.stringify({
        image_list: [{ high_image_url: picture, origin_image_url: picture, markdown_url: markdownUrl }],
        read_time: 3,
        head_poster_list: { url_list: [picture] }
      })
    }
  }
  const loaderData = { 'article_(id)/page': { aweme_detail: item } }
  const work = parseDouyinHtmlWork('<script>window._ROUTER_DATA = ' + JSON.stringify({ loaderData }) + '</script>')
  const article = normalizeDouyinArticleContent(buildDouyinWorkResultFromHtmlWork(work).data.aweme_detail)
  const result = await reactServerRender<'douyin'>({
    request: {
      templateType: 'douyin', templateName: 'article-work', scale: 0.5,
      data: {
        title: article.title, markdown: article.markdownOrText, images: article.images, cover_url: article.coverUrl,
        read_time: article.readTime, dianzan: '0', pinglun: '0', shouchang: '0', share: '0', create_time: '2026-12-21',
        avater_url: picture, username: '作者', 抖音号: '123', 获赞: '0', 关注: '0', 粉丝: '0', share_url: ''
      }
    },
    outputDir: state.outputDir, resourcePaths: resources
  })
  expect(result.success, result.error).toBe(true)
  const page = await handle.browser.newPage()
  try {
    await page.goto(pathToFileURL(result.htmlPath).href)
    const image = await page.waitForSelector('img[alt="图片描述"]')
    if (!image) throw new Error('文章正文图未渲染')
    expect(await image.evaluate(img => ({ src: img.getAttribute('src'), width: img.naturalWidth })))
      .toEqual({ src: picture, width: 64 })
    expect(await page.$eval('#container', el => el.textContent)).toContain('阅读 3 分钟')
    expect((await image.screenshot({ type: 'png' })).byteLength).toBeGreaterThan(0)
  } finally {
    await page.close()
  }
})
