import type { ImageElement, Message } from 'node-karin'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cleanDouyinArticleTextChunk,
  collectDouyinArticleOriginalImages,
  deliverDouyinMixedTextReply,
  parseDouyinArticleMarkdownBlocks,
  resolveArticleInlineImageCandidates,
  splitTextIntoParagraphChunks
} from '../src/platform/douyin/textReply'

const state = vi.hoisted(() => ({
  fetchDouyinOneWork: vi.fn(),
  render: vi.fn(async () => [{ type: 'image', file: 'rendered-card' }]),
  resolveDouyinImageForRender: vi.fn(async (candidates: readonly (string | null | undefined)[]) =>
    candidates.find((url): url is string => typeof url === 'string' && url.trim().length > 0)
  ),
  processImageUrl: vi.fn(async (url: string) => url),
  config: {
    app: {
      parseTip: false,
      removeCache: true,
      fakeForward: false,
      livePhotoMode: 'livephoto_only',
      livePhotoTip: false
    },
    upload: {
      usefilelimit: false,
      filelimit: 100,
      compress: false,
      videoSendMode: 'file',
      imageSendMode: 'file',
      compressPreset: 'cpu',
      compressCustomArgs: ''
    },
    cookies: { douyin: '' },
    douyin: {
      switch: true,
      shareCommandParse: false,
      plainTitleReply: { switch: false, types: ['video', 'image', 'article', 'live'] },
      loginPerm: 'master',
      video: {
        sendContent: ['video'],
        infoMode: 'image',
        textFields: ['cover', 'title', 'author', 'stats'],
        longTitleFullText: false,
        longTitleThreshold: 25,
        quality: '4k',
        maxAutoSize: 50,
        danmaku: { burn: false, area: 0.5, fontSize: 'medium', opacity: 70, verticalMode: 'off', codec: 'h265' }
      },
      gallery: {
        sendContent: ['info', 'images'] as Array<'info' | 'images' | 'bgm' | 'comment'>,
        infoMode: 'text' as 'image' | 'text',
        textFields: ['cover', 'title', 'author', 'stats'] as Array<'cover' | 'title' | 'author' | 'stats'>,
        longTitleFullText: false,
        longTitleThreshold: 25,
        liveImageMergeMode: 'continuous' as 'continuous' | 'independent'
      },
      article: {
        sendContent: ['content', 'images'] as Array<'content' | 'images' | 'comment'>,
        infoMode: 'text' as 'image' | 'text',
        textFields: ['cover', 'title', 'author', 'stats'] as Array<'cover' | 'title' | 'author' | 'stats'>
      },
      live: { sendContent: ['info'], quality: 'auto', recordSeconds: 10 },
      mix: { mode: 'select' },
      music: { sendContent: ['info', 'audio'] },
      user: { enable: true },
      textForward: { maxImages: 3, maxChars: 300 },
      comment: { limit: 5, subLimit: 5, collectImages: true }
    }
  }
}))

vi.mock('node-karin', () => ({
  default: {},
  common: {
    makeForward: vi.fn((nodes: unknown[], id: string, name: string) => nodes.map(node => ({ id, name, content: node })))
  },
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), mark: vi.fn(), warn: vi.fn(), yellow: String, green: String },
  Message: class {},
  mkdirSync: vi.fn(),
  segment: {
    image: vi.fn((file: string) => ({ type: 'image', file })),
    text: vi.fn((text: string) => ({ type: 'text', text })),
    record: vi.fn((file: string) => ({ type: 'record', file })),
    video: vi.fn((file: string) => ({ type: 'video', file }))
  }
}))

