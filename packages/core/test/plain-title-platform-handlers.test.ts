import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Message } from 'node-karin'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import {
  buildDouyinHtmlWorkFromAwemeDetail,
  buildDouyinWorkResultFromHtmlWork,
  parseDouyinHtmlWork
} from '../src/platform/douyin/html'
import { douyinHeicDataUrl } from './fixtures/douyin-heic'

const state = vi.hoisted(() => {
  const fetchBiliDynamicDetail = vi.fn(async () => ({
    data: {
      item: {
        id_str: 'dynamic-1',
        type: 'DYNAMIC_TYPE_DRAW',
        modules: {
          module_author: {
            mid: 123,
            face: 'https://example.com/bili-author.jpg',
            pendant: { image: '' },
            pub_ts: 1780000000,
            decoration_card: null
          },
          module_dynamic: {
            major: {
              opus: {
                title: 'B站图文标题',
                pics: [{ url: 'https://example.com/bili-draw.jpg' }],
                summary: { text: 'B站图文正文', rich_text_nodes: [] }
              }
            },
            additional: null
          },
          module_stat: {
            like: { count: 1 },
            comment: { count: 2 },
            forward: { count: 3 }
          }
        },
        basic: { rid_str: 'cv1' }
      }
    }
  }))
  const fetchBiliUserCard = vi.fn(async () => ({
    data: {
      data: {
        follower: 1,
        like_num: 1,
        card: {
          name: '主播',
          face: 'https://example.com/avatar.jpg',
          fans: 1,
          attention: 1,
          pendant: { image: '' }
        }
      }
    }
  }))
  const fetchBiliVideoInfo = vi.fn(async () => ({
    data: {
      data: {
        bvid: 'BV1xx411c7mD',
        title: 'B站视频动态标题',
        pic: 'https://example.com/bili-av.jpg',
        desc: '视频简介',
        pages: [{ cid: 1 }],
        stat: { like: 1, reply: 2, share: 3, view: 4, coin: 5 }
      }
    }
  }))
  const fetchBiliArticleInfo = vi.fn(async () => ({
    data: {
      data: {
        title: 'B站专栏标题',
        summary: '专栏摘要',
        stats: {}
      }
    }
  }))
  const fetchBiliArticleContent = vi.fn(async () => ({
    data: {
      data: {
        id: 1,
        dyn_id_str: 'dynamic-article-1',
        opus: null,
        content: ''
      }
    }
  }))
  const fetchBiliComments = vi.fn(async () => ({
    code: 0,
    data: {
      data: {
        replies: [{
          rpid: 1,
          rpid_str: '1',
          like: 5,
          member: { uname: '热评用户', mid: '999', avatar: 'https://example.com/c.jpg' },
          content: { message: '一条动态评论', pictures: [] }
        }]
      }
    }
  }))
  const fetchXhsNoteDetail = vi.fn()
  const fetchXhsNoteBundle = vi.fn()
  const fetchXhsEmojiList = vi.fn()
  const config = {
    app: {
      parseTip: false,
      removeCache: true,
      livePhotoMode: 'video_and_livephoto',
      livePhotoTip: true,
      fakeForward: false
    },
    upload: {
      groupfilevalue: 100,
      usefilelimit: false,
      filelimit: 100,
      compress: false,
      videoSendMode: 'file',
      imageSendMode: 'file',
      compressPreset: 'cpu',
      compressCustomArgs: ''
    },
    cookies: {
      bilibili: 'bili-cookie',
      douyin: 'douyin-cookie',
      xiaohongshu: 'xhs-cookie'
    },
    bilibili: {
      sendContent: ['video'],
      sendDynamicInfoCard: true,
      realCommentCount: false,
      numcomment: 2,
      liveRecordSeconds: 10,
      liveQuality: 10000,
      videoQuality: 16,
      burnDanmaku: false,
      videoCodec: 'h264',
      danmakuArea: 0,
      verticalMode: false,
      danmakuFontSize: 24,
      danmakuOpacity: 0.8
    },
    douyin: {
      video: {
        sendContent: ['video'],
        infoMode: 'image',
        textFields: ['title', 'author', 'stats'],
        longTitleFullText: false,
        longTitleThreshold: 25,
        quality: 'adapt',
        maxAutoSize: 100,
        danmaku: {
          burn: false,
          area: 0.5,
          fontSize: 'medium',
          opacity: 70,
          verticalMode: 'off',
          codec: 'h264'
        }
      },
      gallery: {
        sendContent: ['images'],
        infoMode: 'image',
        textFields: ['title', 'author', 'stats'],
        longTitleFullText: false,
        longTitleThreshold: 25,
        liveImageMergeMode: 'continuous'
      },
      article: {
        sendContent: ['content'],
        infoMode: 'image',
        textFields: ['title', 'author', 'stats']
      },
      live: {
        sendContent: ['record'],
        quality: 'FULL_HD1',
        recordSeconds: 10
      },
      mix: { mode: 'select' },
      music: { sendContent: ['info', 'audio'] },
      user: { enable: true },
      textForward: { maxImages: 3, maxChars: 300 },
      comment: { limit: 5, subLimit: 5, collectImages: true }
    },
    xiaohongshu: {
      sendContent: ['video'],
      videoQuality: 'adapt',
      maxAutoVideoSize: 100
    }
  }

  return {
    config,
    ctx: vi.fn(),
    fetchBangumiInfo: vi.fn(),
    fetchLiveRoomInitInfo: vi.fn(),
    networkGetData: vi.fn(),
    removeFile: vi.fn(),
    downloadFile: vi.fn(),
    loopVideoWithTransition: vi.fn(async () => ({ success: true })),
    downloadVideo: vi.fn(),
    buildGoogleMotionPhoto: vi.fn(),
    fetchDouyinOneWork: vi.fn(),
    fetchDouyinLiveWebEnterInfo: vi.fn(),
    fetchDouyinComments: vi.fn(),
    fetchDouyinEmojiList: vi.fn(),
    fetchDouyinUserProfile: vi.fn(),
    fetchBiliDynamicDetail,
    fetchBiliUserCard,
    fetchBiliVideoInfo,
    fetchBiliArticleInfo,
    fetchBiliArticleContent,
    fetchBiliComments,
    fetchXhsNoteDetail,
    fetchXhsNoteBundle,
    fetchXhsEmojiList,
    amagiClient: {
      bilibili: {
        fetcher: {
          fetchDynamicDetail: fetchBiliDynamicDetail,
          fetchUserCard: fetchBiliUserCard,
          fetchVideoInfo: fetchBiliVideoInfo,
          fetchArticleInfo: fetchBiliArticleInfo,
          fetchArticleContent: fetchBiliArticleContent,
          fetchComments: fetchBiliComments
        }
      },
      xiaohongshu: {
        fetcher: {
          fetchNoteDetail: fetchXhsNoteDetail,
          fetchEmojiList: fetchXhsEmojiList
        }
      }
    },
    getDouyinLiveContainer: vi.fn(),
    getDouyinLiveItem: vi.fn(),
    networkGetLongLink: vi.fn(async (url: string) => url),
    douyinComments: vi.fn(),
    uploadFile: vi.fn(),
    recordBilibiliLiveStream: vi.fn(),
    recordDouyinLiveStream: vi.fn(),
    render: vi.fn(),
    selectBilibiliLiveStream: vi.fn(),
    selectDouyinLiveStream: vi.fn()
  }
})

const createContext = (
  enabled: boolean,
  platformLabel: 'B站' | '抖音' | '小红书',
  types: Array<'video' | 'image' | 'article' | 'live' | 'text'> = ['video', 'image', 'article', 'live', 'text']
) => ({
  enabled,
  platformLabel,
  types,
  sent: false
})

const replyTitle = async (
  event: any,
  context: ReturnType<typeof createContext>,
  title: unknown,
  author?: unknown,
  type: 'video' | 'image' | 'article' | 'live' | 'text' = 'video'
) => {
  if (!context.enabled || context.sent) return false
  if (!context.types.includes(type)) return false
  const normalizedTitle = String(title ?? '').replace(/\s+/g, ' ').trim()
  if (!normalizedTitle) return false
  const normalizedAuthor = String(author ?? '').replace(/\s+/g, ' ').trim()
  context.sent = true
  await event.reply(normalizedAuthor
    ? `【${context.platformLabel}】${normalizedAuthor}：${normalizedTitle}`
    : `${context.platformLabel}标题：${normalizedTitle}`)
  return true
}

const makeBase = () => class {
  e: any
  headers = { 'User-Agent': 'Unit Test UA' }
  amagi = {
    bilibili: {
      fetcher: {
        fetchLiveRoomInfo: vi.fn(async () => ({
          data: {
            data: {
              title: 'B站直播标题',
              user_cover: 'https://example.com/bili-cover.jpg',
              area_name: '分区',
              room_id: '8139918',
              live_time: '2026-05-30 11:00:00'
            }
          }
        })),
        fetchLiveRoomInitInfo: state.fetchLiveRoomInitInfo,
        fetchBangumiInfo: state.fetchBangumiInfo,
        fetchDynamicDetail: (...args: unknown[]) => state.fetchBiliDynamicDetail(...args),
        fetchUserCard: (...args: unknown[]) => state.fetchBiliUserCard(...args)
      }
    },
    douyin: {
      fetcher: {
        parseWork: vi.fn(async () => ({
          data: {
            aweme_detail: {
              aweme_id: '123',
              aweme_type: 0,
              desc: '抖音视频标题',
              preview_title: '抖音预览标题',
              is_slides: false,
              images: null,
              share_url: 'https://www.douyin.com/video/123',
              statistics: {},
              suggest_words: { suggest_words: [] },
              author: {
                nickname: '作者',
                avatar_thumb: { url_list: ['https://example.com/author.jpg'] }
              },
              video: {
                play_addr: {
                  uri: 'douyin-video-uri'
                },
                bit_rate: [{
                  FPS: 30,
                  bit_rate: 1000,
                  gear_name: 'normal_720',
                  quality_type: 720,
                  play_addr: {
                    data_size: 1024,
                    url_list: ['https://example.com/douyin.mp4'],
                    width: 1080,
                    height: 1920
                  }
                }]
              }
            }
          }
        })),
        fetchWorkComments: (...args: unknown[]) => state.fetchDouyinComments(...args),
        fetchEmojiList: (...args: unknown[]) => state.fetchDouyinEmojiList(...args),
        fetchUserProfile: (...args: unknown[]) => state.fetchDouyinUserProfile(...args)
      }
    },
    xiaohongshu: {
      fetcher: {
        fetchNoteDetail: state.fetchXhsNoteDetail,
        fetchEmojiList: state.fetchXhsEmojiList
      }
    }
  }

  constructor (e: any) {
    this.e = e
  }
}

const defaultXhsNoteDetail = () => ({
  data: {
    data: {
      items: [{
        note_card: {
          title: '小红书视频标题',
          desc: 'desc',
          note_id: 'note-1',
          interact_info: {},
          user: { nickname: '小红书作者' },
          image_list: [{ url_default: 'https://example.com/cover.jpg' }],
          time: 0,
          ip_location: '',
          video: {
            media: {
              stream: {
                h264: [{
                  master_url: 'https://example.com/xhs.mp4',
                  backup_urls: [],
                  stream_desc: '清晰度',
                  size: 1024
                }]
              }
            },
            url_default: 'https://example.com/xhs-fallback.mp4'
          }
        }
      }]
    }
  }
})

const createBilibiliDrawDynamicDetailResult = (dynamicId: string, commentCount = 2) => ({
  data: {
    item: {
      id_str: dynamicId,
      type: 'DYNAMIC_TYPE_DRAW',
      modules: {
        module_author: {
          mid: 123,
          face: 'https://example.com/bili-author.jpg',
          pendant: { image: '' },
          pub_ts: 1780000000,
          decoration_card: null
        },
        module_dynamic: {
          major: {
            opus: {
              title: 'B站图文标题',
              pics: [{ url: 'https://example.com/bili-draw.jpg' }],
              summary: { text: 'B站图文正文', rich_text_nodes: [] }
            }
          },
          additional: null
        },
        module_stat: {
          like: { count: 1 },
          comment: { count: commentCount },
          forward: { count: 3 }
        }
      },
      basic: { rid_str: 'cv1' }
    }
  }
})

