import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { DouyinMusicInfoProps } from '@kkk/template-contracts'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DouyinMusicInfo } from '../../template/src/components/platforms/douyin/MusicInfo'
import { getWorkTypeInfo } from '../src/platform/douyin/workType'

const state = vi.hoisted(() => {
  const parseWork = vi.fn()
  const fetchDouyinOneWork = vi.fn()
  const fetchDouyinWorkByBrowser = vi.fn()
  const replyPlainVideoTitle = vi.fn(async () => true)
  const processImageUrl = vi.fn(async (url: string) => url)
  const reply = vi.fn()
  return {
    parseWork,
    fetchDouyinOneWork,
    fetchDouyinWorkByBrowser,
    replyPlainVideoTitle,
    processImageUrl,
    reply,
    record: vi.fn((file: string) => ({ type: 'record', file })),
    downloadFile: vi.fn(),
    downloadVideo: vi.fn(),
    composeLiveVideo: vi.fn(),
    fetchMusicInfo: vi.fn(),
    fetchUserProfile: vi.fn(),
    fetchUserVideoList: vi.fn(),
    runWithoutGuestCookieRecovery: vi.fn(<T>(fn: () => Promise<T>) => fn()),
    ctx: vi.fn(),
    videoSendContent: ['info'],
    gallerySendContent: ['info', 'images', 'bgm'],
    musicSendContent: ['info', 'audio'],
    userEnable: true,
    render: vi.fn(),
    warn: vi.fn(),
    removeCache: true,
    tempDir: '/tmp/'
  }
})

const workData = {
  data: {
    aweme_detail: {
      aweme_id: '123',
      aweme_type: 0,
      desc: '跨世纪大型回旋镖',
      preview_title: '跨世纪大型回旋镖',
      share_url: 'https://www.douyin.com/video/123',
      create_time: 1710000000,
      is_slides: false,
      statistics: {
        digg_count: 1,
        share_count: 2,
        collect_count: 3,
        comment_count: 4,
        recommend_count: 5
      },
      author: {
        nickname: '作者甲',
        sec_uid: 'sec_uid_1',
        short_id: 'short',
        unique_id: 'unique',
        avatar_thumb: {
          url_list: ['https://example.com/avatar.jpg']
        }
      },
      video: {
        bit_rate: [{
          FPS: 30,
          format: 'mp4',
          gear_name: '1080p',
          play_addr: {
            data_size: 1024,
            url_list: ['https://example.com/video.mp4']
          }
        }],
        animated_cover: {
          url_list: ['https://example.com/cover.gif']
        },
        cover: {
          url_list: ['https://example.com/cover.jpg']
        },
        cover_original_scale: {
          url_list: ['https://example.com/cover-origin.jpg'],
          width: 1080,
          height: 1920
        }
      }
    }
  }
}

vi.mock('node-karin', () => ({
  default: { ctx: state.ctx },
  common: {
    makeForward: vi.fn()
  },
  logger: {
    blue: (value: unknown) => String(value),
    debug: vi.fn(),
    error: vi.fn(),
    green: (value: unknown) => String(value),
    info: vi.fn(),
    mark: vi.fn(),
    warn: state.warn,
    yellow: (value: unknown) => String(value)
  },
  Message: class {},
  mkdirSync: (directory: string) => fs.mkdirSync(directory, { recursive: true }),
  segment: {
    image: vi.fn((file: string) => ({ type: 'image', file })),
    record: state.record,
    text: vi.fn((text: string) => ({ type: 'text', text })),
    video: (file: string) => ({ type: 'video', file })
  }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    app: {
      parseTip: false,
      get removeCache () { return state.removeCache },
      livePhotoMode: 'video_and_livephoto'
    },
    douyin: {
      plainTitleReply: {
        switch: false,
        types: ['video', 'image', 'article', 'live']
      },
      video: {
        get sendContent () { return state.videoSendContent },
        infoMode: 'text',
        textFields: ['title', 'stats'],
        longTitleFullText: false,
        longTitleThreshold: 25,
        quality: 'adapt',
        maxAutoSize: 50,
        danmaku: {
          burn: false,
          area: 0.5,
          fontSize: 'medium',
          opacity: 80,
          verticalMode: 'off',
          codec: 'h264'
        }
      },
      gallery: {
        get sendContent () { return state.gallerySendContent },
        infoMode: 'image',
        textFields: ['cover', 'title', 'author', 'stats'],
        longTitleFullText: false,
        longTitleThreshold: 25,
        liveImageMergeMode: 'independent'
      },
      article: {
        sendContent: ['content', 'images'],
        infoMode: 'image',
        textFields: ['cover', 'title', 'author', 'stats']
      },
      live: {
        sendContent: ['info'],
        quality: 'auto',
        recordSeconds: 10
      },
      mix: { mode: 'select' },
      music: {
        get sendContent () { return state.musicSendContent }
      },
      user: {
        get enable () { return state.userEnable }
      },
      textForward: { maxImages: 3, maxChars: 300 },
      comment: { limit: 0, subLimit: 0, collectImages: false }
    },
    upload: {
      groupfilevalue: 100,
      compress: false,
      compressPreset: '',
      compressCustomArgs: '',
      usefilelimit: false
    }
  }
}))

