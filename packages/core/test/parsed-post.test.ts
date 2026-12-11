import { describe, expect, it, vi } from 'vitest'

import type { ParsedPost } from '../src/platform/parsedPost'
import {
  buildExternalPostCardFromParsedPost,
  buildParsedPostImageReplyElements,
  buildParsedPostInfoText,
  buildParsedPostVideoDownloadEntries,
  buildSummaryInputFromParsedPost
} from '../src/platform/parsedPostAdapters'
import { buildXExternalPostCard } from '../src/platform/x/summaryBlocks'
import type { XStatus } from '../src/platform/x/types'

vi.mock('@/module', () => ({
  Render: vi.fn(),
  replyRenderedImages: vi.fn()
}))

const createParsedPost = (overrides: Partial<ParsedPost> = {}): ParsedPost => ({
  platform: 'weibo',
  platformLabel: '微博',
  subtype: 'status',
  title: '默认标题',
  author: {
    name: '默认作者',
    avatar: 'https://example.com/avatar.jpg'
  },
  summary: '默认摘要',
  url: 'https://weibo.com/default',
  contentBlocks: [
    { type: 'text', text: '第一段文本' },
    { type: 'image', url: 'https://example.com/image-1.jpg', alt: '主图' },
    { type: 'html', html: '<p>第二段</p>', text: '第二段' },
    { type: 'video', url: 'https://example.com/video.mp4', title: '视频标题', cover: 'https://example.com/cover.jpg' }
  ],
  images: [
    { url: 'https://example.com/image-1.jpg', alt: '主图' }
  ],
  videos: [
    {
      url: 'https://example.com/video.mp4',
      title: '视频标题',
      cover: 'https://example.com/cover.jpg',
      backupUrls: ['https://example.com/video-backup.mp4'],
      headers: {
        Referer: 'https://weibo.com/default'
      }
    }
  ],
  primaryVideo: {
    url: 'https://example.com/video.mp4',
    title: '视频标题',
    cover: 'https://example.com/cover.jpg'
  },
  stats: [{ label: '点赞', value: '12' }],
  meta: [{ label: 'IP', value: '北京' }],
  raw: {
    accentColor: '#ff6a4d'
  },
  ...overrides
})