const createDouyinOneWorkResult = (awemeOverrides: Partial<any> = {}) => {
  const awemeDetail = {
    aweme_id: '123',
    aweme_type: 0,
    desc: '抖音视频标题',
    preview_title: '抖音预览标题',
    is_slides: false,
    images: null,
    share_url: 'https://www.douyin.com/video/123',
    statistics: {},
    suggest_words: { suggest_words: [] },
    author: {
      nickname: '作者',
      sec_uid: 'author-sec-uid',
      avatar_thumb: { url_list: ['https://example.com/author.jpg'] }
    },
    video: {
      duration: 12000,
      width: 1080,
      height: 1920,
      ratio: '1080p',
      cover: { url_list: ['https://example.com/douyin-cover.jpg'] },
      cover_original_scale: {
        url_list: ['https://example.com/douyin-cover.jpg'],
        width: 1080,
        height: 1920
      },
      play_addr: {
        uri: 'douyin-video-uri'
      },
      bit_rate: [{
        FPS: 30,
        bit_rate: 1000,
        gear_name: 'normal_720',
        quality_type: 720,
        play_addr: {
          data_size: 1024,
          url_list: ['https://example.com/douyin.mp4'],
          width: 1080,
          height: 1920
        }
      }]
    },
    ...awemeOverrides
  }

  const subtype = awemeDetail.aweme_type === 163
    ? 'article'
    : awemeDetail.is_slides
      ? 'slides'
      : awemeDetail.images
        ? 'note'
        : 'video'

  return {
    htmlWork: {
      awemeId: awemeDetail.aweme_id,
      subtype
    },
    workData: {
      data: {
        aweme_detail: awemeDetail
      }
    },
    source: 'html',
    enrichment: null
  }
}

const moduleMock = () => ({
  Base: makeBase(),
  baseHeaders: { 'User-Agent': 'Unit Test UA' },
  buildGoogleMotionPhoto: (...args: unknown[]) => state.buildGoogleMotionPhoto(...args),
  Common: {
    tempDri: {
      video: '/tmp/',
      images: '/tmp/'
    },
    removeFile: state.removeFile,
    useDarkTheme: vi.fn(() => false)
  },
  Count: (value: unknown) => String(value),
  createPlainVideoTitleContext: createContext,
  downloadFile: (...args: unknown[]) => state.downloadFile(...args),
  downloadVideo: (...args: unknown[]) => state.downloadVideo(...args),
  extractTotalBytesFromHeaders: vi.fn(() => 1024),
  fixM4sFile: vi.fn(async (input: string) => input),
  loopVideoWithTransition: (...args: unknown[]) => state.loopVideoWithTransition(...args),
  mergeVideoAudio: vi.fn(async () => true),
  Networks: class {
    private readonly url: string

    constructor (data?: { url?: string }) {
      this.url = data?.url ?? ''
    }

    async getData () {
      return await state.networkGetData(this.url)
    }

    async getLongLink () {
      return await state.networkGetLongLink(this.url)
    }
  },
  processImageUrl: vi.fn(async (url: string) => url),
  recordFailureTraceStep: vi.fn(),
  Render: (...args: unknown[]) => state.render(...args),
  replyRenderedImages: vi.fn(async (event: any, images: unknown[]) => {
    await event.reply(images)
    return true
  }),
  replyPlainVideoTitle: replyTitle,
  sendRenderedImagesToContact: vi.fn(async (_event: unknown, images: unknown[], options: Record<string, any>) => {
    return await options.sendDirect(images)
  }),
  uploadFile: (...args: unknown[]) => state.uploadFile(...args)
})

vi.mock('node-karin', () => ({
  default: { ctx: state.ctx },
  common: {
    makeForward: vi.fn((items: unknown[]) => items)
  },
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    green: (value: unknown) => String(value),
    info: vi.fn(),
    mark: vi.fn(),
    warn: vi.fn(),
    yellow: (value: unknown) => String(value)
  },
  Message: class {},
  segment: {
    image: vi.fn((url: string) => ({ type: 'image', url })),
    record: vi.fn((url: string) => ({ type: 'record', url })),
    text: vi.fn((text: string) => ({ type: 'text', text })),
    video: vi.fn((url: string) => ({ type: 'video', url }))
  }
}))

vi.mock('@ikenxuan/amagi', () => ({
  bilibiliApiUrls: {
    getBangumiStream: vi.fn(() => 'https://api.example/bangumi'),
    getVideoStream: vi.fn(() => 'https://api.example/playurl')
  },
  DynamicType: {
    ARTICLE: 'DYNAMIC_TYPE_ARTICLE',
    AV: 'DYNAMIC_TYPE_AV',
    DRAW: 'DYNAMIC_TYPE_DRAW',
    FORWARD: 'DYNAMIC_TYPE_FORWARD',
    LIVE_RCMD: 'DYNAMIC_TYPE_LIVE_RCMD',
    WORD: 'DYNAMIC_TYPE_WORD'
  }
}))

vi.mock('@/module', () => moduleMock())
vi.mock('@/module/utils', () => moduleMock())
vi.mock('@/module/utils/Network/Network', () => ({ Network: moduleMock().Networks }))

vi.mock('@/module/utils/Config', () => ({
  Config: state.config
}))

vi.mock('@/module/utils/amagiClient', () => ({
  amagiClient: state.amagiClient,
  bilibiliFetcher: {},
  SOFT_ERROR_CODES: {},
  softFetch: vi.fn((fn: () => unknown) => fn()),
  runWithoutGuestCookieRecovery: <T>(fn: () => Promise<T>) => fn()
}))

vi.mock('@/platform/bilibili/genParams', () => ({
  checkCk: vi.fn(async () => ({ Status: 'isLogin', isVIP: false })),
  genParams: vi.fn(async () => '')
}))

vi.mock('@/platform/bilibili/cdnSelector', () => ({
  collectBilibiliCdnBackupUrls: vi.fn(() => []),
  preferBilibiliNonMcdnUrls: vi.fn((item: unknown) => item),
  rewriteBilibiliCdnUrlCarrier: vi.fn((item: unknown) => item)
}))

vi.mock('@/platform/bilibili/danmaku', () => ({
  burnBiliDanmaku: vi.fn(async () => true),
  mergeAndBurnBili: vi.fn(async () => true)
}))

vi.mock('@/platform/bilibili/dynamic-text', () => ({
  buildBilibiliArticleRichText: vi.fn(() => ({
    nodes: [{ type: 'image', src: 'https://example.com/article-img.jpg' }]
  })),
  buildBilibiliDynamicRichText: vi.fn((text: string) => text),
  buildBilibiliVideoDescRichText: vi.fn((text: string) => text),
  getUsernameMetadata: vi.fn(() => ({}))
}))

vi.mock('@/platform/bilibili/liveRecorder', () => ({
  buildBilibiliLiveApiHeaders: vi.fn(() => ({})),
  buildBilibiliLiveRecordHeaders: vi.fn(() => ({})),
  fetchBilibiliLivePlayInfo: vi.fn(async () => ({})),
  normalizeBilibiliLiveQuality: vi.fn((value: number) => value),
  normalizeBilibiliLiveRecordSeconds: vi.fn((value: number) => value),
  recordBilibiliLiveStream: (...args: unknown[]) => state.recordBilibiliLiveStream(...args),
  selectBilibiliLiveStream: (...args: unknown[]) => state.selectBilibiliLiveStream(...args)
}))

vi.mock('@/platform/douyin', () => ({
  douyinComments: (...args: unknown[]) => state.douyinComments(...args)
}))

vi.mock('@/platform/douyin/comments', () => ({
  douyinComments: (...args: unknown[]) => state.douyinComments(...args)
}))

vi.mock('@/platform/douyin/oneWork', () => ({
  fetchDouyinOneWork: (...args: unknown[]) => state.fetchDouyinOneWork(...args)
}))

vi.mock('@/platform/douyin/danmaku', () => ({
  burnDouyinDanmaku: vi.fn(async () => true)
}))

vi.mock('@/platform/douyin/liveRecorder', () => ({
  buildDouyinLiveInfoHeaders: vi.fn(() => ({})),
  buildDouyinLiveRecordHeaders: vi.fn(() => ({})),
  fetchDouyinLiveDataFromReflow: vi.fn(),
  fetchDouyinLiveReflowInfo: vi.fn(),
  fetchDouyinLiveWebEnterInfo: (...args: unknown[]) => state.fetchDouyinLiveWebEnterInfo(...args),
  getDouyinLiveContainer: (...args: unknown[]) => state.getDouyinLiveContainer(...args),
  getDouyinLiveItem: (...args: unknown[]) => state.getDouyinLiveItem(...args),
  isDouyinLiveStatusActive: vi.fn(() => true),
  normalizeDouyinLiveQuality: vi.fn((value: string) => value),
  normalizeDouyinLiveRecordSeconds: vi.fn((value: number) => value),
  recordDouyinLiveStream: (...args: unknown[]) => state.recordDouyinLiveStream(...args),
  selectDouyinLiveStream: (...args: unknown[]) => state.selectDouyinLiveStream(...args)
}))

vi.mock('@/platform/xiaohongshu/comments', () => ({
  buildXiaohongshuRichText: vi.fn((text: string) => text),
  xiaohongshuComments: vi.fn()
}))

vi.mock('@/platform/xiaohongshu/noteBundle', () => ({
  fetchXiaohongshuNoteBundle: (...args: unknown[]) => state.fetchXhsNoteBundle(...args)
}))

vi.mock('@/module/summaryParse/parsedPostCache', async () => {
  const { resolveParsedPostFromResolvedLink } = await vi.importActual<any>('@/platform/resolveParsedPost/registry')
  return {
    resolveParsedPostWithCache: async (link: { platform: string, url: string }) => {
      if (link.platform !== 'xiaohongshu') {
        return {
          parsedPost: await resolveParsedPostFromResolvedLink(link),
          cacheHit: false
        }
      }

      const latestFetch = state.fetchXhsNoteBundle.mock.results.at(-1)
      const noteData = await latestFetch?.value
      const noteCard = noteData?.data?.data?.items?.[0]?.note_card
      if (!noteCard) throw new Error('小红书笔记详情为空')

      const images = (noteCard.image_list ?? [])
        .map((item: { url_default?: string }) => item.url_default)
        .filter(Boolean)
        .map((url: string) => ({ url }))
      const primaryVideo = noteCard.video
        ? {
          url: noteCard.video.media?.stream?.h264?.[0]?.master_url ?? noteCard.video.url_default,
          title: noteCard.title
        }
        : undefined

      return {
        parsedPost: {
          platform: 'xiaohongshu',
          platformLabel: '小红书',
          subtype: primaryVideo ? 'video' : 'image',
          title: noteCard.title,
          author: { name: noteCard.user?.nickname },
          summary: noteCard.desc,
          url: link.url,
          contentBlocks: [],
          images,
          videos: primaryVideo ? [primaryVideo] : [],
          primaryVideo,
          stats: [],
          meta: [],
          raw: { detail: noteData }
        },
        cacheHit: false
      }
    }
  }
})

const { Bilibili, extractArticleImages } = await import('../src/platform/bilibili/bilibili')
const { bilibiliComments } = await import('../src/platform/bilibili/comments')
const { DouYin, douyinProcessVideos } = await import('../src/platform/douyin/douyin')
const { processImageUrl } = await import('@/module/utils')
const { Xiaohongshu, xiaohongshuProcessVideos } = await import('../src/platform/xiaohongshu/xiaohongshu')