vi.mock('@/module', () => ({ baseHeaders: {} }))
vi.mock('@/module/utils/Config', () => ({ Config: state.config }))
vi.mock('@/module/utils/amagiClient', () => ({
  amagiClient: {},
  runWithoutGuestCookieRecovery: <T>(fn: () => Promise<T>) => fn()
}))
vi.mock('@/module/utils', () => ({
  Base: class {
    headers = {}
    amagi = {
      douyin: {
        fetcher: {
          fetchUserProfile: vi.fn(async () => ({ success: false })),
          fetchWorkComments: vi.fn(async () => ({ data: { comments: [] } })),
          fetchEmojiList: vi.fn(async () => ({ data: { emoji_list: [] } }))
        }
      }
    }
  },
  baseHeaders: {},
  buildGoogleMotionPhoto: vi.fn(),
  Common: { tempDri: { images: '/tmp/', video: '/tmp/' }, removeFile: vi.fn() },
  Count: (value: unknown) => String(value),
  createPlainVideoTitleContext: vi.fn(() => ({ enabled: false, platformLabel: '抖音', types: [], sent: false })),
  downloadFile: vi.fn(),
  downloadVideo: vi.fn(),
  fileInfo: class {},
  loopVideoWithTransition: vi.fn(),
  Networks: class { async getData () { return Buffer.from('img') } },
  processImageUrl: (...args: unknown[]) => state.processImageUrl(...args as [string]),
  recordFailureTraceStep: vi.fn(),
  Render: (...args: unknown[]) => state.render(...args),
  replyPlainVideoTitle: vi.fn(),
  replyRenderedImages: vi.fn(async (event: Message, images: ImageElement[]) => { await event.reply(images); return true }),
  uploadFile: vi.fn()
}))
vi.mock('@/module/utils/LongTaskCompletionNotify', () => ({
  replyAndRecordLongTaskCompletionAnchor: async (event: Message, payload: unknown) => await event.reply(payload as any),
  sendForwardAndRecordLongTaskCompletionAnchor: async (event: Message, nodes: unknown, options: unknown) =>
    await event.bot.sendForwardMsg(event.contact, nodes as any, options as any)
}))
vi.mock('@/platform/resolveParsedPost', () => ({
  resolveDouyinParsedPostFromWorkData: vi.fn(async (url: string, workData: any) => {
    const aweme = workData.data.aweme_detail
    const isArticle = aweme.aweme_type === 163
    return {
      platform: 'douyin',
      platformLabel: '抖音',
      subtype: isArticle ? 'article' : 'image',
      title: aweme.article_info?.article_title ?? aweme.preview_title ?? aweme.desc ?? '',
      author: { name: aweme.author?.nickname ?? '' },
      summary: aweme.desc ?? '',
      url,
      contentBlocks: [],
      images: [],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    }
  })
}))
vi.mock('@/platform/douyin/oneWork', () => ({
  fetchDouyinOneWork: (...args: unknown[]) => state.fetchDouyinOneWork(...args)
}))
vi.mock('@/platform/douyin/image', async importOriginal => ({
  ...await importOriginal<typeof import('../src/platform/douyin/image')>(),
  resolveDouyinImageForRender: (...args: unknown[]) => state.resolveDouyinImageForRender(...args as [readonly (string | null | undefined)[]])
}))
vi.mock('@/platform/douyin/comments', () => ({ douyinComments: vi.fn() }))
vi.mock('@/platform/douyin/danmaku', () => ({ burnDouyinDanmaku: vi.fn() }))

const { DouYin } = await import('../src/platform/douyin/douyin')

const createEvent = () => {
  const reply = vi.fn(async () => ({ messageId: 'reply-1' }))
  const sendForwardMsg = vi.fn(async () => ({ messageId: 'forward-1' }))
  const event = {
    messageId: 'msg-1',
    isGroup: true,
    contact: { scene: 'group', peer: 'group-1' },
    sender: { userId: 'user-1', nick: '测试用户' },
    bot: {
      account: { selfId: 'bot-1', name: '测试机器人' },
      adapter: { name: 'onebot' },
      sendForwardMsg
    },
    reply
  } as unknown as Message
  return { event, reply, sendForwardMsg }
}