describe('parsed post adapters', () => {
  it('builds summary input from parsed post while preserving block order', () => {
    const input = buildSummaryInputFromParsedPost(createParsedPost(), '附带文案')

    expect(input).toMatchObject({
      platform: 'weibo',
      platformLabel: '微博',
      title: '默认标题',
      author: '默认作者',
      shareContext: '附带文案',
      stats: [{ label: '点赞', value: '12' }],
      meta: [{ label: 'IP', value: '北京' }]
    })
    expect(input.blocks).toEqual([
      { type: 'text', text: '第一段文本' },
      { type: 'image', url: 'https://example.com/image-1.jpg', alt: '主图' },
      { type: 'html', html: '<p>第二段</p>', text: '第二段' },
      { type: 'video', url: 'https://example.com/video.mp4', title: '视频标题', cover: 'https://example.com/cover.jpg' }
    ])
    expect(input.videos).toEqual([
      expect.objectContaining({
        type: 'video',
        url: 'https://example.com/video.mp4',
        backupUrls: ['https://example.com/video-backup.mp4']
      })
    ])
  })

  it('builds external post card and maps video blocks to cover images', () => {
    const card = buildExternalPostCardFromParsedPost(createParsedPost())

    expect(card).toMatchObject({
      platform: {
        key: 'weibo',
        label: '微博',
        accentColor: '#ff6a4d'
      },
      title: '默认标题',
      summary: '默认摘要',
      images: ['https://example.com/image-1.jpg']
    })
    expect(card.content).toEqual([
      { type: 'text', text: '第一段文本' },
      { type: 'image', url: 'https://example.com/image-1.jpg', alt: '主图' },
      { type: 'html', html: '<p>第二段</p>' },
      { type: 'image', url: 'https://example.com/cover.jpg', alt: '视频封面' }
    ])
  })

  it('preserves trusted github html blocks with images and tables', () => {
    const card = buildExternalPostCardFromParsedPost(createParsedPost({
      platform: 'github',
      platformLabel: 'GitHub',
      contentBlocks: [
        {
          type: 'html',
          html: '<div align="center"><img alt="Stars" src="https://img.shields.io/github/stars/example/repo"></div><table><tbody><tr><td>Codex</td><td>Agent</td></tr></tbody></table>'
        }
      ],
      raw: {
        accentColor: '#24292f',
        trustedRichTextPlatform: 'github'
      }
    }))

    expect(card.content).toEqual([
      {
        type: 'html',
        trusted: true,
        html: '<div><img src="https://img.shields.io/github/stars/example/repo" alt="Stars"></div><table><tbody><tr><td>Codex</td><td>Agent</td></tr></tbody></table>'
      }
    ])
  })

  it('normalizes URL attributes in both summary and card HTML without double escaping', () => {
    const post = createParsedPost({
      platform: 'github',
      contentBlocks: [{
        type: 'html',
        html: '<p><a href="//example.com/page?a=1&amp;b=2\\">详情</a><img src="//example.com/badge.svg\\"></p>'
      }],
      raw: { trustedRichTextPlatform: 'github' }
    })
    const html = '<p><a href="https://example.com/page?a=1&amp;b=2">详情</a><img src="https://example.com/badge.svg"></p>'

    expect(buildSummaryInputFromParsedPost(post).blocks).toEqual([{ type: 'html', html, text: '详情' }])
    expect(buildExternalPostCardFromParsedPost(post).content).toEqual([{ type: 'html', html, trusted: true }])
  })

  it.each(['引用', '转推'] as const)('keeps one complete plain text body for an X %s', relation => {
    const quotedText = '关联开始 ' + '长内容 '.repeat(130) + '\n最终段落 <b>纯文本</b>'
    const status: XStatus = {
      id: '1',
      text: '原帖正文',
      author: { name: '原帖作者', screenName: 'original' },
      images: [],
      sensitive: false,
      stats: {}
    }
    const nested = { ...status, id: '2', text: quotedText, author: { name: '关联作者', screenName: 'quoted' } }
    status[relation === '引用' ? 'quotedStatus' : 'retweetedStatus'] = nested
    const card = buildXExternalPostCard({ type: 'status', url: 'https://x.com/original/status/1', status })
    const [body, header, quote] = card.content!
    expect(body).toMatchObject({ type: 'text', text: status.text })
    expect(header).toMatchObject({ type: 'html', html: expect.stringContaining(relation + ' @quoted') })
    expect(quote).toEqual({ type: 'text', text: quotedText })
    const contentBlocks = card.content!.filter(block => block.type !== 'image')
    const post = createParsedPost({ platform: 'x', platformLabel: 'X', contentBlocks })
    const info = buildParsedPostInfoText(post)
    expect(info).toContain(quotedText)
    expect(info.match(/关联开始/g)).toHaveLength(1)
  })

  it('prefers replyImages in raw payload when building image reply elements', async () => {
    const elements = await buildParsedPostImageReplyElements(createParsedPost({
      raw: {
        replyImages: ['base64://image-a', 'base64://image-b']
      }
    }))

    expect(elements).toHaveLength(2)
    expect(elements[0]).toMatchObject({
      type: 'image',
      file: 'base64://image-a'
    })
    expect(elements[1]).toMatchObject({
      type: 'image',
      file: 'base64://image-b'
    })
  })

  it('builds downloadable video entries from parsed post videos', () => {
    const entries = buildParsedPostVideoDownloadEntries(createParsedPost({
      platform: 'tiktok',
      title: '跨世纪大型回旋镖'
    }))

    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      video: expect.objectContaining({
        url: 'https://example.com/video.mp4'
      }),
      options: {
        video_url: 'https://example.com/video.mp4',
        backupUrls: ['https://example.com/video-backup.mp4'],
        headers: {
          Referer: 'https://weibo.com/default'
        },
        title: {
          originTitle: '视频标题.mp4'
        }
      }
    })
    expect(entries[0]?.options.title.timestampTitle).toMatch(/^tiktok_\d+_0\.mp4$/)
  })
})
