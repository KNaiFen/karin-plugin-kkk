import type { ExternalPostCardProps } from '@kkk/template-contracts'
import { Window } from 'happy-dom'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { ExternalPostCard } from '../../template/src/components/platforms/other/ExternalPost'
import { logSummaryProgress } from '../src/module/summaryParse/progress'

const state = vi.hoisted(() => ({
  render: vi.fn(async () => []),
  mark: vi.fn()
}))

vi.mock('node-karin', () => ({
  default: { command: (_reg: RegExp, handler: unknown) => handler },
  logger: { mark: state.mark }
}))
vi.mock('@/module', () => ({
  Render: state.render,
  replyRenderedImages: vi.fn()
}))
vi.mock('@/module/utils/Config', () => ({
  Config: {
    douyin: { switch: false, push: { permission: 'all' } },
    bilibili: { switch: false, push: { permission: 'all' } },
    wechat: { switch: true },
    github: { switch: true }
  }
}))
vi.mock('@/module/utils/ErrorHandler', () => ({ wrapWithErrorHandler: (handler: unknown) => handler }))
vi.mock('@/module/utils/master', () => ({ getNonConsoleMasters: () => [] }))

const platforms = [
  { key: 'wechat', label: '微信公众号', abbreviation: 'WX', accentColor: '#07c160' },
  { key: 'github', label: 'GitHub', abbreviation: 'GH', accentColor: '#24292f' }
] as const

const renderPost = (data: Partial<ExternalPostCardProps['data']> = {}) => {
  const window = new Window()
  const { document } = window
  document.body.innerHTML = renderToStaticMarkup(createElement(ExternalPostCard, {
    data: {
      platform: platforms[1],
      title: '内容标题',
      author: { name: '示例作者' },
      summary: '正文',
      url: 'https://example.com/post',
      images: [],
      stats: [],
      meta: [],
      ...data
    }
  }))
  return window
}

describe('External post platform metadata', () => {
  it('shows enabled WeChat and GitHub platforms in the help menu', async () => {
    const { help } = await import('../src/apps/help')
    await (help as unknown as (event: object) => Promise<boolean>)({})
    expect(state.render).toHaveBeenCalledWith(expect.anything(), 'other/help', expect.objectContaining({
      list: expect.arrayContaining([
        { title: '自动识别分享链接进行解析', description: expect.stringContaining('「微信公众号」') },
        { title: '自动识别分享链接进行解析', description: expect.stringContaining('「GitHub」') }
      ])
    }))
  })

  it.each(platforms)('renders and logs the configured display name for $key', ({ key, label, abbreviation, accentColor }) => {
    const { document } = renderPost({ platform: { key, label, accentColor } })
    const badge = document.querySelector('header .rounded-xl')!
    expect(badge.textContent).toBe(abbreviation)
    expect(badge.getAttribute('style')).toBe('background-color:' + accentColor)
    expect(badge.nextElementSibling?.textContent).toBe(label)

    logSummaryProgress({ scope: 'link', stage: '开始解析', taskId: 'metadata-test', platform: key })
    expect(state.mark).toHaveBeenLastCalledWith(expect.stringContaining('[' + label + ']'))
  })
})