vi.mock('@/module/utils', () => ({
  Base: class {
    e: any
    headers = {}
    amagi = {
      douyin: {
        fetcher: {
          parseWork: state.parseWork,
          fetchMusicInfo: state.fetchMusicInfo,
          fetchUserVideoList: state.fetchUserVideoList,
          fetchWorkComments: vi.fn(async () => ({ comments: [] })),
          fetchUserProfile: state.fetchUserProfile
        }
      }
    }

    constructor (e: any) {
      this.e = e
    }
  },
  baseHeaders: {},
  buildGoogleMotionPhoto: vi.fn(),
  Common: {
    tempDri: {
      get images () { return state.tempDir },
      get video () { return state.tempDir }
    },
    removeFile: vi.fn(async () => undefined)
  },
  Count: (value: unknown) => String(value),
  createPlainVideoTitleContext: vi.fn(() => ({ enabled: false, platformLabel: '抖音', sent: false })),
  downloadFile: state.downloadFile,
  downloadVideo: state.downloadVideo,
  fetchDouyinWorkByBrowser: state.fetchDouyinWorkByBrowser,
  fileInfo: class {},
  loopVideoWithTransition: state.composeLiveVideo,
  Networks: class {
    async getData () { return Buffer.from('image') }
  },
  processImageUrl: state.processImageUrl,
  recordFailureTraceStep: vi.fn(),
  Render: state.render,
  replyPlainVideoTitle: state.replyPlainVideoTitle,
  replyRenderedImages: (event: { reply: (images: unknown[]) => Promise<unknown> }, images: unknown[]) => event.reply(images),
  uploadFile: vi.fn()
}))

vi.mock('@/module/utils/Base', () => ({
  Base: class {
    e: any
    headers = {}
    amagi = {
      douyin: {
        fetcher: {
          parseWork: state.parseWork,
          fetchWorkComments: vi.fn(async () => ({ comments: [] })),
          fetchUserProfile: vi.fn(async () => ({
            success: true,
            data: {
              user: {
                ip_location: '',
                follower_count: 0,
                total_favorited: 0,
                aweme_count: 0,
                gender: 0,
                user_age: 0
              }
            }
          }))
        }
      }
    }

    constructor (e: any) {
      this.e = e
    }
  },
  downloadFile: vi.fn(),
  downloadVideo: vi.fn(),
  uploadFile: vi.fn()
}))

vi.mock('@/module/utils/EmojiReaction', () => ({
  EmojiReactionManager: class {},
  getEmojiId: vi.fn()
}))

vi.mock('@/platform/douyin', () => ({
  douyinComments: vi.fn(() => [])
}))

vi.mock('@/platform/douyin/comments', () => ({
  douyinComments: vi.fn(() => [])
}))

vi.mock('@/platform/douyin/oneWork', () => ({
  fetchDouyinOneWork: (...args: unknown[]) => state.fetchDouyinOneWork(...args)
}))