const createArticleWork = (overrides: {
  title?: string
  markdown?: string
  coverUrl?: string
  images?: Array<{ markdown_url: string; high_image_url: string; origin_image_url?: string }>
  readTime?: number
}) => {
  const title = overrides.title ?? '示例文章标题'
  const markdown = overrides.markdown ?? '正文第一段'
  const feData = {
    read_time: overrides.readTime ?? 3,
    head_poster_list: overrides.coverUrl ? { url_list: [overrides.coverUrl] } : undefined,
    image_list: (overrides.images ?? []).map(img => ({
      markdown_url: img.markdown_url,
      high_image_url: img.high_image_url,
      origin_image_url: img.origin_image_url ?? img.high_image_url
    }))
  }
  const aweme = {
    aweme_id: '7720176174617365786',
    aweme_type: 163,
    desc: title,
    preview_title: title,
    share_url: 'https://www.douyin.com/article/7720176174617365786',
    create_time: 1710000000,
    author: { nickname: '卢诗翰', sec_uid: 'sec-1', avatar_thumb: { url_list: ['https://example.com/avatar.jpg'] } },
    statistics: { digg_count: 100, comment_count: 20, collect_count: 30, share_count: 40, recommend_count: 5 },
    article_info: {
      article_title: title,
      article_content: JSON.stringify({ markdown, read_time: overrides.readTime ?? 3 }),
      fe_data: JSON.stringify(feData)
    },
    video: { bit_rate: [] }
  }
  return {
    htmlWork: { awemeId: aweme.aweme_id, subtype: 'article' },
    workData: { data: { aweme_detail: aweme } },
    source: 'browser-html',
    enrichment: null
  }
}

const createGalleryWork = (desc: string, imageUrls: string[]) => {
  const aweme = {
    aweme_id: '7720176174617365999',
    aweme_type: 68,
    desc,
    preview_title: desc,
    share_url: 'https://www.douyin.com/note/7720176174617365999',
    create_time: 1710000000,
    is_slides: false,
    author: { nickname: '图集作者', sec_uid: 'sec-2', avatar_thumb: { url_list: ['https://example.com/avatar2.jpg'] } },
    statistics: { digg_count: 12, comment_count: 3, collect_count: 4, share_count: 5, recommend_count: 0 },
    images: imageUrls.map(url => ({ clip_type: 2, url_list: [url] })),
    video: { bit_rate: [] }
  }
  return {
    htmlWork: { awemeId: aweme.aweme_id, subtype: 'image' },
    workData: { data: { aweme_detail: aweme } },
    source: 'html',
    enrichment: null
  }
}