describe('ExternalPostCard SSR layout', () => {
  it('renders one complete header and leaves page numbering to the renderer', () => {
    const { document } = renderPost({ pagination: { pageIndex: 2, pageCount: 3 } })
    const headers = document.querySelectorAll('#container header')
    expect(headers).toHaveLength(1)
    expect(headers[0].hasAttribute('data-page-avoid-split')).toBe(true)
    expect(headers[0].querySelector('h1[data-page-block]')?.textContent).toBe('内容标题')
    expect(headers[0].textContent).toContain('example.com')
    expect(headers[0].textContent).toContain('示例作者')
    expect(document.body.textContent).not.toMatch(/内容来源|正文内容|第\s*2\s*\/\s*3\s*页/)
  })

  it('renders 240 nonempty blocks and counts omitted blocks without repeating their images', () => {
    const hiddenImage = 'https://example.com/hidden.png'
    const { document } = renderPost({
      content: [
        { type: 'text', text: ' ' },
        ...Array.from({ length: 240 }, (_, index) => ({ type: 'text' as const, text: '内容 ' + (index + 1) })),
        { type: 'image', url: hiddenImage + '#正文' },
        { type: 'text', text: '未展开的段落' }
      ],
      images: [hiddenImage]
    })
    const paragraphs = document.querySelectorAll('p.external-post-text[data-page-block]')
    expect(paragraphs).toHaveLength(240)
    expect(paragraphs[239].textContent).toBe('内容 240')
    expect(document.querySelector('p[data-page-avoid-split]')?.textContent).toContain('还有 2 段内容未在卡片中展开，请打开原链接查看完整内容')
    expect(document.querySelector('main')?.textContent).not.toContain('未展开的段落')
    expect(document.querySelectorAll('main figure img')).toHaveLength(0)
  })

  it('renders separated paragraphs for both text blocks and a fallback summary', () => {
    const content = '第一段\r\n同段换行\r\n  \r\n\r\n第二段\n\n'
    const cases = [renderPost({ content: [{ type: 'text', text: content }] }), renderPost({ summary: content })]
    for (const { document } of cases) {
      const paragraphs = document.querySelectorAll('p.external-post-text[data-page-block].whitespace-pre-wrap')
      expect(Array.from(paragraphs, paragraph => paragraph.textContent?.replaceAll('\r\n', '\n')))
        .toEqual(['第一段\n同段换行', '第二段'])
    }
  })

  it('keeps GitHub badges inline and only puts uncovered unique images in the gallery', () => {
    const badge = 'https://example.com/badge.svg?x=1&y=2'
    const photo = 'https://example.com/portrait.png'
    const window = renderPost({
      content: [{ type: 'html', html: '<p><a href="https://example.com"><img src="https://example.com/badge.svg?x=1&amp;y=2#inline" alt="徽章"></a></p>' }],
      images: [badge, photo, photo + '#重复']
    })
    const { document } = window
    const link = document.querySelector('.external-post-richtext a')!
    const badgeImage = link.querySelector('img')!
    expect(badgeImage.getAttribute('src')).toBe(badge + '#inline')
    expect(window.getComputedStyle(badgeImage).display).toBe('inline-block')
    expect(window.getComputedStyle(badgeImage).verticalAlign).toBe('middle')
    expect(window.getComputedStyle(link).color).toMatch(/^(#0969da|rgb\(9,\s*105,\s*218\))$/)
    expect(window.getComputedStyle(document.getElementById('container')!).backgroundColor).toMatch(/^(#ffffff|rgb\(255,\s*255,\s*255\))$/)
    const gallery = document.querySelector('main section')!
    expect(gallery.querySelector('h2[data-page-keep-with-next]')?.textContent).toContain('图片内容')
    expect(Array.from(gallery.querySelectorAll('figure[data-page-avoid-split] img'), img => img.getAttribute('src'))).toEqual([photo])
    expect(gallery.querySelector('img')?.classList.contains('h-auto')).toBe(true)
  })

  it('limits the fallback gallery to nine tiles and reports the remaining count', () => {
    const { document } = renderPost({ images: Array.from({ length: 11 }, (_, index) => 'https://example.com/' + index + '.png') })
    const tiles = document.querySelectorAll('main section figure[data-page-avoid-split]')
    expect(tiles).toHaveLength(9)
    expect(tiles[8].textContent).toBe('+2')
  })

  it('keeps Tieba stickers compact and ordinary body images at full width', () => {
    const { document } = renderPost({
      platform: { key: 'tieba', label: '贴吧', accentColor: '#3377ff' },
      content: [
        { type: 'image', url: 'https://emoji.awkchan.top/assets/tieba/1.webp', alt: '滑稽' },
        { type: 'image', url: 'https://example.com/sticker.webp', alt: '表情' },
        { type: 'image', url: 'https://example.com/photo.png', alt: '普通照片' }
      ]
    })
    const images = document.querySelectorAll('figure[data-page-avoid-split] img')
    expect(images).toHaveLength(3)
    for (const image of [images[0], images[1]]) {
      expect(image.classList.contains('max-w-[200px]')).toBe(true)
      expect(image.classList.contains('w-auto')).toBe(true)
      expect(image.parentElement?.classList.contains('w-full')).toBe(false)
    }
    expect(images[2].classList.contains('w-full')).toBe(true)
    expect(images[2].classList.contains('h-auto')).toBe(true)
  })
})