vi.mock('@/platform/douyin/danmaku', () => ({
  burnDouyinDanmaku: vi.fn()
}))

vi.mock('@/platform/douyin/liveRecorder', () => ({
  buildDouyinLiveInfoHeaders: vi.fn(),
  buildDouyinLiveRecordHeaders: vi.fn(),
  fetchDouyinLiveDataFromReflow: vi.fn(),
  fetchDouyinLiveReflowInfo: vi.fn(),
  fetchDouyinLiveWebEnterInfo: vi.fn(),
  getDouyinLiveContainer: vi.fn(),
  getDouyinLiveItem: vi.fn(),
  isDouyinLiveStatusActive: vi.fn(),
  normalizeDouyinLiveQuality: vi.fn(),
  normalizeDouyinLiveRecordSeconds: vi.fn(),
  recordDouyinLiveStream: vi.fn(),
  selectDouyinLiveStream: vi.fn()
}))

vi.mock('@/module', () => ({ baseHeaders: {} }))

vi.mock('@/module/utils/amagiClient', () => ({
  amagiClient: {},
  runWithoutGuestCookieRecovery: <T>(fn: () => Promise<T>) => state.runWithoutGuestCookieRecovery(fn)
}))

vi.mock('@/module/utils/Network/Network', () => ({
  Network: class {
    constructor (private readonly options: { url: string }) {}

    async getLongLink () {
      return this.options.url
    }
  }
}))

vi.mock('@/platform/resolveParsedPost', async () => ({
  resolveDouyinParsedPostFromWorkData: (await import('../src/platform/resolveParsedPost/resolvers/douyin')).resolveDouyinParsedPostFromWorkData
}))

const { DouYin } = await import('../src/platform/douyin/douyin')
const { resolveDouyinParsedPostFromWorkData } = await import('../src/platform/resolveParsedPost/resolvers/douyin')

describe('douyin parsed post regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.sendContent = ['info']
    state.parseWork.mockRejectedValue(new Error('parse failed'))
    state.fetchDouyinOneWork.mockResolvedValue({
      htmlWork: {
        awemeId: '123',
        subtype: 'video'
      },
      workData,
      source: 'html',
      enrichment: null
    })
    state.reply.mockReset()
  })

  it('reuses one_work 聚合结果而不是再次直连 parseWork', async () => {
    const event = { reply: state.reply, messageId: '1' } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any)
      .DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.fetchDouyinOneWork).toHaveBeenCalledTimes(1)
    expect(state.parseWork).not.toHaveBeenCalled()
    expect(state.fetchDouyinWorkByBrowser).not.toHaveBeenCalled()
    expect(state.replyPlainVideoTitle).toHaveBeenCalledWith(
      event,
      expect.anything(),
      '跨世纪大型回旋镖',
      '作者甲',
      'video'
    )
  })

  it('respects displayContent in text info mode after parsed post refactor', async () => {
    const event = { reply: state.reply, messageId: '1' } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any)
      .DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.processImageUrl).not.toHaveBeenCalled()
    const payload = state.reply.mock.calls[0]?.[0]
    expect(payload).toHaveLength(2)
    expect(payload[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('标题: 跨世纪大型回旋镖')
    })
    expect(payload[1]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('评论: 4')
    })
    expect(payload.some((item: any) => item.type === 'image')).toBe(false)
    expect(payload.some((item: any) => item.text?.includes('作者'))).toBe(false)
  })

  it.each([
    { type: 4, video: { play_addr: { url_list: ['https://example.com/play.mp4'] } }, url: 'https://example.com/play.mp4' },
    { type: 61, video: { play_addr_h264: { url_list: ['https://example.com/h264.mp4'] } }, url: 'https://example.com/h264.mp4' },
    {
      type: 61,
      video: { play_addr: { uri: 'video-uri' } },
      url: 'https://aweme.snssdk.com/aweme/v1/play/?video_id=video-uri&ratio=1080p&line=0'
    }
  ])('treats aweme_type $type as a video in the summary and chat with playback from $video', async ({ type, video, url }) => {
    const id = { type: 'one_work', aweme_id: '123' } as const
    const aweme = {
      ...workData.data.aweme_detail,
      aweme_type: type,
      images: [{ url_list: ['https://example.com/episode-cover.jpg'] }],
      video: { ...workData.data.aweme_detail.video, ...video, bit_rate: [{}] }
    }
    const response = { data: { aweme_detail: aweme } }
    state.fetchDouyinOneWork.mockResolvedValue({ htmlWork: { subtype: 'video' }, workData: response, source: 'api' })
    state.videoSendContent = ['info', 'video']
    const event = { reply: state.reply, messageId: '1' } as unknown as ConstructorParameters<typeof DouYin>[0]
    const post = await resolveDouyinParsedPostFromWorkData(
      aweme.share_url,
      response as unknown as Parameters<typeof resolveDouyinParsedPostFromWorkData>[1],
      id
    )

    expect(getWorkTypeInfo(aweme).isVideo).toBe(true)
    expect(post).toMatchObject({ subtype: 'video', videos: [{ url }], primaryVideo: { url } })
    await expect(new DouYin(event, id).DouyinHandler(id)).resolves.toBe(true)
    expect(state.replyPlainVideoTitle).toHaveBeenCalledWith(event, expect.anything(), aweme.desc, '作者甲', 'video')
    expect(state.downloadVideo).toHaveBeenCalledExactlyOnceWith(event, expect.objectContaining({ video_url: url }), expect.anything())
  })

  it('keeps video subtype when the video has no playable media', async () => {
    const aweme = { ...workData.data.aweme_detail, aweme_type: 4, video: { bit_rate: [] } }
    const response = { data: { aweme_detail: aweme } }

    const post = await resolveDouyinParsedPostFromWorkData(
      aweme.share_url,
      response as unknown as Parameters<typeof resolveDouyinParsedPostFromWorkData>[1],
      { type: 'one_work', aweme_id: aweme.aweme_id }
    )

    expect(post).toMatchObject({ subtype: 'video', videos: [] })
    expect(post.primaryVideo).toBeUndefined()
  })
})