describe('plain title replies in platform video handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.config.app.livePhotoMode = 'video_and_livephoto'
    state.config.app.livePhotoTip = true
    state.config.upload.usefilelimit = false
    state.config.bilibili.realCommentCount = false
    state.config.bilibili.sendContent = ['video']
    state.config.bilibili.sendDynamicInfoCard = true
    state.config.douyin.video = {
      sendContent: ['video'],
      infoMode: 'image',
      textFields: ['title', 'author', 'stats'],
      longTitleFullText: false,
      longTitleThreshold: 25,
      quality: 'adapt',
      maxAutoSize: 100,
      danmaku: {
        burn: false,
        area: 0.5,
        fontSize: 'medium',
        opacity: 70,
        verticalMode: 'off',
        codec: 'h264'
      }
    }
    state.config.douyin.gallery = {
      sendContent: ['images'],
      infoMode: 'image',
      textFields: ['title', 'author', 'stats'],
      longTitleFullText: false,
      longTitleThreshold: 25,
      liveImageMergeMode: 'continuous'
    }
    state.config.douyin.article = {
      sendContent: ['content'],
      infoMode: 'image',
      textFields: ['title', 'author', 'stats']
    }
    state.config.douyin.live = {
      sendContent: ['record'],
      quality: 'FULL_HD1',
      recordSeconds: 10
    }
    state.config.douyin.textForward = { maxImages: 3, maxChars: 300 }
    state.config.douyin.comment = { limit: 5, subLimit: 5, collectImages: true }
    state.buildGoogleMotionPhoto.mockResolvedValue(false)
    state.loopVideoWithTransition.mockResolvedValue({ success: true })
    state.downloadFile.mockResolvedValue({ filepath: '/tmp/file', totalBytes: 1024 })
    state.downloadVideo.mockResolvedValue(true)
    state.fetchDouyinOneWork.mockResolvedValue(createDouyinOneWorkResult({
      desc: '抖音视频标题',
      preview_title: '抖音预览标题',
      author: {
        nickname: '作者',
        avatar_thumb: { url_list: ['https://example.com/author.jpg'] }
      }
    }))
    state.douyinComments.mockResolvedValue({ CommentsData: [{ id: 'comment-1' }], image_url: [] })
    state.fetchDouyinComments.mockResolvedValue({ data: { comments: [] } })
    state.fetchDouyinEmojiList.mockResolvedValue({ data: { emoji_list: [] } })
    state.fetchDouyinUserProfile.mockResolvedValue({
      success: true,
      data: {
        user: {
          nickname: '作者',
          unique_id: 'author-id',
          short_id: 'author-short-id',
          avatar_larger: { url_list: ['https://example.com/author-large.jpg'] },
          avatar_thumb: { url_list: ['https://example.com/author.jpg'] },
          follower_count: 100,
          total_favorited: 200,
          following_count: 30,
          aweme_count: 40,
          ip_location: '上海',
          gender: 0,
          user_age: 0
        }
      }
    })
    state.fetchDouyinLiveWebEnterInfo.mockResolvedValue({})
    state.fetchXhsNoteBundle.mockResolvedValue(defaultXhsNoteDetail())
    state.fetchXhsEmojiList.mockResolvedValue({ data: { data: { emoji: { tabs: [] } } } })
    state.networkGetLongLink.mockImplementation(async (url: string) => url)
    state.getDouyinLiveContainer.mockReturnValue({
      user: {
        nickname: '抖音主播',
        avatar_thumb: { url_list: ['https://example.com/douyin-avatar.jpg'] }
      }
    })
    state.getDouyinLiveItem.mockReturnValue({
      title: '抖音直播标题',
      cover: { url_list: ['https://example.com/douyin-cover.jpg'] },
      owner: {
        nickname: '抖音主播',
        web_rid: '717267717594',
        avatar_thumb: { url_list: ['https://example.com/douyin-owner.jpg'] }
      },
      stream_url: {
        default_resolution: 'FULL_HD1'
      },
      stats: {},
      room_view_stats: { display_value: '1万' }
    })
    state.uploadFile.mockResolvedValue(true)
    state.fetchLiveRoomInitInfo.mockResolvedValue({ data: { data: { live_status: 1, uid: 123 } } })
    state.networkGetData.mockReset().mockResolvedValue({ data: { durl: [{ size: 1024, url: 'https://example.com/bili.mp4' }] } })
    state.removeFile.mockResolvedValue(true)
    state.ctx.mockReset().mockResolvedValue(undefined)
    const record = async ({ outputPath }: { outputPath: string }) => {
      fs.writeFileSync(outputPath, 'recording')
      return true
    }
    state.recordBilibiliLiveStream.mockImplementation(record)
    state.recordDouyinLiveStream.mockImplementation(record)
    state.render.mockResolvedValue(['rendered-image'])
    state.selectBilibiliLiveStream.mockReturnValue({ url: 'https://example.com/live.flv', currentQn: 10000 })
    state.selectDouyinLiveStream.mockReturnValue({ url: 'https://example.com/live.flv', quality: 'FULL_HD1' })
    state.config.bilibili.sendContent = ['video']
    state.config.douyin.video.sendContent = ['video']
    state.config.xiaohongshu.sendContent = ['video']
  })

  describe('live content and size limits', () => {
    beforeEach(async () => {
      const tempRoot = fs.mkdtempSync(join(tmpdir(), 'kkk-live-'))
      const { Common } = await import('@/module/utils')
      const previous = Common.tempDri.video
      Common.tempDri.video = tempRoot + '/'
      onTestFinished(() => {
        Common.tempDri.video = previous
        fs.rmSync(tempRoot, { recursive: true, force: true })
      })
    })

    it.each(['bilibili', 'douyin'] as const)('keeps %s live replies silent when both outputs are disabled and sends titles in info-only mode', async platform => {
      const reply = vi.fn()
      const event = { reply } as unknown as ConstructorParameters<typeof Bilibili>[0]
      const parse = () => platform === 'bilibili'
        ? new Bilibili(event, { type: 'live_room_detail' }, {
          plainVideoTitle: createContext(true, 'B站')
        }).BilibiliHandler({ room_id: '8139918' } as Parameters<Bilibili['BilibiliHandler']>[0])
        : new DouYin(event, { type: 'live_room_detail' }, {
          plainVideoTitle: createContext(true, '抖音')
        }).DouyinHandler({ type: 'live_room_detail', room_id: '717267717594' })
      const output = platform === 'douyin' ? state.config.douyin.live : state.config.bilibili
      output.sendContent = []
      await parse()
      expect(reply).not.toHaveBeenCalled()
      expect(state.fetchLiveRoomInitInfo).not.toHaveBeenCalled()
      expect(state.fetchDouyinLiveWebEnterInfo).not.toHaveBeenCalled()
      output.sendContent = ['info']
      await parse()
      expect(reply).toHaveBeenCalledWith(platform === 'bilibili' ? '【B站】主播：B站直播标题' : '【抖音】抖音主播：抖音直播标题')
      expect(state.recordBilibiliLiveStream).not.toHaveBeenCalled()
      expect(state.recordDouyinLiveStream).not.toHaveBeenCalled()
    })

    it.each(['bilibili', 'douyin'] as const)('deletes oversized %s recordings by exact bytes and propagates upload failures', async platform => {
      const reply = vi.fn()
      const event = { reply } as unknown as ConstructorParameters<typeof Bilibili>[0]
      const record = platform === 'bilibili' ? state.recordBilibiliLiveStream : state.recordDouyinLiveStream
      const parse = () => platform === 'bilibili'
        ? new Bilibili(event, { type: 'live_room_detail' }).BilibiliHandler({ room_id: '8139918' } as Parameters<Bilibili['BilibiliHandler']>[0])
        : new DouYin(event, { type: 'live_room_detail' }).DouyinHandler({ type: 'live_room_detail', room_id: '717267717594' })
      state.config.upload.usefilelimit = true
      state.config.upload.filelimit = 1
      state.removeFile.mockImplementationOnce(async (file: string) => {
        fs.unlinkSync(file)
        return true
      })
      record.mockImplementationOnce(async ({ outputPath }: { outputPath: string }) => {
        fs.writeFileSync(outputPath, Buffer.alloc(1024 * 1024 + 1))
        return true
      })
      await parse()
      const file = record.mock.calls[0][0].outputPath
      expect(state.removeFile).toHaveBeenCalledExactlyOnceWith(file, true)
      expect(fs.existsSync(file)).toBe(false)
      expect(reply).toHaveBeenCalledWith(expect.stringContaining('超过上传上限'))
      expect(state.uploadFile).not.toHaveBeenCalled()

      const uploadError = new Error('upload failed')
      state.uploadFile.mockRejectedValueOnce(uploadError)
      await expect(parse()).rejects.toBe(uploadError)
      expect(state.uploadFile).toHaveBeenCalledOnce()
      expect(reply).not.toHaveBeenCalledWith(expect.stringContaining('录制失败'))
    })

    it('replies Bilibili title before live video upload for a link-only parse', async () => {
      const event = { reply: vi.fn(), bot: { account: { name: 'bot', selfId: 'bot' } } } as any

      await new Bilibili(event, { type: 'live_room_detail' }, {
        plainVideoTitle: createContext(true, 'B站')
      }).BilibiliHandler({ room_id: '8139918' } as any)

      expect(event.reply).toHaveBeenCalledWith('【B站】主播：B站直播标题')
      expect(state.recordBilibiliLiveStream).toHaveBeenCalled()
    })

    it('does not render Bilibili live info card when only video content is enabled', async () => {
      const event = { reply: vi.fn(), bot: { account: { name: 'bot', selfId: 'bot' } } } as any

      await new Bilibili(event, { type: 'live_room_detail' }, {
        plainVideoTitle: createContext(true, 'B站')
      }).BilibiliHandler({ room_id: '8139918' } as any)

      expect(state.render).not.toHaveBeenCalledWith(
        expect.anything(),
        'bilibili/dynamic/DYNAMIC_TYPE_LIVE_RCMD',
        expect.anything()
      )
      expect(state.recordBilibiliLiveStream).toHaveBeenCalled()
    })

    it('renders Bilibili live info card when info content is enabled', async () => {
      state.config.bilibili.sendContent = ['info', 'video']
      const event = { reply: vi.fn(), bot: { account: { name: 'bot', selfId: 'bot' } } } as any

      await new Bilibili(event, { type: 'live_room_detail' }, {
        plainVideoTitle: createContext(true, 'B站')
      }).BilibiliHandler({ room_id: '8139918' } as any)

      expect(state.render).toHaveBeenCalledWith(
        expect.anything(),
        'bilibili/dynamic/DYNAMIC_TYPE_LIVE_RCMD',
        expect.anything()
      )
    })

    it('does not render Douyin live info card when only live record is enabled', async () => {
      state.config.douyin.video.sendContent = ['info']
      state.config.douyin.live.sendContent = ['record']
      const event = { messageId: 'msg-1', reply: vi.fn() } as any

      await new DouYin(event, { type: 'live_room_detail', room_id: '717267717594' } as any, {
        plainVideoTitle: createContext(true, '抖音')
      }).DouyinHandler({ type: 'live_room_detail', room_id: '717267717594' } as any)

      expect(state.render).not.toHaveBeenCalledWith(
        expect.anything(),
        'douyin/live',
        expect.anything()
      )
      expect(state.recordDouyinLiveStream).toHaveBeenCalled()
    })

    it('renders Douyin live info card when live info content is enabled', async () => {
      state.config.douyin.video.sendContent = []
      state.config.douyin.live.sendContent = ['info', 'record']
      const event = { messageId: 'msg-1', reply: vi.fn() } as any

      await new DouYin(event, { type: 'live_room_detail', room_id: '717267717594' } as any, {
        plainVideoTitle: createContext(true, '抖音')
      }).DouyinHandler({ type: 'live_room_detail', room_id: '717267717594' } as any)

      expect(state.render).toHaveBeenCalledWith(
        expect.anything(),
        'douyin/live',
        expect.anything()
      )
    })
  })

  it.each(['none', 'info', 'video', 'invalid-episode', 'missing-stream'] as const)('honors Bilibili bangumi output and episode choice (%s)', async mode => {
    state.config.bilibili.sendContent = mode === 'none' ? [] : mode === 'info' ? ['info'] : ['video']
    const reply = vi.fn()
    const event = { reply, contact: { peer: 'group-1' }, sender: { userId: 'user-1' } } as unknown as ConstructorParameters<typeof Bilibili>[0]
    const handler = new Bilibili(event, { type: 'bangumi_video_info' })
    const getVideo = vi.spyOn(handler, 'getvideo').mockResolvedValue(undefined)
    state.fetchBangumiInfo.mockResolvedValue({
      data: { result: {
        season_id: 12,
        rights: { copyright: '1' },
        episodes: [{ cid: 34, ep_id: 56, share_copy: 'EP', badge: '' }]
      } }
    })
    state.ctx.mockResolvedValue({ msg: mode === 'invalid-episode' ? '第2集' : '1' })
    state.networkGetData.mockResolvedValue(mode === 'missing-stream' ? {} : {
      result: {
        accept_description: [],
        dash: {
          video: [{ id: 80, base_url: 'https://example.com/80.m4s' }, { id: 16, base_url: 'https://example.com/16.m4s' }],
          audio: [{ id: 30280, base_url: 'https://example.com/audio.m4s' }]
        }
      }
    })

    await handler.BilibiliHandler({ realid: '12', isEpid: false } as Parameters<Bilibili['BilibiliHandler']>[0])

    if (mode === 'none') {
      expect(state.fetchBangumiInfo).not.toHaveBeenCalled()
      expect(reply).not.toHaveBeenCalled()
    } else {
      expect(state.render).toHaveBeenCalledWith(event, 'bilibili/bangumi', expect.objectContaining({ length: 1 }))
    }
    const selectsEpisode = mode !== 'info' && mode !== 'none'
    expect(state.ctx).toHaveBeenCalledTimes(Number(selectsEpisode))
    if (selectsEpisode) {
      expect(state.ctx).toHaveBeenCalledWith(event, { reply: false, time: 120, throwOnTimeout: false })
      expect(reply).toHaveBeenCalledWith(['rendered-image', { type: 'text', text: expect.stringContaining('选择集数') }])
    } else if (mode === 'info') {
      expect(reply).toHaveBeenCalledExactlyOnceWith(['rendered-image'])
    }
    if (mode === 'invalid-episode') {
      expect(reply).toHaveBeenCalledWith(expect.stringContaining('集数超出范围'))
      expect(state.networkGetData).not.toHaveBeenCalled()
    }
    if (mode === 'missing-stream') expect(reply).toHaveBeenCalledWith(expect.stringContaining('未获取到可用'))
    if (mode === 'video') {
      expect(getVideo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        playUrlData: { result: expect.objectContaining({ dash: expect.objectContaining({
          video: [expect.objectContaining({ id: 16 })]
        }) }) }
      }))
    } else expect(getVideo).not.toHaveBeenCalled()
  })

  it('suppresses Douyin article output when article sendContent is empty', async () => {
    state.config.douyin.video.sendContent = ['info', 'video']
    state.config.douyin.article.sendContent = []
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: 'article-silent',
      aweme_type: 163,
      article_info: { article_title: '文章标题', article_content: JSON.stringify({ markdown: '正文' }) }
    }))
    const reply = vi.fn()
    const event = { reply } as unknown as ConstructorParameters<typeof DouYin>[0]
    const id = { type: 'one_work', aweme_id: 'article-silent' } as const
    await new DouYin(event, id).DouyinHandler(id)

    expect(state.render).not.toHaveBeenCalled()
    expect(reply).not.toHaveBeenCalled()
  })

  it('replies Douyin title only when the video branch downloads media', async () => {
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(event.reply).toHaveBeenCalledWith('【抖音】作者：抖音视频标题')
    expect(state.downloadVideo).toHaveBeenCalledWith(event, expect.objectContaining({
      networkOptions: { proxy: false }
    }), expect.anything())
  })

  it('renders long Douyin video text as a paragraph card and still downloads the video', async () => {
    const longTitle = `妈妈说其实当时我出生的时候爷爷不高兴因为我是个女孩。${'后来才知道这份记忆一直留在家里。'.repeat(3)}`
    state.config.douyin.video.sendContent = ['info', 'video']
    state.config.douyin.video.longTitleFullText = true
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: longTitle,
      preview_title: longTitle,
      create_time: 1784995200,
      author: {
        nickname: '长视频作者',
        sec_uid: 'long-video-sec',
        avatar_thumb: { url_list: ['https://example.com/long-video-author.jpg'] }
      },
      video: {
        duration: 120000,
        width: 1080,
        height: 1920,
        ratio: '1080p',
        animated_cover: { url_list: ['https://example.com/long-video-cover.jpg'] },
        cover_original_scale: { url_list: ['https://example.com/long-video-cover.jpg'] },
        cover: { url_list: ['https://example.com/long-video-cover.jpg'] },
        play_addr: { uri: 'douyin-video-uri' },
        bit_rate: [{
          FPS: 30,
          bit_rate: 1000,
          gear_name: 'normal_1080',
          quality_type: 1080,
          play_addr: {
            data_size: 1024,
            url_list: ['https://example.com/long-video.mp4'],
            width: 1080,
            height: 1920
          }
        }]
      }
    }))
    const event = { messageId: 'msg-long-video', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/long-text-work',
      expect.objectContaining({
        text: longTitle,
        work_type: '视频',
        author: expect.objectContaining({ name: '长视频作者' }),
        video: expect.objectContaining({ duration: 120000, width: 1080, height: 1920 })
      })
    )
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/videoInfo',
      expect.anything()
    )
    expect(state.fetchDouyinUserProfile).not.toHaveBeenCalled()
    expect(state.downloadVideo).toHaveBeenCalledWith(event, expect.objectContaining({
      video_url: 'https://example.com/long-video.mp4'
    }), expect.anything())
  })

  it('renders a long title card when video info is disabled', async () => {
    state.config.douyin.gallery.infoMode = 'text'
    state.config.douyin.gallery.sendContent = ['info', 'comment']
    const longTitle = '没有启用视频信息时，这段超过二十五个字的抖音标题也应该独立渲染全文卡片。'
    state.config.douyin.video.longTitleFullText = true
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: longTitle,
      preview_title: longTitle
    }))
    const event = { messageId: 'msg-long-without-info', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/long-text-work',
      expect.objectContaining({ text: longTitle })
    )
    expect(state.fetchDouyinUserProfile).not.toHaveBeenCalled()
  })

  it('keeps titles below a raised custom threshold on the existing info card', async () => {
    const title = '字'.repeat(30)
    state.config.douyin.video.sendContent = ['info']
    state.config.douyin.video.longTitleFullText = true
    state.config.douyin.video.longTitleThreshold = 40
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: title,
      preview_title: title
    }))
    const event = { messageId: 'msg-custom-threshold-high', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/videoInfo',
      expect.objectContaining({ desc: title })
    )
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.anything()
    )
  })

  it('renders titles above a lowered custom threshold without video info enabled', async () => {
    const title = '跟我回去吧 小师弟#师妹 #古风 #剑修'
    state.config.douyin.video.longTitleFullText = true
    state.config.douyin.video.longTitleThreshold = 10
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: title,
      preview_title: title
    }))
    const event = { messageId: 'msg-custom-threshold-low', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/long-text-work',
      expect.objectContaining({ text: title })
    )
    expect(state.fetchDouyinUserProfile).not.toHaveBeenCalled()
  })

  it('keeps short Douyin video titles on the existing info card', async () => {
    state.config.douyin.video.sendContent = ['info']
    const event = { messageId: 'msg-short-video', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/videoInfo',
      expect.objectContaining({ desc: '抖音视频标题' })
    )
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.anything()
    )
  })

  it('keeps long titles on the existing info card when the full text switch is disabled', async () => {
    const longTitle = '完整标题开关关闭时，这段超过二十五个字的抖音作品仍然应走原有的视频信息卡。'
    state.config.douyin.video.sendContent = ['info']
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: longTitle,
      preview_title: longTitle
    }))
    const event = { messageId: 'msg-long-info-card', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/videoInfo',
      expect.objectContaining({ desc: longTitle })
    )
    expect(state.fetchDouyinUserProfile).toHaveBeenCalledTimes(1)
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.anything()
    )
  })

  it('does not request a profile for the reproduced 20-grapheme title when video info is disabled', async () => {
    const shortTitle = '跟我回去吧 小师弟#师妹 #古风 #剑修'
    state.config.douyin.video.longTitleFullText = true
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: shortTitle,
      preview_title: shortTitle
    }))
    const event = { messageId: 'msg-short-without-info', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.fetchDouyinUserProfile).not.toHaveBeenCalled()
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/videoInfo',
      expect.anything()
    )
  })

  it('keeps long Douyin titles in the configured text info mode when the full text switch is disabled', async () => {
    const longTitle = '文本模式下这段超过二十五个字的抖音作品标题仍然应该沿用现有文本输出配置'
    state.config.douyin.video.sendContent = ['info']
    state.config.douyin.video.infoMode = 'text'
    state.config.douyin.video.textFields = ['title', 'author', 'stats']
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: longTitle,
      preview_title: longTitle
    }))
    const event = { messageId: 'msg-long-text-mode', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.anything()
    )
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/videoInfo',
      expect.anything()
    )
    expect(event.reply).toHaveBeenCalled()
  })

  it('sends the complete long title directly in text mode without rendering or fetching a profile', async () => {
    const longTitle = '第一行是超过阈值的完整抖音标题内容，不能被文本模式压缩。\n第二行也必须原样保留。'
    state.config.douyin.video.longTitleFullText = true
    state.config.douyin.video.infoMode = 'text'
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      desc: longTitle,
      preview_title: longTitle
    }))
    const event = { messageId: 'msg-long-direct-text', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(event.reply).toHaveBeenCalledWith(longTitle)
    expect(state.render).not.toHaveBeenCalled()
    expect(state.fetchDouyinUserProfile).not.toHaveBeenCalled()
  })

  it('uses direct cdn urls for html-first Douyin note videos when uri is unavailable', async () => {
    const noteVideoUrl = 'https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/test-video?is_ssr=1&temp=1'
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      share_url: 'https://www.douyin.com/note/123',
      video: {
        play_addr: {
          uri: '',
          data_size: 1024,
          url_list: [noteVideoUrl]
        },
        bit_rate: [{
          FPS: 30,
          bit_rate: 1000,
          gear_name: 'normal_720',
          quality_type: 720,
          play_addr: {
            data_size: 1024,
            url_list: [noteVideoUrl],
            width: 1080,
            height: 1920
          }
        }]
      }
    }))
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.downloadVideo).toHaveBeenCalledWith(event, expect.objectContaining({
      video_url: noteVideoUrl
    }), expect.anything())
  })

  it('passes backup CDN candidates to Douyin video downloads', async () => {
    const primaryUrl = 'https://cdn.example.com/douyin-main.mp4'
    const backupUrl = 'https://cdn.example.com/douyin-backup.mp4'
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      video: {
        play_addr: {
          uri: 'douyin-video-uri',
          data_size: 1024,
          url_list: [primaryUrl, backupUrl]
        },
        bit_rate: [{
          FPS: 30,
          bit_rate: 1000,
          gear_name: 'normal_720',
          quality_type: 720,
          play_addr: {
            data_size: 1024,
            url_list: [primaryUrl, backupUrl],
            width: 1080,
            height: 1920
          }
        }]
      }
    }))
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.networkGetLongLink).not.toHaveBeenCalled()
    expect(state.downloadVideo).toHaveBeenCalledWith(event, expect.objectContaining({
      video_url: primaryUrl,
      backupUrls: expect.arrayContaining([backupUrl]),
      networkOptions: { proxy: false }
    }), expect.anything())
  })

  it('resolves wrapped-only Douyin video urls to direct links before downloading', async () => {
    const wrappedUrl = 'https://aweme.snssdk.com/aweme/v1/playwm/?line=0&ratio=720p&video_id=v1e00fgi0000wrapped'
    const normalizedPlayUrl = 'https://aweme.snssdk.com/aweme/v1/play/?video_id=v1e00fgi0000wrapped&ratio=1080p&line=0'
    const resolvedDirectUrl = 'https://v3-web.douyinvod.com/v1e00fgi0000wrapped/direct.mp4'
    state.networkGetLongLink.mockResolvedValueOnce(resolvedDirectUrl)
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      video: {
        play_addr: {
          uri: 'v1e00fgi0000wrapped',
          data_size: 1024,
          url_list: [wrappedUrl]
        },
        bit_rate: [{
          FPS: 30,
          bit_rate: 1000,
          gear_name: 'normal_720',
          quality_type: 720,
          play_addr: {
            data_size: 1024,
            url_list: [wrappedUrl],
            width: 1080,
            height: 1920
          }
        }]
      }
    }))
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.networkGetLongLink).toHaveBeenCalledWith(normalizedPlayUrl)
    expect(state.networkGetLongLink).toHaveBeenCalledWith(wrappedUrl)
    expect(state.downloadVideo).toHaveBeenCalledWith(event, expect.objectContaining({
      video_url: resolvedDirectUrl,
      backupUrls: [normalizedPlayUrl, wrappedUrl],
      networkOptions: { proxy: false }
    }), expect.anything())
  })

  it('replies Douyin title for image works', async () => {
    const event = {
      messageId: 'msg-1',
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    const handler = new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }) as any
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: '123',
      aweme_type: 68,
      desc: '抖音图集正文',
      preview_title: '抖音图集标题',
      is_slides: false,
      images: [{ clip_type: 2, url_list: ['https://example.com/dy-1.jpg', 'https://example.com/dy-2.jpg', 'https://example.com/dy-3.jpg'] }],
      share_url: 'https://www.douyin.com/note/123',
      statistics: {},
      suggest_words: { suggest_words: [] },
      author: {
        nickname: '抖音图集作者',
        avatar_thumb: { url_list: ['https://example.com/author.jpg'] }
      }
    }))

    await handler.DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(event.reply).toHaveBeenCalledWith('【抖音】抖音图集作者：抖音图集正文')
  })

  it('跳过坏 HEIC，向 OneBot 发送 JPEG 且不把 data URL 交给图片下载器', async () => {
    state.config.douyin.gallery.sendContent = ['images']
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_type: 68,
      images: [
        { clip_type: 2, url_list: ['data:image/heic;base64,YmFk'] },
        { clip_type: 2, url_list: [douyinHeicDataUrl] }
      ],
      music: undefined
    }))
    const reply = vi.fn(async () => ({ messageId: 'image-1' }))
    const event = { messageId: 'msg-1', reply } as unknown as Message
    const task = { type: 'one_work', aweme_id: '123' } as const
    await new DouYin(event, task).DouyinHandler(task)
    expect(reply).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'image', url: expect.stringMatching(/^base64:\/\/\/9j\//) }))
    expect(processImageUrl).not.toHaveBeenCalled()
  })

  it('选档先满足画质和大小，再在同档优先 H.264，并保留原数组', () => {
    const variants = [
      { gear_name: 'normal_1080', is_bytevc1: 1, play_addr: { data_size: 4 * 1024 * 1024 } },
      { gear_name: 'normal_1080', is_bytevc1: 0, play_addr: { data_size: 5 * 1024 * 1024 } },
      { gear_name: 'normal_720', is_bytevc1: 0, play_addr: { data_size: 2 * 1024 * 1024 } }
    ].map((entry, index) => ({
      ...entry, format: 'mp4',
      play_addr: { ...entry.play_addr, url_list: [`https://example.com/v${index}.mp4`] }
    })) as Parameters<typeof douyinProcessVideos>[0]
    const before = [...variants]
    expect(douyinProcessVideos(variants, '1080p', 5)).toEqual([variants[1]])
    expect(douyinProcessVideos(variants, 'adapt', 4)).toEqual([variants[0]])
    expect(variants).toEqual(before)
  })

  it('同源 CDN 镜像使用相同缓存身份，换编码或画质时更换身份', async () => {
    const event = { messageId: 'msg-1', reply: vi.fn() } as unknown as Message
    const task = { type: 'one_work', aweme_id: '123' } as const
    const handler = new DouYin(event, task)
    const variants = [
      ['https://first.example.com/media.mp4', 'normal_720', 0],
      ['https://mirror.example.com/media.mp4', 'normal_720', 0],
      ['https://mirror.example.com/media.mp4', 'normal_720', 1],
      ['https://mirror.example.com/media.mp4', 'normal_1080', 0]
    ] as const
    for (const [url, gear_name, is_bytevc1] of variants) {
      state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
        video: {
          bit_rate: [{
            gear_name, is_bytevc1, format: 'mp4', bit_rate: 1000,
            play_addr: { url_list: [url], uri: url, data_size: 1024 }
          }]
        }
      }))
      await handler.DouyinHandler(task)
    }
    const calls = state.downloadVideo.mock.calls
    expect(calls.map(call => call[1].video_url)).toEqual(variants.map(variant => variant[0]))
    const [first, mirror, hevc, high] = calls.map(call => call[1].cacheIdentity.key)
    expect(first).toBe(mirror)
    expect(new Set([first, hevc, high]).size).toBe(3)
    expect(calls.every(call => call[2].forceH264)).toBe(true)
  })

  it('does not reply Douyin title for image works when image type is disabled', async () => {
    const event = {
      messageId: 'msg-1',
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    const handler = new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音', ['video'])
    }) as any
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: '123',
      aweme_type: 68,
      desc: '抖音图集正文',
      preview_title: '抖音图集标题',
      is_slides: false,
      images: [{ clip_type: 2, url_list: ['https://example.com/dy-1.jpg', 'https://example.com/dy-2.jpg', 'https://example.com/dy-3.jpg'] }],
      share_url: 'https://www.douyin.com/note/123',
      statistics: {},
      suggest_words: { suggest_words: [] },
      author: {
        nickname: '抖音图集作者',
        avatar_thumb: { url_list: ['https://example.com/author.jpg'] }
      }
    }))

    await handler.DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(event.reply).not.toHaveBeenCalledWith('【抖音】抖音图集作者：抖音图集正文')
  })

  it.each([true, false])('keeps live-photo artifacts with a paragraph card and respects the save tip switch (%s)', async tip => {
    const longLivePhotoText = '这是一条超过二十五个字的抖音实况图说明，用来确认卡片切换后派生的实况照片仍然完整发送'
    state.config.app.livePhotoMode = 'livephoto_only'
    state.config.app.livePhotoTip = tip
    state.config.douyin.gallery.sendContent = ['images']
    state.config.douyin.gallery.longTitleFullText = true
    state.buildGoogleMotionPhoto.mockResolvedValueOnce(true)
    const event = {
      messageId: 'msg-1',
      reply: vi.fn(async () => ({ messageId: 'reply-1' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-1' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    const handler = new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音', ['image'])
    }) as any
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: '123',
      aweme_type: 68,
      desc: longLivePhotoText,
      preview_title: longLivePhotoText,
      is_slides: true,
      images: [{
        clip_type: 5,
        url_list: ['https://example.com/live-cover.jpg'],
        video: {
          play_addr_h264: {
            uri: 'livephoto-uri',
            url_list: ['https://example.com/livephoto.mp4']
          }
        }
      }],
      share_url: 'https://www.douyin.com/note/123',
      statistics: {},
      suggest_words: { suggest_words: [] },
      author: {
        nickname: '抖音实况图作者',
        avatar_thumb: { url_list: ['https://example.com/author.jpg'] }
      }
    }))

    await handler.DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.downloadFile).toHaveBeenCalledWith(
      'https://example.com/livephoto.mp4',
      expect.objectContaining({
        headers: expect.objectContaining({
          Referer: 'https://www.douyin.com',
          Cookie: 'douyin-cookie'
        })
      })
    )
    expect(state.buildGoogleMotionPhoto).toHaveBeenCalledWith(expect.objectContaining({
      imagePath: '/tmp/file',
      videoPath: '/tmp/file'
    }))
    const livePhoto = expect.objectContaining({ type: 'image', url: expect.stringMatching(/^file:\/\/.*MVIMG_/) })
    if (tip) {
      expect(event.bot.sendForwardMsg).toHaveBeenCalledWith(event.contact, expect.arrayContaining([livePhoto]), expect.anything())
      expect(state.render).toHaveBeenCalledWith(event, 'other/live-photo-tip', expect.anything())
    } else {
      expect(event.reply).toHaveBeenCalledWith(livePhoto)
      expect(state.render).not.toHaveBeenCalledWith(event, 'other/live-photo-tip', expect.anything())
    }
    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/long-text-work',
      expect.objectContaining({ text: longLivePhotoText, work_type: '合辑' })
    )
  })

  it('uses the long text card for HTML-first notes without losing original images or bgm', async () => {
    const longGraphicText = '妈妈说其实当时我出生的时候爷爷不高兴因为我是个女孩。\n后来我才明白，她讲的是一段很长、也很真实的家庭记忆。'
    state.config.douyin.gallery.sendContent = ['images', 'info', 'bgm']
    state.config.douyin.gallery.longTitleFullText = true
    const tempDir = fs.mkdtempSync(join(tmpdir(), 'douyin-note-static-bgm-'))
    onTestFinished(() => fs.rmSync(tempDir, { recursive: true, force: true }))
    const audioPath = join(tempDir, 'audio.mp3')
    fs.writeFileSync(audioPath, 'stub-audio')
    state.downloadFile.mockResolvedValue({ filepath: audioPath, totalBytes: 1024 })
    const event = {
      messageId: 'msg-1',
      reply: vi.fn(async () => ({ messageId: 'reply-1' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-1' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any

    const routerData = {
      loaderData: {
        'note_(id)/page': {
          videoInfoRes: {
            item_list: [{
              aweme_id: 'note-static-001',
              aweme_type: 0,
              desc: longGraphicText,
              preview_title: longGraphicText,
              share_url: 'https://www.douyin.com/note/note-static-001',
              create_time: 1710000275,
              author: {
                nickname: '图文作者',
                sec_uid: 'sec_note_static',
                avatar_thumb: {
                  url_list: ['https://example.com/avatar-note-static.jpg']
                }
              },
              statistics: {},
              images: [{
                url_list: [
                  'https://example.com/note-static-1.jpg',
                  'https://example.com/note-static-1@2x.jpg',
                  'https://example.com/note-static-1@3x.jpg'
                ],
                download_url_list: ['https://example.com/note-static-1.jpg'],
                width: 1080,
                height: 1440,
                clip_type: 2
              }, {
                url_list: [
                  'https://example.com/note-static-2.jpg',
                  'https://example.com/note-static-2@2x.jpg',
                  'https://example.com/note-static-2@3x.jpg'
                ],
                download_url_list: ['https://example.com/note-static-2.jpg'],
                width: 1080,
                height: 1440,
                clip_type: 2
              }],
              video: {
                duration: 12000,
                width: 720,
                height: 1280,
                ratio: '720:1280',
                play_addr: {
                  uri: 'https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/top-level-note-video',
                  url_list: ['https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/top-level-note-video?foo=1'],
                  width: 720,
                  height: 1280
                },
                cover: {
                  url_list: ['https://example.com/note-video-cover.jpg']
                }
              },
              music: {
                author: '配乐作者',
                title: '配乐标题',
                play_url: {
                  uri: '7634223845754407716',
                  url_list: ['https://example.com/note-static-bgm.mp3']
                },
                extra: JSON.stringify({
                  original_song_url: 'https://example.com/note-static-bgm.mp3?fallback=1'
                })
              }
            }]
          }
        }
      }
    }
    const html = `
      <script>
        window._ROUTER_DATA = ${JSON.stringify(routerData)}
      </script>
    `
    const htmlWork = parseDouyinHtmlWork(html, {
      awemeId: 'note-static-001',
      typeHint: 'note',
      url: 'https://www.douyin.com/note/note-static-001'
    })
    const workData = buildDouyinWorkResultFromHtmlWork(htmlWork)
    state.fetchDouyinOneWork.mockResolvedValueOnce({
      htmlWork,
      workData,
      source: 'html',
      enrichment: null
    })

    await new DouYin(event, { type: 'one_work', aweme_id: 'note-static-001' } as any, {
      plainVideoTitle: createContext(true, '抖音', ['image'])
    }).DouyinHandler({ type: 'one_work', aweme_id: 'note-static-001' } as any)

    expect(state.downloadVideo).not.toHaveBeenCalled()
    expect(event.reply).toHaveBeenCalledWith(`【抖音】图文作者：${longGraphicText.replace(/\s+/g, ' ')}`)
    expect(event.bot.sendForwardMsg).toHaveBeenCalledWith(
      event.contact,
      expect.arrayContaining([
        expect.objectContaining({ type: 'image', url: 'https://example.com/note-static-1@3x.jpg' }),
        expect.objectContaining({ type: 'image', url: 'https://example.com/note-static-2@3x.jpg' })
      ]),
      expect.anything()
    )
    expect(event.reply).toHaveBeenCalledWith(expect.objectContaining({
      type: 'record',
      url: expect.stringContaining('base64://')
    }))
    expect(state.render).toHaveBeenCalledWith(
      event,
      'douyin/long-text-work',
      expect.objectContaining({
        text: longGraphicText,
        work_type: '图集',
        image_url: 'https://example.com/note-static-1.jpg',
        music: expect.objectContaining({ title: '配乐标题', author: '配乐作者' })
      })
    )
    expect(state.downloadFile).toHaveBeenCalledWith(
      'https://example.com/note-static-bgm.mp3',
      expect.objectContaining({
        cacheIdentity: expect.objectContaining({
          key: 'douyin:one_work:note-static-001:music:0',
          scope: 'media'
        })
      })
    )
  })

  it('replies Douyin article works with article render card in image mode', async () => {
    state.config.douyin.video.sendContent = ['video']
    state.config.douyin.video.infoMode = 'text'
    state.config.douyin.video.longTitleFullText = true
    state.config.douyin.article.sendContent = ['content']
    state.render.mockResolvedValue(['rendered-article-card'])
    const event = {
      messageId: 'msg-article-1',
      reply: vi.fn(async () => ({ messageId: 'reply-article-1' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-article-1' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any

    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: 'article-001',
      aweme_type: 163,
      desc: '文章摘要',
      preview_title: '文章标题',
      share_url: 'https://www.douyin.com/article/article-001',
      article_info: {
        article_title: '文章标题',
        article_content: JSON.stringify({ markdown: '正文内容' }),
        fe_data: JSON.stringify({
          image_list: [{ url: 'https://example.com/article-image-1.jpg' }]
        })
      },
      video: {
        origin_cover: {
          url_list: [douyinHeicDataUrl],
          width: 1080,
          height: 1440
        },
        cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        cover_original_scale: {
          url_list: ['https://example.com/article-cover.jpg'],
          width: 1080,
          height: 1440
        },
        animated_cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        dynamic_cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        bit_rate: []
      }
    }))

    await new DouYin(event, { type: 'one_work', aweme_id: 'article-001' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: 'article-001' } as any)

    expect(state.render).toHaveBeenCalledWith(
      expect.anything(),
      'douyin/article-work',
      expect.objectContaining({
        title: '文章标题',
        markdown: '正文内容',
        cover_url: expect.stringMatching(/^data:image\/jpeg;base64,/),
        images: [
          expect.objectContaining({
            high_image_url: 'https://example.com/article-image-1.jpg',
            origin_image_url: 'https://example.com/article-image-1.jpg'
          })
        ]
      })
    )
    expect(event.reply).toHaveBeenCalledWith(['rendered-article-card'])
    expect(event.reply).not.toHaveBeenCalledWith(expect.objectContaining({
      type: 'record'
    }))
  })

  it('passes normalized markdown to Douyin article render cards for html-first article payloads', async () => {
    state.config.douyin.article.sendContent = ['content']
    state.render.mockResolvedValue(['rendered-article-card'])
    const rawMarkdown = '# 一级标题\n\n第一段正文\n\n第二段正文\n\n![配图](https://example.com/article-md-image.jpg width=1080 height=1440)'
    const rawArticleContent = JSON.stringify({
      markdown: rawMarkdown,
      text: '这是不该传给渲染层的 JSON 包裹文本'
    })
    const event = {
      messageId: 'msg-article-html-1',
      reply: vi.fn(async () => ({ messageId: 'reply-article-html-1' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-article-html-1' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any

    const htmlWork = buildDouyinHtmlWorkFromAwemeDetail({
      aweme_id: 'article-html-001',
      aweme_type: 163,
      desc: '文章摘要',
      preview_title: '文章标题',
      share_url: 'https://www.douyin.com/article/article-html-001',
      article_info: {
        article_title: '文章标题',
        article_content: rawArticleContent,
        fe_data: JSON.stringify({
          image_list: [{ url: 'https://example.com/article-image-1.jpg' }]
        })
      },
      images: [{
        url_list: ['https://example.com/article-image-1.jpg']
      }]
    }, {
      awemeId: 'article-html-001',
      typeHint: 'article',
      url: 'https://www.douyin.com/article/article-html-001'
    })

    state.fetchDouyinOneWork.mockResolvedValueOnce({
      htmlWork,
      workData: buildDouyinWorkResultFromHtmlWork(htmlWork!),
      source: 'html',
      enrichment: null
    })

    await new DouYin(event, { type: 'one_work', aweme_id: 'article-html-001' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: 'article-html-001' } as any)

    expect(state.render).toHaveBeenCalledWith(
      expect.anything(),
      'douyin/article-work',
      expect.objectContaining({
        title: '文章标题',
        markdown: rawMarkdown
      })
    )
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/article-work',
      expect.objectContaining({
        markdown: rawArticleContent
      })
    )
  })

  it('falls back to article head poster when rendering Douyin article cards', async () => {
    state.config.douyin.article.sendContent = ['content']
    state.render.mockResolvedValue(['rendered-article-head-poster-card'])
    const event = {
      messageId: 'msg-article-2',
      reply: vi.fn(async () => ({ messageId: 'reply-article-2' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-article-2' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any

    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: 'article-002',
      aweme_type: 163,
      desc: '文章摘要',
      preview_title: '文章标题',
      share_url: 'https://www.douyin.com/article/article-002',
      article_info: {
        article_title: '文章标题',
        article_content: JSON.stringify({
          markdown: '正文内容',
          head_poster_list: {
            url_list: ['https://example.com/article-head-poster-from-content.jpg']
          }
        }),
        fe_data: JSON.stringify({
          image_list: [],
          head_poster_list: {
            url_list: ['https://example.com/article-head-poster.jpg']
          }
        })
      },
      video: {
        origin_cover: {
          url_list: ['https://example.com/article-cover.jpg'],
          width: 1080,
          height: 1440
        },
        cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        cover_original_scale: {
          url_list: ['https://example.com/article-cover.jpg'],
          width: 1080,
          height: 1440
        },
        animated_cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        dynamic_cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        bit_rate: []
      }
    }))

    await new DouYin(event, { type: 'one_work', aweme_id: 'article-002' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: 'article-002' } as any)

    expect(state.render).toHaveBeenCalledWith(
      expect.anything(),
      'douyin/article-work',
      expect.objectContaining({
        cover_url: 'https://example.com/article-head-poster.jpg',
        images: [
          expect.objectContaining({
            high_image_url: 'https://example.com/article-head-poster.jpg',
            origin_image_url: 'https://example.com/article-head-poster.jpg'
          })
        ]
      })
    )
    expect(event.reply).toHaveBeenCalledWith(['rendered-article-head-poster-card'])
  })

  it('replies Douyin article works with text content in text mode and always includes body text', async () => {
    state.config.douyin.article.sendContent = ['content']
    state.config.douyin.article.infoMode = 'text'
    const event = {
      messageId: 'msg-article-3',
      reply: vi.fn(async () => ({ messageId: 'reply-article-3' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-article-3' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any

    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: 'article-003',
      aweme_type: 163,
      desc: '文章摘要回退',
      preview_title: '文章标题',
      share_url: 'https://www.douyin.com/article/article-003',
      statistics: {
        digg_count: 11,
        comment_count: 22,
        collect_count: 33,
        share_count: 44
      },
      author: {
        nickname: '文章作者',
        avatar_thumb: { url_list: ['https://example.com/article-author.jpg'] }
      },
      article_info: {
        article_title: '文章标题',
        article_content: JSON.stringify({ markdown: '这是文章正文第一段\n这是文章正文第二段' }),
        fe_data: JSON.stringify({
          image_list: [{ url: 'https://example.com/article-image-3.jpg' }]
        })
      },
      video: {
        origin_cover: {
          url_list: ['https://example.com/article-cover.jpg'],
          width: 1080,
          height: 1440
        },
        cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        cover_original_scale: {
          url_list: ['https://example.com/article-cover.jpg'],
          width: 1080,
          height: 1440
        },
        animated_cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        dynamic_cover: {
          url_list: ['https://example.com/article-cover.jpg']
        },
        bit_rate: []
      }
    }))

    await new DouYin(event, { type: 'one_work', aweme_id: 'article-003' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: 'article-003' } as any)

    const payload = event.reply.mock.calls[0]?.[0]
    const textPayload = Array.isArray(payload)
      ? payload.filter(item => item?.type === 'text').map(item => item.text).join('\n')
      : ''

    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/article-work',
      expect.anything()
    )
    expect(textPayload).toContain('标题: 文章标题')
    expect(textPayload).toContain('作者: 文章作者')
    expect(textPayload).toContain('这是文章正文第一段')
    expect(textPayload).toContain('这是文章正文第二段')
    expect(textPayload).toContain('点赞')
  })

  it('still sends a standalone bgm record for Douyin live-photo notes when bgm is enabled', async () => {
    state.config.douyin.video.sendContent = []
    state.config.douyin.gallery.sendContent = ['images', 'bgm']
    state.config.app.livePhotoMode = 'livephoto_only'
    const tempDir = fs.mkdtempSync(join(tmpdir(), 'douyin-live-note-bgm-'))
    onTestFinished(() => fs.rmSync(tempDir, { recursive: true, force: true }))
    const audioPath = join(tempDir, 'audio.mp3')
    fs.writeFileSync(audioPath, 'stub-live-note-audio')
    state.downloadFile.mockImplementation(async (url: string) => {
      if (url.includes('.mp3')) {
        return { filepath: audioPath, totalBytes: 1024 }
      }
      return { filepath: `/tmp/${url.split('/').pop() ?? 'media'}`, totalBytes: 1024 }
    })
    const event = {
      messageId: 'msg-live-note-1',
      reply: vi.fn(async () => ({ messageId: 'reply-live-note-1' })),
      bot: {
        account: { name: 'bot', selfId: 'bot' },
        sendForwardMsg: vi.fn(async () => ({ messageId: 'forward-live-note-1' }))
      },
      contact: { scene: 'group', peer: 'group-1' },
      sender: { userId: 'u1', nick: 'nick' }
    } as any

    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: 'note-live-001',
      aweme_type: 68,
      desc: '实况图正文',
      preview_title: '实况图标题',
      is_slides: true,
      share_url: 'https://www.douyin.com/note/note-live-001',
      music: {
        author: '配乐作者',
        title: '配乐标题',
        play_url: {
          uri: 'https://example.com/note-live-bgm.mp3'
        }
      },
      images: [{
        clip_type: 5,
        url_list: ['https://example.com/note-live-cover.jpg'],
        video: {
          play_addr_h264: {
            uri: 'note-live-uri',
            url_list: ['https://example.com/note-live.mp4']
          }
        }
      }]
    }))

    await new DouYin(event, { type: 'one_work', aweme_id: 'note-live-001' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: 'note-live-001' } as any)

    expect(event.reply).toHaveBeenCalledWith(expect.objectContaining({
      type: 'record',
      url: expect.stringContaining('base64://')
    }))
  })

  it('starts Douyin video download before rendering comments when both are enabled', async () => {
    state.config.douyin.video.sendContent = ['comment', 'video']
    const order: string[] = []
    state.downloadVideo.mockImplementation(async () => {
      order.push('video')
      return true
    })
    state.render.mockImplementation(async (_event, template) => {
      if (template === 'douyin/comment') order.push('comment')
      return ['rendered-image']
    })
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(order).toEqual(['video', 'comment'])
  })

  it('falls back to direct share urls in Douyin comment render when video uri is polluted by a cdn url', async () => {
    const noteVideoUrl = 'https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/test-video?is_ssr=1&temp=1'
    state.config.douyin.video.sendContent = ['comment']
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      share_url: 'https://www.douyin.com/note/123',
      video: {
        play_addr: {
          uri: 'https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/test-video',
          data_size: 1024,
          url_list: [noteVideoUrl]
        },
        bit_rate: [{
          FPS: 30,
          bit_rate: 1000,
          gear_name: 'normal_720',
          quality_type: 720,
          play_addr: {
            data_size: 1024,
            url_list: [noteVideoUrl],
            width: 1080,
            height: 1920
          }
        }]
      }
    }))
    state.render.mockResolvedValue([{ type: 'image', url: 'rendered-comment-card' }])
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    const commentRenderCall = state.render.mock.calls.find((call) => call[1] === 'douyin/comment')
    expect(commentRenderCall?.[2]).toMatchObject({
      share_url: noteVideoUrl
    })
    expect(String(commentRenderCall?.[2]?.share_url)).not.toContain('video_id=http')
  })

  it.each([[68, 'note'], [163, 'article']] as const)('使用抖音非视频评论二维码的规范 %s / %s 链接', async (workType, route) => {
    state.config.douyin.gallery.sendContent = ['comment']
    state.config.douyin.article.sendContent = ['comment']
    const awemeId = '7491234567890000001'
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      aweme_id: awemeId,
      aweme_type: workType,
      share_url: 'https://v.douyin.com/raw-share/?query=unneeded',
      video: { bit_rate: [] },
      ...(route === 'article' ? { article_info: { article_title: '标题', article_content: '文章正文' } } : {
        images: [{ url_list: ['https://example.com/note.jpg'] }]
      })
    }))
    type HandlerEvent = ConstructorParameters<typeof DouYin>[0]
    const event = { reply: vi.fn() } as unknown as HandlerEvent
    const id = { type: 'one_work' as const, aweme_id: awemeId }
    await new DouYin(event, id, { plainVideoTitle: createContext(false, '抖音') }).DouyinHandler(id)

    expect(state.render.mock.calls.find(call => call[1] === 'douyin/comment')?.[2]).toMatchObject({
      share_url: `https://www.douyin.com/${route}/${awemeId}`
    })
  })

  it('uses the unwrapped direct video url for Douyin note-video downloads', async () => {
    const directUrl = 'https://sf6-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/oA1uoDVLXAUIrBiszAxMNjNQBCWmwvfELEYBi3'
    const wrappedUrl = `${'https://aweme.snssdk.com/aweme/v1/playwm/?video_id='}${directUrl}&ratio=720p&line=0`
    state.config.douyin.video.sendContent = ['video']
    state.fetchDouyinOneWork.mockResolvedValueOnce(createDouyinOneWorkResult({
      share_url: 'https://www.douyin.com/note/123',
      video: {
        play_addr: {
          uri: directUrl,
          data_size: 1024,
          url_list: [wrappedUrl]
        },
        bit_rate: [{
          FPS: 30,
          bit_rate: 1000,
          gear_name: 'normal_720',
          quality_type: 720,
          play_addr: {
            data_size: 1024,
            url_list: [wrappedUrl],
            width: 1080,
            height: 1920
          }
        }]
      }
    }))
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(true, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(state.downloadVideo).toHaveBeenCalledWith(
      event,
      expect.objectContaining({
        video_url: directUrl
      }),
      expect.anything()
    )
  })

  it('replies Xiaohongshu title for video notes', async () => {
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new Xiaohongshu(event, { type: 'note', note_id: 'note-1', xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(true, '小红书')
    }).XiaohongshuHandler({ type: 'note', note_id: 'note-1', xsec_token: 'token' } as any)

    expect(event.reply).toHaveBeenCalledWith('【小红书】小红书作者：小红书视频标题')
    expect(state.downloadVideo).toHaveBeenCalled()
  })

  it('selects Xiaohongshu video streams from EF codec buckets', () => {
    const selectedVideo = xiaohongshuProcessVideos({
      EF4: [{
        master_url: 'https://example.com/xhs-ef4.mp4',
        backup_urls: ['https://example.com/xhs-ef4-backup.mp4'],
        stream_desc: 'WM_X264_MP4_web',
        video_codec: 'EF4',
        width: 576,
        height: 1024,
        size: 958688
      }],
      EF5: [{
        master_url: 'https://example.com/xhs-ef5.mp4',
        backup_urls: ['https://example.com/xhs-ef5-backup.mp4'],
        stream_desc: 'WEB_309',
        video_codec: 'EF5',
        width: 576,
        height: 1024,
        size: 760294
      }]
    }, 'adapt', 100)

    expect(selectedVideo).toMatchObject({
      master_url: 'https://example.com/xhs-ef4.mp4',
      backup_urls: ['https://example.com/xhs-ef4-backup.mp4']
    })
  })

  it('downloads an EF codec stream when the cached parsed post has no usable video', async () => {
    const noteId = 'note-video-ef4'
    state.fetchXhsNoteBundle.mockResolvedValueOnce({
      data: {
        data: {
          items: [{
            note_card: {
              title: 'EF4 视频笔记',
              desc: 'desc',
              note_id: noteId,
              interact_info: {},
              user: { nickname: '小红书作者' },
              image_list: [],
              time: 0,
              ip_location: '',
              video: {
                media: {
                  stream: {
                    EF4: [{
                      master_url: 'https://example.com/xhs-ef4.mp4',
                      backup_urls: ['https://example.com/xhs-ef4-backup.mp4'],
                      stream_desc: 'WM_X264_MP4_web',
                      video_codec: 'EF4',
                      width: 576,
                      height: 1024,
                      size: 958688
                    }]
                  }
                }
              }
            }
          }]
        }
      }
    })
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new Xiaohongshu(event, {
      type: 'note',
      note_id: noteId,
      xsec_token: 'token'
    } as any).XiaohongshuHandler({
      type: 'note',
      note_id: noteId,
      xsec_token: 'token'
    } as any)

    expect(state.downloadVideo).toHaveBeenCalledWith(
      event,
      expect.objectContaining({
        video_url: 'https://example.com/xhs-ef4.mp4',
        backupUrls: ['https://example.com/xhs-ef4-backup.mp4'],
        knownFileSizeBytes: 958688
      }),
      { message_id: 'msg-1' }
    )
    expect(event.reply).not.toHaveBeenCalledWith({ type: 'video', url: undefined })
  })

  it('rejects Xiaohongshu video notes without any usable video URL', async () => {
    const noteId = 'note-video-without-url'
    state.fetchXhsNoteBundle.mockResolvedValueOnce({
      data: {
        data: {
          items: [{
            note_card: {
              title: '无地址视频笔记',
              desc: 'desc',
              note_id: noteId,
              interact_info: {},
              user: { nickname: '小红书作者' },
              image_list: [],
              time: 0,
              ip_location: '',
              video: {
                media: {
                  stream: {
                    EF6: []
                  }
                }
              }
            }
          }]
        }
      }
    })
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await expect(new Xiaohongshu(event, {
      type: 'note',
      note_id: noteId,
      xsec_token: 'token'
    } as any).XiaohongshuHandler({
      type: 'note',
      note_id: noteId,
      xsec_token: 'token'
    } as any)).rejects.toThrow('小红书视频地址为空')

    expect(event.reply).not.toHaveBeenCalledWith({ type: 'video', url: undefined })
    expect(state.downloadVideo).not.toHaveBeenCalled()
  })

  it('replies Xiaohongshu title for image notes', async () => {
    state.config.xiaohongshu.sendContent = ['image']
    const noteId = 'note-image-1'
    const event = {
      messageId: 'msg-1',
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    const handler = new Xiaohongshu(event, { type: 'note', note_id: noteId, xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(true, '小红书')
    }) as any
    state.fetchXhsNoteBundle.mockResolvedValueOnce({
      data: {
        data: {
          items: [{
            note_card: {
              title: '小红书图文标题',
              desc: 'desc',
              note_id: noteId,
              interact_info: {},
              user: { nickname: '小红书图文作者' },
              image_list: [{ url_default: 'https://example.com/xhs-image.jpg' }],
              time: 0,
              ip_location: ''
            }
          }]
        }
      }
    })

    await handler.XiaohongshuHandler({ type: 'note', note_id: noteId, xsec_token: 'token' } as any)

    expect(event.reply).toHaveBeenCalledWith(expect.stringMatching(/^【小红书】/))
    expect(event.reply).toHaveBeenCalledWith({ type: 'image', url: 'https://example.com/xhs-image.jpg' })
  })

  it('does not reply Xiaohongshu title for image notes when image type is disabled', async () => {
    state.config.xiaohongshu.sendContent = ['image']
    const noteId = 'note-image-2'
    const event = {
      messageId: 'msg-1',
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    const handler = new Xiaohongshu(event, { type: 'note', note_id: noteId, xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(true, '小红书', ['video'])
    }) as any
    state.fetchXhsNoteBundle.mockResolvedValueOnce({
      data: {
        data: {
          items: [{
            note_card: {
              title: '小红书图文标题',
              desc: 'desc',
              note_id: noteId,
              interact_info: {},
              user: { nickname: '小红书图文作者' },
              image_list: [{ url_default: 'https://example.com/xhs-image.jpg' }],
              time: 0,
              ip_location: ''
            }
          }]
        }
      }
    })

    await handler.XiaohongshuHandler({ type: 'note', note_id: noteId, xsec_token: 'token' } as any)

    expect(event.reply).not.toHaveBeenCalledWith('【小红书】小红书图文作者：小红书图文标题')
  })

  it.each(['no-stream', 'download-fails', 'transcode-fails', 'single-video', 'send-fails', 'cover-fails'] as const)(
    'sends and cleans Xiaohongshu live photo media when %s',
    async scenario => {
      const tempRoot = fs.mkdtempSync(join(tmpdir(), 'kkk-xhs-live-'))
      onTestFinished(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
      const { Common } = await import('@/module')
      const previousDirs = { ...Common.tempDri }
      Object.assign(Common.tempDri, { images: `${tempRoot}/`, video: `${tempRoot}/` })
      onTestFinished(() => Object.assign(Common.tempDri, previousDirs))
      const sharedPath = join(tempRoot, 'shared-cache.mp4')
      fs.writeFileSync(sharedPath, 'shared')
      const imageUrl = 'https://example.com/xhs-live.jpg'
      const videoUrl = 'https://example.com/xhs-live.mp4'
      state.config.app.livePhotoMode = scenario === 'cover-fails' ? 'video_and_livephoto' : 'video_only'
      state.config.xiaohongshu.sendContent = ['image']
      state.downloadFile.mockImplementation(async (url: string, options: { filepath: string }) => {
        fs.writeFileSync(options.filepath, 'download')
        if (scenario === 'download-fails' && url === videoUrl) throw new Error('download failed')
        return { filepath: url === videoUrl ? sharedPath : options.filepath, totalBytes: 8 }
      })
      state.loopVideoWithTransition.mockImplementation(async (options: { outputPath: string }) => {
        fs.writeFileSync(options.outputPath, 'transcode')
        if (scenario === 'transcode-fails') throw new Error('transcode failed')
        return { success: true }
      })
      state.buildGoogleMotionPhoto.mockImplementation(async (options: { outputPath: string }) => {
        fs.writeFileSync(options.outputPath, 'partial cover')
        return false
      })
      const image = { live_photo: true, url_default: imageUrl, stream: scenario === 'no-stream' ? {} : { h264: [{ master_url: videoUrl }] } }
      const noteId = `note-image-${scenario}`
      state.fetchXhsNoteBundle.mockResolvedValueOnce({
        data: { data: { items: [{ note_card: { note_id: noteId, title: '实况图', image_list: scenario === 'send-fails' ? [image, image] : [image] } }] } }
      })
      const reply = vi.fn(async () => ({ messageId: 'sent' }))
      const sendForwardMsg = vi.fn(async () => {
        if (scenario === 'send-fails') throw new Error('send failed')
        return { messageId: 'sent' }
      })
      const event = { reply, bot: { account: { name: 'bot', selfId: 'bot' }, sendForwardMsg } } as any
      const note = { type: 'note' as const, note_id: noteId, xsec_token: 'token' }
      const send = new Xiaohongshu(event, note).XiaohongshuHandler(note)

      if (scenario === 'send-fails') {
        await expect(send).rejects.toThrow('send failed')
      } else {
        await expect(send).resolves.toBe(true)
      }
      if (scenario === 'no-stream') expect(state.downloadFile).not.toHaveBeenCalled()
      if (scenario === 'single-video') {
        expect(reply.mock.calls).toEqual([[{ type: 'video', url: expect.stringMatching(/^file:\/\//) }]])
      }
      if (['no-stream', 'download-fails', 'transcode-fails'].includes(scenario)) {
        expect(reply.mock.calls).toEqual([[{ type: 'image', url: imageUrl }]])
      }
      if (scenario === 'cover-fails') {
        expect(sendForwardMsg.mock.calls[0]?.[1]).toEqual([
          { type: 'video', url: expect.stringMatching(/^file:\/\//) },
          { type: 'image', url: imageUrl }
        ])
      }
      expect(fs.readdirSync(tempRoot)).toEqual(['shared-cache.mp4'])
      expect(fs.readFileSync(sharedPath, 'utf8')).toBe('shared')
    }
  )

  it('replies Bilibili title for image dynamics', async () => {
    const dynamicId = 'dynamic-draw-title-1'
    const event = {
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    state.fetchBiliDynamicDetail.mockResolvedValueOnce(createBilibiliDrawDynamicDetailResult(dynamicId))

    await new Bilibili(event, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: dynamicId } as any)

    expect(event.reply).toHaveBeenCalledWith('【B站】主播：B站图文标题')
  })

  it('uses global pagination settings for Bilibili image dynamic cards', async () => {
    const dynamicId = 'dynamic-draw-render-1'
    const event = {
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    state.fetchBiliDynamicDetail.mockResolvedValueOnce(createBilibiliDrawDynamicDetailResult(dynamicId))

    await new Bilibili(event, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(false, 'B站')
    }).BilibiliHandler({ dynamic_id: dynamicId } as any)

    expect(state.render).toHaveBeenCalledExactlyOnceWith(
      event,
      'bilibili/dynamic/DYNAMIC_TYPE_DRAW',
      expect.anything()
    )
  })

  it('skips Bilibili dynamic info card when sendDynamicInfoCard is false while keeping draw images, plain title, and comments', async () => {
    const dynamicId = `dynamic-draw-no-card-${Date.now()}`
    const event = {
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    state.config.bilibili.sendDynamicInfoCard = false
    state.config.bilibili.sendContent = ['comment']
    state.render.mockResolvedValue([{ type: 'image', file: 'comment-card.png' }])
    state.fetchBiliDynamicDetail.mockReset()
    state.fetchBiliDynamicDetail.mockResolvedValue(createBilibiliDrawDynamicDetailResult(dynamicId))

    await new Bilibili(event, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: dynamicId } as any)

    expect(event.reply).toHaveBeenCalledWith('【B站】主播：B站图文标题')
    expect(event.reply).toHaveBeenCalledWith({ type: 'image', url: 'https://example.com/bili-draw.jpg' })
    expect(state.render).not.toHaveBeenCalledWith(event, 'bilibili/dynamic/DYNAMIC_TYPE_DRAW', expect.anything())
    expect(state.render).toHaveBeenCalledWith(event, 'bilibili/comment', expect.anything())
  })

  it.each([[true, 842, '842'], [true, 0, '0'], [false, 842, '1']] as const)(
    'renders Bilibili dynamic comment count with realCommentCount=%s and API count %s', async (realCount, count, expected) => {
      const dynamicId = `dynamic-count-${realCount}-${count}`
      state.config.bilibili.sendContent = ['comment']
      state.config.bilibili.sendDynamicInfoCard = false
      state.config.bilibili.realCommentCount = realCount
      state.fetchBiliDynamicDetail.mockResolvedValue(createBilibiliDrawDynamicDetailResult(dynamicId, count))
      const reply = vi.fn()
      const event = { reply } as unknown as ConstructorParameters<typeof Bilibili>[0]
      await new Bilibili(event, { type: 'dynamic_info' }).BilibiliHandler({ dynamic_id: dynamicId } as Parameters<Bilibili['BilibiliHandler']>[0])
      expect(state.render).toHaveBeenCalledWith(event, 'bilibili/comment', expect.objectContaining({ CommentLength: expected }))
    }
  )

  it('skips Bilibili dynamic info cards for word, forward, av, live, and article dynamics when sendDynamicInfoCard is false', async () => {
    const runId = Date.now()
    state.config.bilibili.sendDynamicInfoCard = false
    state.config.bilibili.sendContent = []

    const createEvent = () => ({
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    }) as any

    const baseAuthor = {
      mid: 123,
      face: 'https://example.com/bili-author.jpg',
      pendant: { image: '' },
      pub_ts: 1780000000,
      decoration_card: null
    }
    const baseStat = {
      like: { count: 1 },
      comment: { count: 2 },
      forward: { count: 3 }
    }

    const wordId = `dynamic-word-no-card-${runId}`
    const forwardId = `dynamic-forward-no-card-${runId}`
    const avId = `dynamic-av-no-card-${runId}`
    const liveId = `dynamic-live-no-card-${runId}`
    const articleId = `dynamic-article-no-card-${runId}`

    const payloads = new Map<string, any>([
      [wordId, {
        data: {
          item: {
            id_str: wordId,
            type: 'DYNAMIC_TYPE_WORD',
            modules: {
              module_author: baseAuthor,
              module_dynamic: {
                major: { opus: { title: '纯文动态标题', summary: { text: '纯文正文', rich_text_nodes: [] } } },
                additional: null
              },
              module_stat: baseStat
            }
          }
        }
      }],
      [forwardId, {
        data: {
          item: {
            id_str: forwardId,
            type: 'DYNAMIC_TYPE_FORWARD',
            modules: {
              module_author: baseAuthor,
              module_dynamic: { desc: { text: '转发内容', rich_text_nodes: [] } },
              module_stat: baseStat
            },
            orig: { type: 'DYNAMIC_TYPE_WORD', modules: {} }
          }
        }
      }],
      [avId, {
        data: {
          item: {
            id_str: avId,
            type: 'DYNAMIC_TYPE_AV',
            modules: {
              module_author: baseAuthor,
              module_dynamic: {
                major: {
                  type: 'MAJOR_TYPE_ARCHIVE',
                  archive: { bvid: 'BV1xx411c7mD', title: '视频动态标题', duration_text: '01:00' }
                }
              },
              module_stat: baseStat
            }
          }
        }
      }],
      [liveId, {
        data: {
          item: {
            id_str: liveId,
            type: 'DYNAMIC_TYPE_LIVE_RCMD',
            modules: {
              module_author: baseAuthor,
              module_dynamic: {
                major: {
                  live_rcmd: {
                    content: JSON.stringify({
                      live_play_info: {
                        title: '直播动态标题',
                        cover: 'https://example.com/live.jpg',
                        area_name: '游戏',
                        room_id: 888
                      }
                    })
                  }
                }
              },
              module_stat: baseStat
            }
          }
        }
      }],
      [articleId, {
        data: {
          item: {
            id_str: articleId,
            type: 'DYNAMIC_TYPE_ARTICLE',
            basic: { rid_str: '1' },
            modules: {
              module_author: baseAuthor,
              module_dynamic: {},
              module_stat: baseStat
            }
          }
        }
      }]
    ])

    state.fetchBiliDynamicDetail.mockReset()
    state.fetchBiliDynamicDetail.mockImplementation(async (params: { dynamic_id?: string }) => {
      return payloads.get(String(params?.dynamic_id ?? '')) ?? createBilibiliDrawDynamicDetailResult(String(params?.dynamic_id ?? ''))
    })

    const wordEvent = createEvent()
    await new Bilibili(wordEvent, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: wordId } as any)
    expect(wordEvent.reply).toHaveBeenCalledWith('【B站】主播：纯文动态标题')

    const forwardEvent = createEvent()
    await new Bilibili(forwardEvent, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: forwardId } as any)

    const avEvent = createEvent()
    await new Bilibili(avEvent, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: avId } as any)
    expect(avEvent.reply).toHaveBeenCalledWith('【B站】主播：视频动态标题')
    expect(state.fetchBiliVideoInfo).not.toHaveBeenCalled()

    const liveEvent = createEvent()
    await new Bilibili(liveEvent, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: liveId } as any)
    expect(liveEvent.reply).toHaveBeenCalledWith('B站标题：直播动态标题')

    const articleEvent = createEvent()
    await new Bilibili(articleEvent, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站')
    }).BilibiliHandler({ dynamic_id: articleId } as any)
    expect(articleEvent.reply).toHaveBeenCalledWith('【B站】主播：B站专栏标题')
    expect(articleEvent.reply).toHaveBeenCalledWith({ type: 'image', url: 'https://example.com/article-img.jpg' })

    expect(state.render).not.toHaveBeenCalled()
  })

  it('deduplicates article images and uses HTML only when opus contains no valid image', () => {
    const original = 'https://i0.hdslb.com/bfs/opus/article.png?sign=abc'
    const htmlImage = 'https://i0.hdslb.com/bfs/opus/html.png'
    const article = (urls: string[]) => ({
      opus: { content: { paragraphs: [{ para_type: 2, pic: { pics: urls.map(url => ({ url })) } }] } },
      content: '<img src="' + original + '"><img src="' + htmlImage + '"><img src="' + htmlImage + '#preview">'
    }) as Parameters<typeof extractArticleImages>[0]
    expect(extractArticleImages(article([original, original + '#fragment']))).toEqual([original])
    expect(extractArticleImages(article([' ', 'about:blank']))).toEqual([original, htmlImage])
  })

  it('collects Bilibili comment images after removing repeated pinned comments and truncating', () => {
    const host = '1'
    const comment = (id: number, like: number, picture: string) => ({
      rpid: id,
      rpid_str: String(id),
      like,
      member: { uname: String(id) },
      content: { message: String(id), pictures: [{ img_src: picture }] }
    })
    const pinned = comment(11, 0, 'https://example.com/pinned.jpg')
    const item = comment(12, 99, 'https://example.com/kept.jpg')
    const result = bilibiliComments({ code: 0, data: {
      top: { upper: pinned },
      replies: [
        { ...pinned, like: 100, content: { pictures: [{ img_src: 'https://example.com/duplicate.jpg' }] } },
        comment(13, 1, 'https://example.com/dropped.jpg'),
        { ...item, replies: [comment(14, 1, item.content.pictures[0].img_src), comment(15, 0, 'https://example.com/child.jpg')] }
      ]
    } } as Parameters<typeof bilibiliComments>[0], host)
    expect(result.comments.map(entry => entry.uname)).toEqual(['11', '12'])
    expect(result.image_urls).toEqual(['https://example.com/pinned.jpg', 'https://example.com/kept.jpg', 'https://example.com/child.jpg'])
  })

  it('does not reply Bilibili title for image dynamics when image type is disabled', async () => {
    const dynamicId = 'dynamic-draw-title-2'
    const event = {
      reply: vi.fn(),
      bot: { account: { name: 'bot', selfId: 'bot' } },
      sender: { userId: 'u1', nick: 'nick' }
    } as any
    state.fetchBiliDynamicDetail.mockResolvedValueOnce(createBilibiliDrawDynamicDetailResult(dynamicId))

    await new Bilibili(event, { type: 'dynamic_info' }, {
      plainVideoTitle: createContext(true, 'B站', ['video'])
    }).BilibiliHandler({ dynamic_id: dynamicId } as any)

    expect(event.reply).not.toHaveBeenCalledWith('【B站】主播：B站图文标题')
  })

  it('does not fetch Xiaohongshu emoji data when only video content is enabled', async () => {
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new Xiaohongshu(event, { type: 'note', note_id: 'note-1', xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(true, '小红书')
    }).XiaohongshuHandler({ type: 'note', note_id: 'note-1', xsec_token: 'token' } as any)

    expect(state.fetchXhsEmojiList).not.toHaveBeenCalled()
    expect(state.downloadVideo).toHaveBeenCalled()
  })

  it('fetches Xiaohongshu emoji data when info content is enabled', async () => {
    state.config.xiaohongshu.sendContent = ['info']
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new Xiaohongshu(event, { type: 'note', note_id: 'note-1', xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(false, '小红书')
    }).XiaohongshuHandler({ type: 'note', note_id: 'note-1', xsec_token: 'token' } as any)

    expect(state.fetchXhsEmojiList).toHaveBeenCalled()
  })

  it('does not crash when Xiaohongshu video notes have no cover image list', async () => {
    state.config.xiaohongshu.sendContent = ['info', 'video']
    const noteId = 'note-video-no-cover'
    state.fetchXhsNoteBundle.mockResolvedValueOnce({
      data: {
        data: {
          items: [{
            note_card: {
              title: '无封面视频笔记',
              desc: 'desc',
              note_id: noteId,
              interact_info: {},
              user: { nickname: '小红书作者' },
              image_list: [],
              time: 0,
              ip_location: '',
              video: {
                media: {
                  stream: {
                    h264: [{
                      master_url: 'https://example.com/xhs.mp4',
                      backup_urls: [],
                      stream_desc: '清晰度',
                      size: 1024
                    }]
                  }
                },
                url_default: 'https://example.com/xhs-fallback.mp4'
              }
            }
          }]
        }
      }
    })
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await expect(new Xiaohongshu(event, { type: 'note', note_id: noteId, xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(true, '小红书')
    }).XiaohongshuHandler({ type: 'note', note_id: noteId, xsec_token: 'token' } as any)).resolves.toBe(true)

    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'xiaohongshu/noteInfo',
      expect.anything()
    )
    expect(state.downloadVideo).toHaveBeenCalled()
  })

  it('throws an explicit error when Xiaohongshu note detail is empty', async () => {
    const noteId = 'note-empty-1'
    state.fetchXhsNoteBundle.mockRejectedValueOnce(new Error('小红书笔记详情为空'))
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await expect(new Xiaohongshu(event, { type: 'note', note_id: noteId, xsec_token: 'token' } as any, {
      plainVideoTitle: createContext(true, '小红书')
    }).XiaohongshuHandler({ type: 'note', note_id: noteId, xsec_token: 'token' } as any)).rejects.toThrow('小红书笔记详情为空')
  })

  it('does not reply title when the context is disabled', async () => {
    const event = { messageId: 'msg-1', reply: vi.fn() } as any

    await new DouYin(event, { type: 'one_work', aweme_id: '123' } as any, {
      plainVideoTitle: createContext(false, '抖音')
    }).DouyinHandler({ type: 'one_work', aweme_id: '123' } as any)

    expect(event.reply).not.toHaveBeenCalledWith(expect.stringMatching(/^抖音标题：/))
    expect(state.downloadVideo).toHaveBeenCalled()
  })
})
