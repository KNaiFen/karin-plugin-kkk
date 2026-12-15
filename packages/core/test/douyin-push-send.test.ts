import { Readable } from 'node:stream'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { douyinHeicDataUrl } from './fixtures/douyin-heic'

const state = vi.hoisted(() => ({
  addAwemeCache: vi.fn(async () => ({})),
  getLiveStatus: vi.fn(),
  isAwemePushed: vi.fn(),
  updateLiveStatus: vi.fn(),
  getBot: vi.fn(),
  getDouyinID: vi.fn(async () => ({ type: 'one_work' })),
  loggerWarn: vi.fn(),
  render: vi.fn(),
  sendRenderedImagesToContact: vi.fn(),
  shouldFilter: vi.fn(async () => false)
}))

vi.mock('node-karin', () => ({
  default: {
    contactGroup: (groupId: string) => ({ groupId, type: 'group' }),
    getAllBotID: () => [],
    getBot: state.getBot,
    sendMsg: vi.fn()
  },
  common: {
    sleep: vi.fn()
  },
  logger: {
    blue: (value: unknown) => String(value),
    cyan: (value: unknown) => String(value),
    debug: vi.fn(),
    green: (value: unknown) => String(value),
    info: vi.fn(),
    magenta: (value: unknown) => String(value),
    mark: vi.fn(),
    red: (value: unknown) => String(value),
    trace: vi.fn(),
    warn: (...args: unknown[]) => state.loggerWarn(...args),
    yellow: (value: unknown) => String(value)
  }
}))

vi.mock('@/module/utils/Base', () => ({
  Base: class {
    e: any
    headers: Record<string, string> = {}
    amagi = {}

    constructor (e: any) {
      this.e = e
    }

    count (value: unknown) {
      return String(value ?? '')
    }

    desc (_detailData: unknown, value: string) {
      return value
    }
  }
}))

vi.mock('@/module/utils/amagiClient', () => ({
  reloadAmagiConfig: vi.fn()
}))

vi.mock('@/module/db', () => ({
  cleanOldDynamicCache: vi.fn(async () => 0),
  douyinDB: {
    addAwemeCache: state.addAwemeCache,
    getLiveStatus: state.getLiveStatus,
    isAwemePushed: state.isAwemePushed,
    shouldFilter: state.shouldFilter,
    syncConfigSubscriptions: vi.fn(),
    updateLiveStatus: state.updateLiveStatus
  }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    app: {
      fakeForward: true
    },
    cookies: {
      douyin: ''
    },
    douyin: {
      push: {
        parsedynamic: false,
        shareType: 'douyin',
        switch: true
      }
    },
    pushlist: {
      douyin: []
    },
    upload: {},
    Modify: vi.fn()
  }
}))

vi.mock('@/module/utils/DouyinBrowserFallback', () => ({
  fetchDouyinUserPageByBrowser: vi.fn()
}))

vi.mock('@/module/utils/Network/constants', () => ({
  BASE_HEADERS: {}
}))

vi.mock('@/module/utils/Network/Network', () => ({
  Network: class {
    async getLocation () {
      return 'https://www.douyin.com/video/test'
    }
  }
}))

vi.mock('@/module/utils/Render', () => ({
  applyWatermarkToImages: (images: unknown[]) => images,
  Render: (...args: unknown[]) => state.render(...args),
  sendRenderedImagesToContact: (...args: unknown[]) => state.sendRenderedImagesToContact(...args)
}))

vi.mock('@/platform/douyin/douyin', () => ({
  DouYin: class {}
}))

vi.mock('@/platform/douyin/getID', () => ({
  getDouyinID: (...args: unknown[]) => state.getDouyinID(...args)
}))

vi.mock('@/platform/douyin/workType', async importOriginal => ({
  ...await importOriginal<typeof import('@/platform/douyin/workType')>(),
  getDouyinShareableVideoUrl: vi.fn(() => 'https://www.douyin.com/video/test'),
  getWorkCoverUrl: vi.fn(() => 'https://example.com/cover.jpg'),
  getWorkTypeDisplayName: vi.fn(() => '视频'),
  getWorkTypeInfo: vi.fn(() => ({
    isArticle: false,
    isLive: false,
    isVideo: true,
    templatePath: 'douyin/video-work'
  }))
}))

