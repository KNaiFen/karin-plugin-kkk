import { EventEmitter } from 'node:events'
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'

import { Window } from 'happy-dom'
import type { Message } from 'node-karin'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  launch: vi.fn(),
  fallback: vi.fn(),
  ssr: vi.fn(),
  debug: vi.fn(),
  warn: vi.fn()
}))

vi.mock('@snapka/puppeteer', () => ({ snapka: { launch: state.launch } }))
vi.mock('template/server', () => ({ default: state.ssr }))
vi.mock('node-karin', () => ({
  render: { render: state.fallback },
  logger: { warn: state.warn, debug: state.debug },
  karinPathHtml: 'unused',
  segment: { image: (file: string) => ({ type: 'image', file }) }
}))
vi.mock('@/module', () => ({
  Common: { useDarkTheme: () => false },
  Root: { pluginName: 'karin-plugin-kkk', pluginVersion: '1.0.0', pluginPath: 'unused' }
}))
vi.mock('@/module/utils/Config', () => ({
  Config: {
    app: { RemoveWatermark: true, RenderWaitTime: 60, multiPageRender: true, renderScale: 100 }
  }
}))
vi.mock('../src/module/utils/Render/plugins', () => ({
  createPosterPalettePlugin: vi.fn(),
  createQrCodePlugin: vi.fn()
}))

const runRender = async (multiPage = true) => {
  const { Render } = await import('../src/module/utils/Render')
  return Render({} as Message, 'other/help', undefined, { multiPage })
}