describe('douyin text-mode helpers', () => {
  it('cleans Douyin article markdown syntax and preserves inline image order with width/height attributes', () => {
    const md = [
      '# 一级标题',
      '',
      '第一段含 **加粗文字** 和 [链接说明](https://example.com/ref)。',
      ' \u00a0 ',
      '![图片描述](https://cdn.example.com/md-1.jpg?sig=1 width=868 height=260)',
      '',
      '> 引用段落',
      '![图二](https://cdn.example.com/md-2.jpg width=900 height=600)',
      '结尾文字'
    ].join('\n')

    const blocks = parseDouyinArticleMarkdownBlocks(md)
    expect(blocks).toEqual([
      { type: 'text', text: '一级标题\n\n第一段含 加粗文字 和 链接说明（https://example.com/ref）。' },
      { type: 'image', markdownUrl: 'https://cdn.example.com/md-1.jpg?sig=1', alt: '图片描述' },
      { type: 'text', text: '▎ 引用段落' },
      { type: 'image', markdownUrl: 'https://cdn.example.com/md-2.jpg', alt: '图二' },
      { type: 'text', text: '结尾文字' }
    ])
    expect(cleanDouyinArticleTextChunk('a\n\n \n\n\u3000\n\nb')).toBe('a\n\nb')
  })

  it('maps markdown image URLs to high-res candidates and deduplicates article original images', () => {
    const images = [
      {
        markdown_url: 'https://cdn.example.com/md-1.jpg',
        high_image_url: 'https://cdn.example.com/hi-1.jpg',
        origin_image_url: 'https://cdn.example.com/orig-1.jpg',
        ai_high_image_url: ''
      },
      {
        markdown_url: 'https://cdn.example.com/md-2.jpg',
        high_image_url: 'https://cdn.example.com/hi-2.jpg',
        origin_image_url: 'https://cdn.example.com/orig-2.jpg',
        ai_high_image_url: ''
      }
    ]

    expect(resolveArticleInlineImageCandidates('https://cdn.example.com/md-1.jpg', images)).toEqual([
      'https://cdn.example.com/hi-1.jpg',
      'https://cdn.example.com/orig-1.jpg',
      'https://cdn.example.com/md-1.jpg'
    ])

    const collected = collectDouyinArticleOriginalImages({
      title: '测试',
      coverUrl: 'https://cdn.example.com/cover.jpg',
      markdownOrText: '![a](https://cdn.example.com/md-1.jpg width=100 height=100)\n![b](https://cdn.example.com/md-2.jpg)',
      images,
      readTime: 2
    })
    expect(collected.map(item => item.url)).toEqual([
      'https://cdn.example.com/cover.jpg',
      'https://cdn.example.com/hi-1.jpg',
      'https://cdn.example.com/hi-2.jpg'
    ])
  })

  it('splits long text along paragraph boundaries and falls back to direct delivery when forward fails', async () => {
    const chunks = splitTextIntoParagraphChunks(`${'第一段。'.repeat(120)}\n\n${'第二段。'.repeat(120)}`, 500)
    expect(chunks.length).toBe(2)

    const sendDirect = vi.fn(async () => undefined)
    const sendForward = vi.fn(async () => { throw new Error('forward blocked') })
    const result = await deliverDouyinMixedTextReply({
      headerText: '标题',
      bodyBlocks: [{ type: 'text', text: '长'.repeat(400) }],
      thresholds: { maxImages: 3, maxChars: 100 },
      source: '抖音文章',
      prompt: '标题',
      sendDirect,
      sendForward
    })

    expect(sendForward).toHaveBeenCalledTimes(1)
    expect(sendDirect).toHaveBeenCalledTimes(1)
    expect(result.mode).toBe('direct')
  })
})