vi.mock('@/module/utils/OutboundRequest', async importOriginal => ({
  ...await importOriginal<typeof import('@/module/utils/OutboundRequest')>(),
  executeSafeAxiosRequest: async () => ({
    response: { status: 200, headers: { 'content-type': 'image/jpeg' }, data: Readable.from([Buffer.alloc(12)]) }
  })
}))

vi.mock('../src/platform/douyin/push/cookie', () => ({
  assertSuccessfulDouyinPushResult: (result: unknown) => result,
  prepareDouyinPushCookie: vi.fn(async () => true),
  retryDouyinPushAfterCookieRefresh: async (operation: () => Promise<unknown>) => await operation(),
  shouldFallbackDouyinUserPageAfterError: vi.fn(() => false)
}))

vi.mock('../src/platform/douyin/push/favorite', () => ({
  processFavoriteList: vi.fn()
}))

vi.mock('@/module', () => ({
  douyinDB: {
    getLiveStatus: state.getLiveStatus,
    isAwemePushed: state.isAwemePushed,
    updateLiveStatus: state.updateLiveStatus
  }
}))

vi.mock('@/module/utils', () => ({ Root: { pluginName: 'test-plugin' } }))
vi.mock('node-karin/root', () => ({ karinPathBase: '.' }))
vi.mock('node-karin/sqlite3', () => ({ default: {} }))

vi.mock('../src/platform/douyin/push/post', () => ({
  DOUYIN_CACHE_RETENTION_DAYS: 7,
  processPostList: vi.fn()
}))

vi.mock('../src/platform/douyin/push/recommend', () => ({
  processRecommendList: vi.fn()
}))

const { DouYinpush } = await import('../src/platform/douyin/push')
const { processLiveStream } = await import('../src/platform/douyin/push/live')
const { Config } = await import('../src/module/utils/Config')
const { DouyinDBBase } = await import('../src/module/db/douyin')
const { getWorkTypeInfo } = await import('../src/platform/douyin/workType')

const createFavoritePushItem = (awemeId: string, targets = [{ groupId: 'group-1', botId: 'bot-1' }]) => ({
  remark: '订阅者',
  sec_uid: 'subscriber-sec',
  create_time: Math.floor(Date.now() / 1000),
  targets,
  pushType: 'favorite',
  Detail_Data: {
    aweme_id: awemeId,
    author: {
      avatar_thumb: {
        uri: 'author-avatar'
      },
      nickname: '原作品作者',
      short_id: 'author-short-id'
    },
    desc: '测试作品',
    share_url: `https://www.douyin.com/video/${awemeId}`,
    statistics: {
      collect_count: 0,
      comment_count: 0,
      digg_count: 0,
      recommend_count: 0,
      share_count: 0
    },
    user_info: {
      data: {
        user: {
          avatar_larger: {
            uri: 'subscriber-avatar'
          },
          follower_count: 100,
          following_count: 20,
          total_favorited: 300,
          short_id: 'subscriber-short-id',
          unique_id: 'subscriber-id'
        }
      }
    },
    video: {}
  },
  avatar_img: '',
  living: false
}) as any

const createPostPushItem = (awemeId: string, desc: string) => ({
  ...createFavoritePushItem(awemeId),
  pushType: 'post',
  Detail_Data: {
    ...createFavoritePushItem(awemeId).Detail_Data,
    desc,
    preview_title: '推送预览标题',
    create_time: Math.floor(Date.now() / 1000),
    video: {
      duration: 90000,
      width: 1080,
      height: 1920,
      ratio: '1080p'
    }
  }
}) as any