describe('douyin graphic background audio', () => {
  const bgmUrl = 'https://example.com/background.mp3'
  const imageUrl = 'https://example.com/graphic.jpg'
  const liveUrl = 'https://example.com/live.mp4'
  let directory: string
  let bgmPath: string

  beforeEach(() => {
    vi.clearAllMocks()
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kkk-douyin-graphic-'))
    state.tempDir = directory + '/'
    bgmPath = path.join(directory, 'background.mp3')
    fs.writeFileSync(bgmPath, 'audio')
    state.downloadFile.mockReset().mockImplementation(async (url: string) => ({
      filepath: url === bgmUrl ? bgmPath : path.join(directory, path.basename(url)),
      totalBytes: 5
    }))
    state.composeLiveVideo.mockImplementation(async ({ outputPath }: { outputPath: string }) => {
      fs.writeFileSync(outputPath, 'video')
      return { success: true }
    })
    state.render.mockResolvedValue([])
    state.fetchUserProfile.mockReset().mockResolvedValue({ success: true, data: { user: { unique_id: 'user' } } })
    state.removeCache = true
    state.videoSendContent = ['info']
    state.gallerySendContent = ['info', 'images', 'bgm']
    state.musicSendContent = ['info', 'audio']
    state.userEnable = true
  })

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true })
    state.tempDir = '/tmp/'
  })

  const handle = async (
    id: ConstructorParameters<typeof DouYin>[1],
    diagnostic?: Record<string, unknown>
  ) => {
    const event = { reply: state.reply, messageId: '1', __kkkDiagnosticOptions: diagnostic } as unknown as ConstructorParameters<typeof DouYin>[0]
    expect(await new DouYin(event, id).DouyinHandler(id)).toBe(true)
  }

  const parseGraphic = (hasLivePhoto = false, diagnostic?: Parameters<typeof handle>[1]) => {
    state.fetchDouyinOneWork.mockResolvedValue({
      htmlWork: { awemeId: '123', subtype: 'image' },
      workData: {
        data: {
          aweme_detail: {
            ...workData.data.aweme_detail,
            aweme_type: 68,
            images: [hasLivePhoto
              ? { clip_type: 5, url_list: [imageUrl], video: { play_addr: { url_list: [liveUrl] } } }
              : { clip_type: 2, url_list: [imageUrl] }],
            music: { play_url: { url_list: [bgmUrl] } }
          }
        }
      },
      source: 'html',
      enrichment: null
    })
    return handle({ type: 'one_work', aweme_id: '123' }, diagnostic)
  }

  it.each([true, false])('sends the base image without downloading BGM when bgm is disabled and removeCache=%s', async (removeCache) => {
    state.gallerySendContent = ['info', 'images']
    state.removeCache = removeCache

    await parseGraphic()

    expect(state.reply).toHaveBeenCalledWith({ type: 'image', file: imageUrl })
    expect(state.downloadFile).not.toHaveBeenCalled()
    expect(state.record).not.toHaveBeenCalled()
  })

  it('passes BGM to Live Photo video composition without sending a voice message', async () => {
    state.gallerySendContent = ['info', 'images']

    await parseGraphic(true)

    expect(state.downloadFile.mock.calls.filter(([url]) => url === bgmUrl)).toHaveLength(1)
    expect(state.composeLiveVideo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      inputPath: path.join(directory, 'live.mp4'),
      bgmPath
    }))
    expect(state.reply).toHaveBeenCalledWith({ type: 'video', file: expect.stringContaining('file://') })
    expect(state.record).not.toHaveBeenCalled()
  })

  it('downloads and sends graphic audio when bgm is enabled', async () => {
    state.gallerySendContent = ['info', 'images', 'bgm']

    await parseGraphic()

    expect(state.downloadFile).toHaveBeenCalledExactlyOnceWith(bgmUrl, expect.objectContaining({
      title: expect.stringMatching(/^Douyin_BGM_/)
    }))
    expect(state.record).toHaveBeenCalledExactlyOnceWith('base64://YXVkaW8=', false)
    expect(state.reply).toHaveBeenCalledWith({ type: 'record', file: 'base64://YXVkaW8=' })
  })

  it('continues to send standalone music as voice when graphic background audio is disabled', async () => {
    state.gallerySendContent = ['info', 'images']
    state.videoSendContent = ['info']
    state.musicSendContent = ['audio']
    state.fetchMusicInfo.mockResolvedValue({
      data: {
        music_info: {
          sec_uid: 'author',
          title: '独立音乐',
          id: 123,
          user_count: 0,
          owner_nickname: '作者甲',
          cover_hd: { url_list: [imageUrl] },
          avatar_large: { url_list: [imageUrl] },
          play_url: { uri: bgmUrl }
        }
      }
    })

    await handle({ type: 'music_work', music_id: '123' })

    expect(state.downloadFile).toHaveBeenCalledExactlyOnceWith(bgmUrl, expect.objectContaining({
      title: expect.stringMatching(/^Douyin_Music_/)
    }))
    expect(state.record).toHaveBeenCalledExactlyOnceWith('base64://YXVkaW8=', false)
    expect(state.reply).toHaveBeenCalledWith({ type: 'record', file: 'base64://YXVkaW8=' })
    expect(state.render).not.toHaveBeenCalled()
  })

  it.each([true, false])('only fetches a music card when music info is enabled (%s)', async info => {
    state.videoSendContent = info ? [] : ['info', 'video']
    state.musicSendContent = info ? ['info'] : []
    state.fetchMusicInfo.mockResolvedValue({
      data: {
        music_info: {
          sec_uid: 'author',
          title: '仅音乐信息',
          id: 123,
          user_count: 0,
          cover_hd: { url_list: [imageUrl] },
          avatar_large: { url_list: [imageUrl] }
        }
      }
    })
    state.render.mockResolvedValue(['music-card'])

    await handle({ type: 'music_work', music_id: '123' })

    expect(state.fetchMusicInfo).toHaveBeenCalledTimes(Number(info))
    expect(state.render).toHaveBeenCalledTimes(Number(info))
    if (info) {
      expect(state.render).toHaveBeenCalledWith(expect.anything(), 'douyin/musicinfo', expect.objectContaining({ desc: '仅音乐信息' }))
      expect(state.reply).toHaveBeenCalledExactlyOnceWith(['music-card'])
    } else expect(state.reply).not.toHaveBeenCalled()
    expect(state.downloadFile).not.toHaveBeenCalled()
    expect(state.record).not.toHaveBeenCalled()
  })

  it.each([
    { secUid: undefined, profileStatus: 'skipped', author: '音乐作者' },
    { secUid: ' ', profileStatus: 'skipped', author: '音乐作者' },
    { secUid: 'author', profileStatus: 'throws', author: '音乐作者' },
    { secUid: 'author', profileStatus: 'missing user', author: '未知音乐人' },
    { secUid: 'author', profileStatus: 'zeros', author: 'PGC 音乐人' }
  ])('renders and sends music with profile status $profileStatus and sec_uid $secUid', async ({ secUid, profileStatus, author }) => {
    const hasProfile = profileStatus === 'zeros'
    state.videoSendContent = []
    state.musicSendContent = ['info', 'audio']
    state.fetchMusicInfo.mockResolvedValue({
      data: {
        music_info: {
          sec_uid: secUid,
          title: 'PGC 音乐',
          id: 123,
          user_count: 12,
          is_pgc: true,
          duration: 76,
          material_use_count: 0,
          ...(hasProfile ? { cover_color_hsv: { h: 240, s: 0.5, v: 0.5 } } : {}),
          original_musician_display_name: hasProfile ? ' PGC 音乐人 ' : ' ',
          owner_nickname: '',
          author: profileStatus === 'missing user' ? ' ' : '音乐作者',
          ...(hasProfile ? { cover_large: { url_list: [imageUrl] } } : { cover_medium: { url_list: [imageUrl] } }),
          play_url: { uri: bgmUrl }
        }
      }
    })
    if (profileStatus === 'throws') state.fetchUserProfile.mockRejectedValueOnce(new Error('主页暂时不可用'))
    else if (profileStatus !== 'skipped') state.fetchUserProfile.mockResolvedValueOnce({
      success: true,
      data: hasProfile
        ? { user: { unique_id: 'user', mplatform_followers_count: 0, follower_count: 99, following_count: 0, total_favorited: 0 } }
        : { user: undefined }
    })
    let cardHtml = ''
    state.render.mockImplementationOnce(async (_event, _template, data: DouyinMusicInfoProps['data']) => {
      cardHtml = renderToStaticMarkup(React.createElement(DouyinMusicInfo, { data, qrCodeDataUrl: imageUrl }))
      return ['music-card']
    })

    await handle({ type: 'music_work', music_id: '123' })

    expect(state.fetchUserProfile).toHaveBeenCalledTimes(profileStatus === 'skipped' ? 0 : 1)
    expect(state.runWithoutGuestCookieRecovery).toHaveBeenCalledTimes(profileStatus === 'skipped' ? 0 : 1)
    expect(state.warn).toHaveBeenCalledTimes(['throws', 'missing user'].includes(profileStatus) ? 1 : 0)
    expect(state.reply).toHaveBeenCalledWith(['music-card'])
    expect(state.reply).toHaveBeenCalledWith({ type: 'record', file: 'base64://YXVkaW8=' })
    expect(cardHtml).toContain(author)
    expect(cardHtml).toContain(imageUrl)
    expect(cardHtml).toContain('曲库音乐')
    expect(cardHtml).toContain('1:16')
    expect(cardHtml).toContain(hasProfile ? 'hsla(240, 19%, 89%, 0.75)' : 'rgba(15, 23, 42, 0.05)')
    expect(state.render).toHaveBeenCalledWith(expect.anything(), 'douyin/musicinfo', expect.objectContaining({
      duration: 76, is_pgc: true, material_use_count: 0, has_author_profile: hasProfile,
      cover_color_hsv: hasProfile ? { h: 240, s: 0.5, v: 0.5 } : undefined
    }))
    expect(cardHtml).not.toContain('undefined')
    expect(cardHtml).not.toContain('alt="头像"')
    for (const label of ['获赞:', '关注:', '粉丝:']) {
      if (hasProfile) expect(cardHtml).toContain(label + ' 0')
      else expect(cardHtml).not.toContain(label)
    }
  })

  it('skips profile fetches and selection when user profile parsing is disabled', async () => {
    state.videoSendContent = ['info', 'video']
    state.userEnable = false
    await handle({ type: 'user_dynamic', sec_uid: 'author' })
    expect(state.fetchUserVideoList).not.toHaveBeenCalled()
    expect(state.ctx).not.toHaveBeenCalled()
    expect(state.render).not.toHaveBeenCalled()
    expect(state.reply).not.toHaveBeenCalled()
  })

  it('keeps graphic media off when the video file switch is enabled', async () => {
    state.videoSendContent = ['video', 'comment']
    state.gallerySendContent = ['info']
    state.render.mockResolvedValue(['graphic-card'])

    await parseGraphic(true)

    expect(state.render).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'douyin/videoInfo', expect.anything())
    expect(state.reply).toHaveBeenCalledExactlyOnceWith(['graphic-card'])
    expect(state.downloadFile).not.toHaveBeenCalled()
    expect(state.downloadVideo).not.toHaveBeenCalled()
    expect(state.composeLiveVideo).not.toHaveBeenCalled()
  })

  it('uses the explicit diagnostic gallery selection for graphic replies', async () => {
    state.videoSendContent = ['info', 'comment']
    state.gallerySendContent = []
    await parseGraphic(false, { videoSendContent: ['video'], gallerySendContent: ['images'] })
    expect(state.reply).toHaveBeenCalledExactlyOnceWith({ type: 'image', file: imageUrl })
    expect(state.downloadVideo).not.toHaveBeenCalled()
    expect(state.render).not.toHaveBeenCalled()
  })

  it('renders a diagnostic profile without waiting for a selection', async () => {
    state.videoSendContent = []
    state.userEnable = true
    state.fetchUserVideoList.mockResolvedValueOnce({ data: { aweme_list: [] } })
    state.fetchUserProfile.mockResolvedValueOnce({
      data: { user: { nickname: '主页作者', cover_and_head_image_info: { profile_cover_list: [] } } }
    })
    state.render.mockResolvedValueOnce(['profile-card'])
    await handle({ type: 'user_dynamic', sec_uid: 'author' }, { parseTip: false })
    expect(state.fetchUserVideoList).toHaveBeenCalledExactlyOnceWith({ sec_uid: 'author', typeMode: 'strict' })
    expect(state.reply).toHaveBeenCalledExactlyOnceWith(['profile-card'])
    expect(state.ctx).not.toHaveBeenCalled()
  })

  it('degrades gracefully when optional author profile fetch fails while rendering graphic info card', async () => {
    state.videoSendContent = ['video']
    state.gallerySendContent = ['info', 'images']
    state.fetchUserProfile.mockRejectedValueOnce(new Error('INVALID_COOKIE'))
    state.render.mockResolvedValueOnce(['graphic-info-card'])

    await parseGraphic(false)

    expect(state.runWithoutGuestCookieRecovery).toHaveBeenCalledTimes(1)
    expect(state.fetchUserProfile).toHaveBeenCalledExactlyOnceWith({ sec_uid: 'sec_uid_1', typeMode: 'strict' })
    expect(state.warn).toHaveBeenCalledWith(expect.stringContaining('获取作者账号资料失败'))
    expect(state.render).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'douyin/videoInfo', expect.objectContaining({
      aweme_id: '123',
      user_profile: undefined
    }))
    expect(state.reply).toHaveBeenCalledWith(['graphic-info-card'])
    expect(state.reply).toHaveBeenCalledWith({ type: 'image', file: imageUrl })
  })

  it('throws instead of succeeding silently when DouyinHandler receives an empty id type', async () => {
    const event = { reply: state.reply, messageId: '1' } as unknown as ConstructorParameters<typeof DouYin>[0]
    await expect(new DouYin(event, {} as any).DouyinHandler({} as any)).rejects.toThrow('无法获取抖音作品ID')
    expect(state.reply).not.toHaveBeenCalled()
  })
})
