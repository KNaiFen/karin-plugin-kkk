import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => {
  const parseWork = vi.fn()
  const fetchDouyinOneWork = vi.fn()
  const fetchDouyinWorkByBrowser = vi.fn()
  const replyPlainVideoTitle = vi.fn(async () => true)
  const processImageUrl = vi.fn(async (url: string) => url)
  const reply = vi.fn()
  const resolveDouyinParsedPostFromWorkData = vi.fn(async (_url: string, workData: any) => ({
    platform: 'douyin',
    platformLabel: '抖音',
    subtype: 'video',
    title: workData.data.aweme_detail.desc,
    author: {
      name: workData.data.aweme_detail.author.nickname
    },
    summary: workData.data.aweme_detail.desc,
    url: workData.data.aweme_detail.share_url,
    contentBlocks: [{ type: 'text', text: workData.data.aweme_detail.desc }],
    images: [],
    videos: [{
      url: workData.data.aweme_detail.video.bit_rate[0].play_addr.url_list[0],
      title: workData.data.aweme_detail.desc
    }],
    primaryVideo: {
      url: workData.data.aweme_detail.video.bit_rate[0].play_addr.url_list[0],
      title: workData.data.aweme_detail.desc
    },
    stats: [],
    meta: [],
    raw: {
      detail: workData
    }
  }))

  return {
    parseWork,
    fetchDouyinOneWork,
    fetchDouyinWorkByBrowser,
    replyPlainVideoTitle,
    processImageUrl,
    reply,
    record: vi.fn((file: string) => ({ type: 'record', file })),
    downloadFile: vi.fn(),
    composeLiveVideo: vi.fn(),
    fetchMusicInfo: vi.fn(),
    render: vi.fn(),
    sendGraphicBgm: undefined as boolean | undefined,
    removeCache: true,
    tempDir: '/tmp/',
    resolveDouyinParsedPostFromWorkData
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
  default: {},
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
    warn: vi.fn(),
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
      sendContent: ['info'],
      get sendGraphicBgm () { return state.sendGraphicBgm },
      displayContent: ['title', 'stats'],
      videoInfoMode: 'text',
      plainTitleReply: {
        switch: false,
        types: ['video', 'image', 'article', 'live']
      },
      commentImageCollection: false,
      numcomment: 0,
      subCommentLimit: 0,
      videoQuality: 'adapt',
      maxAutoVideoSize: 50,
      burnDanmaku: false,
      danmakuArea: 0.5,
      danmakuFontSize: 'medium',
      danmakuOpacity: 80,
      verticalMode: 'off',
      videoCodec: 'h264',
      liveImageMergeMode: 'independent',
      liveQuality: 'auto',
      liveRecordSeconds: 10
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
          fetchWorkComments: vi.fn(async () => ({ comments: [] })),
          fetchUserProfile: vi.fn(async () => ({
            success: true,
            data: {
              user: {
                ip_location: '',
                follower_count: 0,
                total_favorited: 0,
                unique_id: 'user',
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
  downloadVideo: vi.fn(),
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
  replyRenderedImages: vi.fn(),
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

vi.mock('@/platform/resolveParsedPost', () => ({
  resolveDouyinParsedPostFromWorkData: state.resolveDouyinParsedPostFromWorkData
}))

const { DouYin } = await import('../src/platform/douyin/douyin')

describe('douyin parsed post regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
    state.removeCache = true
    state.sendGraphicBgm = undefined
  })

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true })
    state.tempDir = '/tmp/'
  })

  const handle = async (id: ConstructorParameters<typeof DouYin>[1]) => {
    const event = { reply: state.reply, messageId: '1' } as unknown as ConstructorParameters<typeof DouYin>[0]
    expect(await new DouYin(event, id).DouyinHandler(id)).toBe(true)
  }

  const parseGraphic = (hasLivePhoto = false) => {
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
    return handle({ type: 'one_work', aweme_id: '123' })
  }

  it.each([true, false])('sends the base image without downloading BGM when disabled and removeCache=%s', async (removeCache) => {
    state.sendGraphicBgm = false
    state.removeCache = removeCache

    await parseGraphic()

    expect(state.reply).toHaveBeenCalledWith({ type: 'image', file: imageUrl })
    expect(state.downloadFile).not.toHaveBeenCalled()
    expect(state.record).not.toHaveBeenCalled()
  })

  it('passes BGM to Live Photo video composition without sending a voice message', async () => {
    state.sendGraphicBgm = false

    await parseGraphic(true)

    expect(state.downloadFile.mock.calls.filter(([url]) => url === bgmUrl)).toHaveLength(1)
    expect(state.composeLiveVideo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      inputPath: path.join(directory, 'live.mp4'),
      bgmPath
    }))
    expect(state.reply).toHaveBeenCalledWith({ type: 'video', file: expect.stringContaining('file://') })
    expect(state.record).not.toHaveBeenCalled()
  })

  it.each([true, undefined])('downloads and sends graphic audio when sendGraphicBgm is %s', async (value) => {
    state.sendGraphicBgm = value

    await parseGraphic()

    expect(state.downloadFile).toHaveBeenCalledExactlyOnceWith(bgmUrl, expect.objectContaining({
      title: expect.stringMatching(/^Douyin_BGM_/)
    }))
    expect(state.record).toHaveBeenCalledExactlyOnceWith('base64://YXVkaW8=', false)
    expect(state.reply).toHaveBeenCalledWith({ type: 'record', file: 'base64://YXVkaW8=' })
  })

  it('continues to send standalone music as voice when graphic background audio is disabled', async () => {
    state.sendGraphicBgm = false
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
  })
})