describe('Douyin push send reliability', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Config.pushlist.douyin = []
    state.addAwemeCache.mockResolvedValue({})
    state.getBot.mockReturnValue({
      account: {
        name: '测试 Bot',
        selfId: 'bot-1'
      }
    })
    state.getDouyinID.mockResolvedValue({ type: 'one_work' })
    state.render.mockResolvedValue([{ file: 'rendered-card', type: 'image' }])
    state.sendRenderedImagesToContact.mockResolvedValue({ message_id: 'message-1' })
    state.shouldFilter.mockResolvedValue(false)
  })

  it.each([true, false])('preserves explicit empty Douyin push types and fills missing ones (explicit: %s)', async explicit => {
    Config.pushlist.douyin = [{
      sec_uid: 'test-sec', remark: '主播', group_id: [], switch: true,
      ...(explicit ? { pushTypes: [] } : {})
    }]
    await new DouYinpush().action()
    if (explicit) {
      expect(Config.pushlist.douyin[0].pushTypes).toEqual([])
      expect(Config.Modify).not.toHaveBeenCalled()
    } else {
      expect(Config.pushlist.douyin[0].pushTypes).toEqual(['post', 'live', 'favorite', 'recommend'])
      expect(Config.Modify).toHaveBeenCalledExactlyOnceWith('pushlist', 'douyin', Config.pushlist.douyin)
    }
  })

  it.each([
    ['blacklist', ['拦截词'], true],
    ['whitelist', ['拦截词'], false],
    ['whitelist', ['未命中'], true],
    ['whitelist', [], false]
  ] as const)('filters live titles with %s rules %j → %s', async (filterMode, words, blocked) => {
    const douyinDB = new DouyinDBBase()
    vi.spyOn(douyinDB, 'getFilterConfig').mockResolvedValue({ filterMode, filterWords: [...words], filterTags: [] })
    const live = {
      ...createFavoritePushItem('fixture'),
      pushType: 'live',
      Detail_Data: {
        user_info: createFavoritePushItem('fixture').Detail_Data.user_info,
        room_id_str: 'live-room',
        live_data: { data: { data: { data: [{ title: '直播间里的拦截词' }] } } }
      }
    }
    await expect(douyinDB.shouldFilter(live)).resolves.toBe(blocked)
    if (blocked) {
      state.shouldFilter.mockImplementationOnce((item, tags) => douyinDB.shouldFilter(item, tags))
      await new DouYinpush().getdata({ live })
      expect(state.shouldFilter).toHaveBeenCalledWith(live, [])
      expect(state.render).not.toHaveBeenCalled()
      expect(state.sendRenderedImagesToContact).not.toHaveBeenCalled()
      expect(state.addAwemeCache).not.toHaveBeenCalled()
    }
  })

  it('uses work author data when the extra author profile is unavailable and keeps the real aweme id', async () => {
    await expect(new DouYinpush({} as any).getdata({
      'favorite_subscriber-sec_aweme-1': createFavoritePushItem('aweme-1')
    })).resolves.toBe(true)

    const renderPayload = state.render.mock.calls[0]?.[2]
    expect(state.render.mock.calls[0]?.[1]).toBe('douyin/favorite-list')
    expect(renderPayload).toMatchObject({
      author_avatar: 'https://p3-pc.douyinpic.com/aweme/1080x1080/author-avatar',
      author_douyin_id: 'author-short-id',
      author_username: '原作品作者'
    })
    expect(state.sendRenderedImagesToContact.mock.calls[0]?.[2]?.forwardIdentity).toBeUndefined()
    expect(state.addAwemeCache).toHaveBeenCalledWith('aweme-1', 'subscriber-sec', 'group-1', 'favorite')
  })

  it('uses the long text card for ordinary post subscriptions with long descriptions', async () => {
    const longText = '这是一条超过二十五个字的普通抖音作品订阅说明，推送时应该完整显示全部正文内容'

    const item = createPostPushItem('aweme-long', longText)
    const event = {} as unknown as ConstructorParameters<typeof DouYinpush>[0]
    await expect(new DouYinpush(event).getdata({
      'post_subscriber-sec_aweme-long': {
        ...item,
        Detail_Data: { ...item.Detail_Data, video: { ...item.Detail_Data.video, cover: { url_list: [douyinHeicDataUrl] } } }
      }
    })).resolves.toBe(true)

    expect(state.render).toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.objectContaining({
        text: longText,
        image_url: expect.stringMatching(/^data:image\/jpeg;base64,/),
        work_type: '视频',
        dynamicTYPE: '作品动态推送'
      }),
      { skipWatermark: true }
    )
    expect(state.addAwemeCache).toHaveBeenCalledWith('aweme-long', 'subscriber-sec', 'group-1', 'post')
  })

  it('keeps ordinary post subscriptions with short descriptions on the existing work template', async () => {
    await expect(new DouYinpush({} as any).getdata({
      'post_subscriber-sec_aweme-short': createPostPushItem('aweme-short', '短标题作品')
    })).resolves.toBe(true)

    expect(state.render.mock.calls[0]?.[1]).toBe('douyin/video-work')
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.anything(),
      expect.anything()
    )
  })

  it('为订阅推送文章复用经过 HEIC 转换的正文首图作为封面', async () => {
    const { getWorkTypeInfo: classify } = await vi.importActual<typeof import('../src/platform/douyin/workType')>('../src/platform/douyin/workType')
    vi.mocked(getWorkTypeInfo).mockReturnValueOnce(classify({ aweme_type: 163 }))
    const item = createPostPushItem('article-cover', '摘要')
    const key = 'https://example.test/article.heic'
    await expect(new DouYinpush().getdata({
      'post_subscriber-sec_article-cover': {
        ...item,
        Detail_Data: {
          ...item.Detail_Data,
          article_info: {
            article_content: JSON.stringify({ markdown: `![配图](${key})` }),
            fe_data: JSON.stringify({ image_list: [{ markdown_url: key, high_image_url: douyinHeicDataUrl }] })
          }
        }
      }
    })).resolves.toBe(true)
    const [, template, payload] = state.render.mock.calls[0]
    expect(template).toBe('douyin/article-work')
    expect(payload).toMatchObject({ cover_url: expect.stringMatching(/^data:image\/jpeg;base64,/) })
    expect(payload.cover_url).toBe(payload.images[0].high_image_url)
  })

  it.each([
    { pushType: 'favorite', template: 'douyin/favorite-list' },
    { pushType: 'recommend', template: 'douyin/recommend-list' }
  ])('keeps long $pushType pushes on their special context card', async ({ pushType, template }) => {
    const item = createFavoritePushItem(`aweme-${pushType}`)
    item.pushType = pushType
    item.Detail_Data.desc = '这条特殊上下文推送的作品说明同样超过二十五个字，但不应该覆盖喜欢或推荐语义'

    await expect(new DouYinpush({} as any).getdata({
      [`${pushType}_subscriber-sec_aweme-${pushType}`]: item
    })).resolves.toBe(true)

    expect(state.render.mock.calls[0]?.[1]).toBe(template)
    expect(state.render).not.toHaveBeenCalledWith(
      expect.anything(),
      'douyin/long-text-work',
      expect.anything(),
      expect.anything()
    )
  })

  it('continues with later candidates when rendering one candidate fails', async () => {
    state.render
      .mockRejectedValueOnce(new Error('render failed'))
      .mockResolvedValueOnce([{ file: 'second-card', type: 'image' }])

    await expect(new DouYinpush({} as any).getdata({
      'favorite_subscriber-sec_aweme-failed': createFavoritePushItem('aweme-failed'),
      'favorite_subscriber-sec_aweme-recovered': createFavoritePushItem('aweme-recovered')
    })).resolves.toBe(true)

    expect(state.sendRenderedImagesToContact).toHaveBeenCalledTimes(1)
    expect(state.addAwemeCache).toHaveBeenCalledWith('aweme-recovered', 'subscriber-sec', 'group-1', 'favorite')
    expect(state.addAwemeCache).not.toHaveBeenCalledWith('aweme-failed', 'subscriber-sec', 'group-1', 'favorite')
  })

  it('continues with later targets when one group send fails', async () => {
    state.sendRenderedImagesToContact
      .mockRejectedValueOnce(new Error('group send failed'))
      .mockResolvedValueOnce({ message_id: 'message-2' })

    await expect(new DouYinpush({} as any).getdata({
      'favorite_subscriber-sec_aweme-targets': createFavoritePushItem('aweme-targets', [
        { groupId: 'group-failed', botId: 'bot-1' },
        { groupId: 'group-success', botId: 'bot-1' }
      ])
    })).resolves.toBe(true)

    expect(state.sendRenderedImagesToContact).toHaveBeenCalledTimes(2)
    expect(state.addAwemeCache).toHaveBeenCalledWith('aweme-targets', 'subscriber-sec', 'group-success', 'favorite')
    expect(state.addAwemeCache).not.toHaveBeenCalledWith('aweme-targets', 'subscriber-sec', 'group-failed', 'favorite')
  })

  it('retries only the unsent live group and never adds a cache-filtered group back during manual push', async () => {
    const sentGroups = new Set<string>()
    state.addAwemeCache.mockImplementation(async (_id?: string, _uid?: string, groupId?: string) => {
      sentGroups.add(groupId!)
      return {}
    })
    state.isAwemePushed.mockImplementation(async (_id, _uid, groupId) => sentGroups.has(groupId))
    state.getLiveStatus.mockResolvedValueOnce({ living: false }).mockResolvedValue({ living: true })
    const profile = { data: { user: {
      ...createFavoritePushItem('fixture').Detail_Data.user_info.data.user,
      sec_uid: 'subscriber-sec',
      aweme_count: 1,
      live_status: 1,
      room_id_str: 'actual-room',
      room_data: { owner: { web_rid: 'web-room' } }
    } } }
    const amagi = { douyin: { fetcher: { fetchLiveRoomInfo: vi.fn(async () => ({
      data: { data: { data: [{
        stream_url: {},
        cover: { url_list: ['cover'] },
        room_view_stats: { display_value: 1 },
        stats: { total_user_str: 1 },
        like_count: 1
      }] } }
    })) } } }
    const targets = [
      { groupId: 'group-A', botId: 'bot-1' },
      { groupId: 'group-B', botId: 'bot-1' }
    ]
    const collect = () => processLiveStream('subscriber-sec', profile, { remark: '主播' }, targets, amagi, op => op(), async () => profile)
    const push = new DouYinpush({ msg: '#强制抖音推送', groupId: 'group-A', selfId: 'bot-1' } as any)
    state.sendRenderedImagesToContact.mockResolvedValueOnce({ message_id: 'received-A' }).mockRejectedValueOnce(new Error('failed-B'))

    await push.getdata({ live: (await collect())! })
    expect(state.addAwemeCache.mock.calls).toEqual([['actual-room', 'subscriber-sec', 'group-A', 'live']])
    const retry = (await collect())!
    expect(retry.targets).toEqual([targets[1]])
    await push.forcepush({ live: retry })
    expect(state.sendRenderedImagesToContact).toHaveBeenCalledTimes(2)
    await push.getdata({ live: retry })
    expect(state.addAwemeCache).toHaveBeenLastCalledWith('actual-room', 'subscriber-sec', 'group-B', 'live')
    expect(await collect()).toBeNull()
  })

  it('records uncertain push delivery in the target cache', async () => {
    state.sendRenderedImagesToContact.mockResolvedValueOnce({ ambiguousDelivery: true })
    await expect(new DouYinpush({} as ConstructorParameters<typeof DouYinpush>[0]).getdata({
      'favorite_subscriber-sec_aweme-uncertain': createFavoritePushItem('aweme-uncertain')
    })).resolves.toBe(true)
    expect(state.addAwemeCache).toHaveBeenCalledExactlyOnceWith('aweme-uncertain', 'subscriber-sec', 'group-1', 'favorite')
    expect(state.loggerWarn).toHaveBeenCalledWith(expect.stringContaining('投递回执不确定'))
  })
})