describe('DOM render paging and temporary HTML cleanup', () => {
  let workspace: string
  let htmlPath: string

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    vi.stubEnv('VITEST', 'false')
    state.fallback.mockImplementation(() => {
      throw new Error('Unexpected screenshot fallback: ' + state.warn.mock.calls.flat().join(' '))
    })
    workspace = await mkdtemp(path.join(tmpdir(), 'kkk-dom-render-'))
    htmlPath = path.join(workspace, 'render.html')
    await writeFile(htmlPath, '<div id="container">text</div>')
    state.ssr.mockResolvedValue({ success: true, htmlPath })
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(workspace, { recursive: true, force: true })
  })

  const createBrowser = (height: number, setup?: (window: Window, container: ReturnType<Window['document']['createElement']>) => void) => {
    const window = new Window()
    const document = window.document
    const container = document.createElement('div')
    container.id = 'container'
    container.style.cssText = 'width: 1000px; transform: scale(.5); transform-origin: top left; background-color: #171717; border-radius: 12px'
    document.body.append(container)
    setup?.(window, container)
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(new window.DOMRect(20, 35, 500, height))
    Object.defineProperties(window, { scrollX: { value: 100 }, scrollY: { value: 200 } })
    const badgeSelector = '#kkk-dom-page-badge'
    const capture = vi.fn(async ({ clip }: { clip: { x: number, y: number, width: number, height: number } }) => {
      await access(htmlPath)
      return Buffer.from('original:' + JSON.stringify(clip))
    })
    const badgeStates: Array<{
      element: unknown; text: string | null; outsideViewport: boolean; clipHeight: number
      padding: number; height: number; offset: number; transform: string; layoutWidth: string; hidden: string; radius: string
    } | null> = []
    const page = {
      setViewport: vi.fn(),
      goto: vi.fn(),
      waitForSelector: vi.fn(async () => undefined),
      evaluate: vi.fn(async (script: string) => {
        if (script.includes('containerRect')) expect(document.querySelector(badgeSelector)).toBeNull()
        if (script.includes('const rect = stage.getBoundingClientRect()')) {
          const stage = document.getElementById('kkk-page-stage')!
          const viewport = document.getElementById('kkk-page-viewport')!
          vi.spyOn(stage, 'getBoundingClientRect').mockImplementation(() => new window.DOMRect(
            20, 35, parseFloat(stage.style.width), parseFloat(viewport.style.height) + parseFloat(stage.style.paddingTop) + 48
          ))
        }
        return runInNewContext(script, {
          document,
          window,
          requestAnimationFrame: (callback: () => void) => callback(),
          setTimeout: () => undefined
        })
      }),
      screenshot: vi.fn(async (options: Parameters<typeof capture>[0]) => {
        const badge = document.querySelector<HTMLElement>(badgeSelector)
        const viewport = document.getElementById('kkk-page-viewport')
        const offset = document.getElementById('kkk-page-offset')
        const stage = document.getElementById('kkk-page-stage')
        badgeStates.push(badge ? {
          element: badge,
          text: badge.textContent,
          outsideViewport: badge.previousElementSibling === viewport && viewport?.contains(container) === true,
          height: parseFloat(viewport!.style.height),
          clipHeight: options.clip.height,
          offset: Number(offset!.style.transform.match(/\d+/)?.[0]),
          padding: parseFloat(stage!.style.paddingTop),
          transform: container.style.transform,
          layoutWidth: container.style.width,
          hidden: viewport!.style.overflow,
          radius: stage!.style.borderRadius
        } : null)
        return capture(options)
      }),
      close: vi.fn(async () => window.close())
    }
    const browser = Object.assign(new EventEmitter(), { newPage: vi.fn(async () => page) })
    return { browser, page, badgeStates, capture }
  }

  it('frames contiguous slices without covering or reflowing the content and returns the original screenshot bytes', async () => {
    const { browser, page, badgeStates, capture } = createBrowser(2500.2)
    state.launch.mockResolvedValue({ browser })

    const images = await runRender()

    expect(images).toHaveLength(3)
    expect(state.fallback).not.toHaveBeenCalled()
    let nextOffset = 0
    for (const [index, [options]] of page.screenshot.mock.calls.entries()) {
      const { clip } = options
      expect(clip.x).toBe(120)
      expect(clip.y).toBe(235)
      const padding = index === 0 ? 0 : 24
      expect(badgeStates[index]).toMatchObject({
        element: badgeStates[0]?.element,
        text: [index + 1, images.length].join(' / '),
        outsideViewport: true,
        offset: nextOffset,
        padding,
        transform: 'scale(.5)',
        layoutWidth: '1000px',
        hidden: 'hidden',
        radius: '28px'
      })
      expect(clip.height).toBe(badgeStates[index]!.height + padding + 48)
      nextOffset += badgeStates[index]!.height
      expect(badgeStates[index]?.element).toBe(badgeStates[0]?.element)
      expect(images[index].file).toBe('base64://' + (await capture.mock.results[index].value).toString('base64'))
    }
    expect(nextOffset).toBe(2501)
    expect(page.close).toHaveBeenCalledOnce()
    await expect(access(htmlPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('raises the page limit before screenshotting or trying the full-image fallback', async () => {
    const { browser, page } = createBrowser(220_001)
    state.launch.mockResolvedValue({ browser })
    const { DomPaginationLimitError } = await import('../src/module/utils/Render')
    await expect(runRender()).rejects.toBeInstanceOf(DomPaginationLimitError)
    expect(page.screenshot).not.toHaveBeenCalled()
    expect(state.fallback).not.toHaveBeenCalled()
    expect(page.close).toHaveBeenCalledOnce()
    await expect(access(htmlPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('excludes decorative descendants and collects visible overlapping text rectangles as line boxes', async () => {
    const { browser, page } = createBrowser(1800, (window, container) => {
      const { document } = window
      const element = (tag: string, top: number, width: number, height: number) => {
        const node = document.createElement(tag)
        vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(new window.DOMRect(20, 35 + top, width, height))
        return node
      }
      for (const kind of ['aria', 'attribute', 'negative', 'cover']) {
        const background = element('div', 0, 500, 1800)
        if (kind === 'aria') background.setAttribute('aria-hidden', 'true')
        if (kind === 'attribute') background.setAttribute('data-page-ignore', '')
        if (kind === 'negative') background.style.cssText = 'position: absolute; z-index: -1'
        if (kind === 'cover') background.style.cssText = 'position: fixed; pointer-events: none'
        const image = element('img', 8, 500, 900)
        Object.defineProperty(image, 'complete', { value: true })
        background.append(image)
        container.append(background)
      }
      const heading = element('h2', 140, 100, 25)
      heading.setAttribute('data-page-keep-with-next', '')
      const paragraph = element('p', 175, 480, 150)
      paragraph.append(document.createTextNode('a long paragraph'))
      container.append(heading, paragraph)
      const range = document.createRange()
      vi.spyOn(range, 'getClientRects').mockReturnValue([
        new window.DOMRect(20, 215, 80, 12),
        new window.DOMRect(100, 217, 42, 12),
        new window.DOMRect(20, 240, 100, 12)
      ] as unknown as ReturnType<typeof range.getClientRects>)
      vi.spyOn(document, 'createRange').mockReturnValue(range)
    })
    state.launch.mockResolvedValue({ browser })
    await runRender()
    const snapshot = await page.evaluate.mock.results[1].value
    expect(snapshot.blocks).toEqual([
      { top: 140, bottom: 165, avoidSplit: false, explicit: true, keepWithNext: true },
      { top: 175, bottom: 325, avoidSplit: false, explicit: false, keepWithNext: false }
    ])
    expect(snapshot.lineBoxes).toEqual([{ top: 180, bottom: 194 }, { top: 205, bottom: 217 }])
  })

  it('launches a fresh browser after disconnect and leaves single pages without a badge', async () => {
    const first = createBrowser(400)
    const second = createBrowser(400)
    state.launch.mockResolvedValueOnce({ browser: first.browser }).mockResolvedValueOnce({ browser: second.browser })

    await runRender()
    first.browser.emit('disconnected')
    await writeFile(htmlPath, '<div id="container">second</div>')
    await runRender()

    expect(state.launch).toHaveBeenCalledTimes(2)
    expect(first.badgeStates).toEqual([null])
    expect(second.badgeStates).toEqual([null])
    expect(second.page.close).toHaveBeenCalledOnce()
  })

  it('keeps the HTML until the fallback completes and cleans it even when the fallback rejects', async () => {
    const error = new Error('fallback failed')
    state.fallback.mockImplementation(async () => {
      await access(htmlPath)
      throw error
    })
    await expect(runRender(false)).rejects.toBe(error)
    await expect(access(htmlPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('logs a cleanup failure without replacing the fallback error', async () => {
    await rm(htmlPath)
    const directory = await mkdtemp(path.join(workspace, 'directory-'))
    state.ssr.mockResolvedValue({ success: true, htmlPath: directory })
    const error = new Error('primary render error')
    state.fallback.mockRejectedValue(error)

    await expect(runRender(false)).rejects.toBe(error)
    expect(state.debug).toHaveBeenCalledWith(expect.stringContaining('清理临时 HTML 失败'), expect.any(Error))
  })
})