describe('douyin article & gallery mixed text mode and image-mode original resend', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.config.douyin.article = {
      sendContent: ['content', 'images'],
      infoMode: 'text',
      textFields: ['cover', 'title', 'author', 'stats']
    }
    state.config.douyin.gallery = {
      sendContent: ['info', 'images'],
      infoMode: 'text',
      textFields: ['cover', 'title', 'author', 'stats'],
      longTitleFullText: false,
      longTitleThreshold: 25,
      liveImageMergeMode: 'continuous'
    }
    state.config.douyin.textForward = { maxImages: 3, maxChars: 300 }
  })

  it('sends short article inline text+images directly with real image segments instead of markdown URLs', async () => {
    state.fetchDouyinOneWork.mockResolvedValueOnce(createArticleWork({
      title: '短文章',
      coverUrl: 'https://cdn.example.com/cover.jpg',
      markdown: '第一段 **重点**\n\n![图片描述](https://cdn.example.com/md-1.jpg width=800 height=600)\n\n第二段结束',
      images: [{ markdown_url: 'https://cdn.example.com/md-1.jpg', high_image_url: 'https://cdn.example.com/hi-1.jpg' }]
    }))

    const { event, reply, sendForwardMsg } = createEvent()
    await new DouYin(event, { type: 'one_work', aweme_id: '7720176174617365786' }).DouyinHandler({
      type: 'one_work', aweme_id: '7720176174617365786'
    })

    expect(sendForwardMsg).not.toHaveBeenCalled()
    expect(reply).toHaveBeenCalledTimes(1)
    const sent = reply.mock.calls[0][0] as Array<{ type: string; text?: string; file?: string }>
    expect(sent.filter(item => item.type === 'image').map(item => item.file)).toEqual([
      'https://cdn.example.com/cover.jpg',
      'https://cdn.example.com/hi-1.jpg'
    ])
    const combinedText = sent.filter(item => item.type === 'text').map(item => item.text).join('\n')
    expect(combinedText).toContain('标题: 短文章')
    expect(combinedText).toContain('第一段 重点')
    expect(combinedText).toContain('第二段结束')
    expect(combinedText).not.toContain('![图片描述]')
    expect(combinedText).not.toContain('width=800')
    expect(combinedText).not.toContain('**重点**')
  })

  it('bundles long or multi-image article text mode into a forward message with interleaved text and image nodes', async () => {
    const longParagraph = '这是一段足够长的文章正文，用来触发防刷屏自动合并转发。'.repeat(18)
    state.fetchDouyinOneWork.mockResolvedValueOnce(createArticleWork({
      title: '长文章测试',
      coverUrl: 'https://cdn.example.com/cover.jpg',
      markdown: [
        longParagraph,
        '![图片描述](https://cdn.example.com/md-1.jpg width=868 height=260)',
        '中间过渡段落',
        '![图片描述](https://cdn.example.com/md-2.jpg width=886 height=659)',
        '结尾总结段落'
      ].join('\n\n'),
      images: [
        { markdown_url: 'https://cdn.example.com/md-1.jpg', high_image_url: 'https://cdn.example.com/hi-1.jpg' },
        { markdown_url: 'https://cdn.example.com/md-2.jpg', high_image_url: 'https://cdn.example.com/hi-2.jpg' }
      ]
    }))

    const { event, reply, sendForwardMsg } = createEvent()
    await new DouYin(event, { type: 'one_work', aweme_id: '7720176174617365786' }).DouyinHandler({
      type: 'one_work', aweme_id: '7720176174617365786'
    })

    expect(reply).not.toHaveBeenCalled()
    expect(sendForwardMsg).toHaveBeenCalledTimes(1)
    const nodes = sendForwardMsg.mock.calls[0][1] as Array<{ content: Array<{ type: string; file?: string; text?: string }> }>
    const allElements = nodes.flatMap(node => node.content)
    expect(allElements.filter(item => item.type === 'image').map(item => item.file)).toEqual([
      'https://cdn.example.com/cover.jpg',
      'https://cdn.example.com/hi-1.jpg',
      'https://cdn.example.com/hi-2.jpg'
    ])
    const allText = allElements.filter(item => item.type === 'text').map(item => item.text).join('\n')
    expect(allText).toContain('标题: 长文章测试')
    expect(allText).toContain('中间过渡段落')
    expect(allText).not.toContain('![图片描述]')
  })

  it('resends deduplicated original images in article image mode when article.sendContent includes images', async () => {
    state.config.douyin.article = {
      sendContent: ['content', 'images'],
      infoMode: 'image',
      textFields: ['cover', 'title']
    }
    state.fetchDouyinOneWork.mockResolvedValueOnce(createArticleWork({
      title: '图片模式文章',
      coverUrl: 'https://cdn.example.com/cover.jpg',
      markdown: '正文\n\n![图1](https://cdn.example.com/md-1.jpg)\n\n![图2](https://cdn.example.com/md-2.jpg)',
      images: [
        { markdown_url: 'https://cdn.example.com/md-1.jpg', high_image_url: 'https://cdn.example.com/hi-1.jpg' },
        { markdown_url: 'https://cdn.example.com/md-2.jpg', high_image_url: 'https://cdn.example.com/hi-2.jpg' }
      ]
    }))

    const { event, reply, sendForwardMsg } = createEvent()
    await new DouYin(event, { type: 'one_work', aweme_id: '7720176174617365786' }).DouyinHandler({
      type: 'one_work', aweme_id: '7720176174617365786'
    })

    expect(state.render).toHaveBeenCalledWith(event, 'douyin/article-work', expect.objectContaining({ title: '图片模式文章' }))
    expect(reply).toHaveBeenCalledWith([{ type: 'image', file: 'rendered-card' }])
    expect(sendForwardMsg).toHaveBeenCalledTimes(1)
    const forwardedImages = (sendForwardMsg.mock.calls[0][1] as Array<{ content: { file: string } }>).map(node => node.content.file)
    expect(forwardedImages).toEqual([
      'https://cdn.example.com/cover.jpg',
      'https://cdn.example.com/hi-1.jpg',
      'https://cdn.example.com/hi-2.jpg'
    ])
  })

  it('skips original images in article image mode when images is unchecked', async () => {
    state.config.douyin.article = {
      sendContent: ['content'],
      infoMode: 'image',
      textFields: ['cover', 'title']
    }
    state.fetchDouyinOneWork.mockResolvedValueOnce(createArticleWork({
      title: '只发文章卡',
      coverUrl: 'https://cdn.example.com/cover.jpg',
      markdown: '正文\n\n![图1](https://cdn.example.com/md-1.jpg)',
      images: [{ markdown_url: 'https://cdn.example.com/md-1.jpg', high_image_url: 'https://cdn.example.com/hi-1.jpg' }]
    }))

    const { event, reply, sendForwardMsg } = createEvent()
    await new DouYin(event, { type: 'one_work', aweme_id: '7720176174617365786' }).DouyinHandler({
      type: 'one_work', aweme_id: '7720176174617365786'
    })

    expect(state.render).toHaveBeenCalledTimes(1)
    expect(reply).toHaveBeenCalledTimes(1)
    expect(sendForwardMsg).not.toHaveBeenCalled()
  })

  it('sends short gallery in text mode as one mixed message without duplicating the cover image', async () => {
    state.fetchDouyinOneWork.mockResolvedValueOnce(createGalleryWork('今天拍的两张图', [
      'https://cdn.example.com/g1.jpg',
      'https://cdn.example.com/g2.jpg'
    ]))

    const { event, reply, sendForwardMsg } = createEvent()
    await new DouYin(event, { type: 'one_work', aweme_id: '7720176174617365999' }).DouyinHandler({
      type: 'one_work', aweme_id: '7720176174617365999'
    })

    expect(sendForwardMsg).not.toHaveBeenCalled()
    expect(reply).toHaveBeenCalledTimes(1)
    const sent = reply.mock.calls[0][0] as Array<{ type: string; file?: string; text?: string }>
    expect(sent.filter(item => item.type === 'image').map(item => item.file)).toEqual([
      'https://cdn.example.com/g1.jpg',
      'https://cdn.example.com/g2.jpg'
    ])
    expect(sent.find(item => item.type === 'text')?.text).toContain('标题: 今天拍的两张图')
  })

  it('bundles multi-image gallery in text mode into a forward message when image count exceeds maxImages', async () => {
    state.config.douyin.textForward = { maxImages: 2, maxChars: 300 }
    state.fetchDouyinOneWork.mockResolvedValueOnce(createGalleryWork('三张图合集', [
      'https://cdn.example.com/g1.jpg',
      'https://cdn.example.com/g2.jpg',
      'https://cdn.example.com/g3.jpg'
    ]))

    const { event, reply, sendForwardMsg } = createEvent()
    await new DouYin(event, { type: 'one_work', aweme_id: '7720176174617365999' }).DouyinHandler({
      type: 'one_work', aweme_id: '7720176174617365999'
    })

    expect(reply).not.toHaveBeenCalled()
    expect(sendForwardMsg).toHaveBeenCalledTimes(1)
    const nodes = sendForwardMsg.mock.calls[0][1] as Array<{ content: Array<{ type: string; file?: string }> }>
    const images = nodes.flatMap(n => n.content).filter(item => item.type === 'image').map(item => item.file)
    expect(images).toEqual([
      'https://cdn.example.com/g1.jpg',
      'https://cdn.example.com/g2.jpg',
      'https://cdn.example.com/g3.jpg'
    ])
  })
})
