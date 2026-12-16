import type { Message } from 'node-karin'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  douyinCookie: 'douyin-secret-cookie-value',
  xiaohongshuCookie: 'xhs-secret-cookie-value',
  debug: vi.fn(),
  warn: vi.fn(),
  refreshPlatform: vi.fn(async () => true),
  fetchXhsNoteDetail: vi.fn(),
  amagiClientFactory: vi.fn(() => ({
    bilibili: {
      fetcher: {}
    },
    douyin: {
      fetcher: {
        parseWork: vi.fn()
      }
    },
    kuaishou: {
      fetcher: {}
    },
    xiaohongshu: {
      fetcher: {
        fetchNoteDetail: (...args: unknown[]) => state.fetchXhsNoteDetail(...args)
      }
    }
  }))
}))

vi.mock('@ikenxuan/amagi', () => ({
  default: (...args: unknown[]) => state.amagiClientFactory(...args)
}))

vi.mock('node-karin', () => ({
  default: {},
  segment: {},
  logger: {
    debug: state.debug,
    warn: state.warn
  }
}))

vi.mock('../src/module/utils/GuestCookieManager', () => ({
  GUEST_COOKIE_PLATFORMS: ['douyin', 'xiaohongshu', 'tiktok', 'heybox', 'zhihu', 'weibo'],
  guestCookieManager: {
    refreshPlatform: (...args: unknown[]) => state.refreshPlatform(...args)
  }
}))

vi.mock('../src/module/utils/Config', () => ({
  Config: {
    cookies: {
      bilibili: 'bilibili-secret-cookie-value',
      get douyin () {
        return state.douyinCookie
      },
      kuaishou: '',
      get xiaohongshu () {
        return state.xiaohongshuCookie
      }
    },
    request: {}
  }
}))

vi.mock('../src/module/utils/RequestConfig', () => ({
  buildConfiguredRequestOptions: vi.fn(() => ({}))
}))

vi.mock('../src/module/utils/Common', () => ({ Common: {} }))
vi.mock('../src/module/utils/FFmpeg', () => ({ compressVideo: vi.fn(), getMediaDuration: vi.fn() }))
vi.mock('../src/module/utils/derivedCache', () => ({ rememberFileCacheIdentity: vi.fn() }))
vi.mock('../src/module/utils/sharedCache', () => ({ buildSharedCachePath: vi.fn(), normalizeSharedCacheExtension: vi.fn() }))
vi.mock('../src/module/utils/LongTaskCompletionNotify', () => ({ recordLongTaskCompletionAnchor: vi.fn() }))
vi.mock('../src/module/utils/Network/Network', () => ({ Network: vi.fn() }))

const { AmagiBase, amagiClient, AmagiError, bilibiliFetcher, douyinFetcher, kuaishouFetcher, reloadAmagiConfig, runWithoutGuestCookieRecovery, xiaohongshuFetcher } = await import('../src/module/utils/amagiClient')
const { Base } = await import('../src/module/utils/Base')
const { resetGuestCookieRecoveryState } = await import('../src/module/utils/GuestCookieRecovery')

const createMockAmagiClient = (overrides: {
  parseWork?: (...args: unknown[]) => unknown
  fetchNoteDetail?: (...args: unknown[]) => unknown
} = {}) => ({
  bilibili: {
    fetcher: {}
  },
  douyin: {
    fetcher: {
      parseWork: (...args: unknown[]) => overrides.parseWork?.(...args)
    }
  },
  kuaishou: {
    fetcher: {}
  },
  xiaohongshu: {
    fetcher: {
      fetchNoteDetail: (...args: unknown[]) => (overrides.fetchNoteDetail ?? state.fetchXhsNoteDetail)(...args)
    }
  }
})

const xiaohongshuNoteOptions = { note_id: 'note-1', xsec_token: 'token' }
const xiaohongshu461Message = '小红书请求被风控拒绝（HTTP 461，verifyType=301）'
const xiaohongshu461 = {
  success: false,
  code: 461,
  message: xiaohongshu461Message,
  error: {
    code: 461,
    data: null,
    amagiMessage: xiaohongshu461Message,
    amagiError: { reason: 'risk_control', responseCode: '461', errorDescription: xiaohongshu461Message }
  }
}

describe('Amagi client config reload logging', () => {
  beforeEach(() => {
    resetGuestCookieRecoveryState()
    state.douyinCookie = 'douyin-secret-cookie-value'
    state.xiaohongshuCookie = 'xhs-secret-cookie-value'
    state.debug.mockReset()
    state.warn.mockReset()
    state.refreshPlatform.mockReset()
    state.refreshPlatform.mockResolvedValue(true)
    state.fetchXhsNoteDetail.mockReset()
    state.amagiClientFactory.mockReset()
    state.amagiClientFactory.mockImplementation(() => createMockAmagiClient())
  })

  it('reloads all fetcher exports and existing Base instances without constructing clients per Base', async () => {
    const base = new Base({} as Message)
    expect(new Base({} as Message).amagi).toBe(amagiClient)
    expect(base.amagi).toBe(amagiClient)
    expect(state.amagiClientFactory).not.toHaveBeenCalled()

    const createClientWithCookie = (cookie: string) => ({
      bilibili: { fetcher: { fetchVideoInfo: () => cookie } },
      douyin: { fetcher: { parseWork: () => cookie } },
      kuaishou: { fetcher: { fetchVideoWork: () => cookie } },
      xiaohongshu: { fetcher: { fetchNoteComments: () => cookie } }
    })
    state.amagiClientFactory.mockImplementation(({ cookies }) => createClientWithCookie(cookies.douyin))
    reloadAmagiConfig()
    const parseWork = base.amagi.douyin.fetcher.parseWork
    const douyinOptions = { aweme_id: '7657916175708779685' }
    await expect(parseWork(douyinOptions)).resolves.toBe(state.douyinCookie)

    state.douyinCookie = 'new-cookie'
    base.reloadConfig()
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(2)
    await expect(parseWork(douyinOptions)).resolves.toBe('new-cookie')
    await expect(amagiClient.douyin.fetcher.parseWork(douyinOptions)).resolves.toBe('new-cookie')
    await expect(douyinFetcher.parseWork(douyinOptions)).resolves.toBe('new-cookie')
    await expect(bilibiliFetcher.fetchVideoInfo({ bvid: 'BV17x411w7KC' })).resolves.toBe('new-cookie')
    await expect(kuaishouFetcher.fetchVideoWork({ photoId: 'photo' })).resolves.toBe('new-cookie')
    await expect(xiaohongshuFetcher.fetchNoteComments({ note_id: 'note-1', xsec_token: 'token' })).resolves.toBe('new-cookie')
  })

  it('does not log cookie content when reloading config', () => {
    const base = new AmagiBase()

    base.reloadConfig()

    const output = state.debug.mock.calls.map(call => String(call[0])).join('\n')
    expect(output).not.toContain('douyin-secret-cookie')
    expect(output).not.toContain('bilibili-secret-cookie')
    expect(output).not.toContain('xhs-secret-cookie')
    expect(output).toContain('length')
  })

  it('refreshes xiaohongshu guest cookie and retries when note detail is structurally empty', async () => {
    state.fetchXhsNoteDetail
      .mockResolvedValueOnce({
        success: true,
        code: 0,
        message: 'ok',
        data: {
          data: {
            items: [{}]
          }
        }
      })
      .mockResolvedValueOnce({
        success: true,
        code: 0,
        message: 'ok',
        data: {
          data: {
            items: [{ note_card: { title: '海风会让皮肤变得黏潮' } }]
          }
        }
      })

    const base = new AmagiBase()
    const result = await base.amagi.xiaohongshu.fetcher.fetchNoteDetail({
      note_id: '6a464e98000000002103c4cf',
      xsec_token: 'token'
    } as any)

    expect(state.fetchXhsNoteDetail).toHaveBeenCalledTimes(2)
    expect(state.refreshPlatform).toHaveBeenCalledWith('xiaohongshu', 'ensure')
    expect(result.data.data.items[0].note_card.title).toBe('海风会让皮肤变得黏潮')
  })

  it('refreshes douyin guest cookie and retries parseWork with the reloaded client instance', async () => {
    const staleError = new Error('抖音数据获取失败')
    Object.assign(staleError, {
      rawError: {
        errorDescription: '获取响应数据失败！接口返回内容为空，你的抖音ck可能已经失效！'
      }
    })

    const requestCookies: string[] = []
    const staleParseWork = vi.fn().mockImplementationOnce((_options, requestConfig) => {
      requestCookies.push({ ...requestConfig.headers }.Cookie)
      return Promise.reject(staleError)
    })
    const freshParseWork = vi.fn().mockImplementationOnce((_options, requestConfig) => {
      requestCookies.push({ ...requestConfig.headers }.Cookie)
      return Promise.resolve({
        success: true,
        code: 0,
        message: 'ok',
        data: {
          aweme_detail: {
            aweme_id: '7657916175708779685'
          }
        }
      })
    })

    state.amagiClientFactory
      .mockReset()
      .mockImplementationOnce(() => createMockAmagiClient({ parseWork: staleParseWork }))
      .mockImplementationOnce(() => createMockAmagiClient({ parseWork: freshParseWork }))
    state.douyinCookie = 'ttwid=config-old; transient_only=1'
    state.refreshPlatform.mockImplementationOnce(async () => {
      state.douyinCookie = 'ttwid=config-fresh; transient_only=1'
      return true
    })
    const requestHeaders: Record<string, string> = {}
    Object.defineProperty(requestHeaders, 'Cookie', {
      enumerable: true,
      get: () => state.douyinCookie
    })

    const base = new AmagiBase()
    const result = await base.amagi.douyin.fetcher.parseWork({
      aweme_id: '7657916175708779685',
      typeMode: 'strict'
    } as any, {
      headers: requestHeaders
    } as any)

    expect(staleParseWork).toHaveBeenCalledTimes(1)
    expect(freshParseWork).toHaveBeenCalledTimes(1)
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(2)
    expect(state.refreshPlatform).toHaveBeenCalledWith('douyin', 'ensure')
    expect(requestCookies).toEqual([
      'ttwid=config-old; transient_only=1',
      'ttwid=config-fresh; transient_only=1'
    ])
    expect(result.data.aweme_detail.aweme_id).toBe('7657916175708779685')
  })

  it('suppresses recovery only inside the optional enrichment context', async () => {
    const error = new Error('抖音数据获取失败')
    const success = { success: true, code: 0, data: { aweme_detail: { aweme_id: '7657916175708779685' } } }
    const parseWork = vi.fn().mockRejectedValueOnce(error).mockRejectedValueOnce(error).mockResolvedValueOnce(success)
    state.amagiClientFactory.mockImplementation(() => createMockAmagiClient({ parseWork }))
    const base = new AmagiBase()
    const invoke = () => base.amagi.douyin.fetcher.parseWork({
      aweme_id: '7657916175708779685',
      typeMode: 'strict'
    })

    await expect(runWithoutGuestCookieRecovery(async () => {
      await Promise.resolve()
      return invoke()
    })).rejects.toBe(error)
    expect(state.refreshPlatform).not.toHaveBeenCalled()
    expect(parseWork).toHaveBeenCalledTimes(1)

    await expect(invoke()).resolves.toBe(success)
    expect(state.refreshPlatform).toHaveBeenCalledExactlyOnceWith('douyin', 'ensure')
    expect(parseWork).toHaveBeenCalledTimes(3)
  })

  it.each([
    { code: 403, reason: 'signature_rejected', message: '抖音签名拒绝（HTTP 403）：uifid not found' },
    { code: 10000, reason: 'risk_control', message: '抖音请求触发人机验证风控（10000）' },
    { code: 471, reason: 'risk_control', message: '小红书请求被风控拒绝（HTTP 471）' }
  ])('does not refresh guest cookies for explicit failure $code ($reason)', async ({ code, reason, message }) => {
    const error = { amagiError: { reason, errorDescription: message }, amagiMessage: message }
    const fetch = vi.fn().mockResolvedValue({ success: false, code, message, error })
    state.amagiClientFactory.mockImplementation(() => createMockAmagiClient({ parseWork: fetch, fetchNoteDetail: fetch }))
    const { amagi } = new AmagiBase()
    const invoke = code === 471
      ? () => amagi.xiaohongshu.fetcher.fetchNoteDetail({ note_id: 'note-1', xsec_token: 'token' })
      : () => amagi.douyin.fetcher.parseWork({ aweme_id: '7657916175708779685' })

    await expect(invoke()).rejects.toMatchObject({ name: 'AmagiError', code, rawError: error })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(state.refreshPlatform).not.toHaveBeenCalled()
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(1)
  })

  it('refreshes and retries a structured invalid Cookie result', async () => {
    const message = '接口返回内容为空，你的抖音ck可能已经失效！'
    const success = { success: true, code: 200, message: 'ok', data: { aweme_detail: { aweme_id: '7657916175708779685' } } }
    const parseWork = vi.fn().mockResolvedValueOnce({
      success: false, code: 500, message,
      error: { code: 'INVALID_COOKIE', amagiMessage: message, amagiError: { errorDescription: message } }
    }).mockResolvedValueOnce(success)
    state.amagiClientFactory.mockImplementation(() => createMockAmagiClient({ parseWork }))

    const { amagi } = new AmagiBase()
    await expect(amagi.douyin.fetcher.parseWork({ aweme_id: '7657916175708779685' })).resolves.toEqual(success)
    expect(state.refreshPlatform).toHaveBeenCalledExactlyOnceWith('douyin', 'ensure')
    expect(parseWork).toHaveBeenCalledTimes(2)
  })

  it('refreshes xiaohongshu guest cookie and retries fetchNoteDetail with the reloaded client instance', async () => {
    const staleNoteDetail = vi.fn().mockResolvedValueOnce({
      success: false,
      code: 403,
      message: '小红书 cookie 失效',
      data: undefined,
      error: {
        errorDescription: 'a1= expired'
      }
    })
    const freshNoteDetail = vi.fn().mockResolvedValueOnce({
      success: true,
      code: 0,
      message: 'ok',
      data: {
        data: { items: [{ note_card: { note_id: 'note-1' } }] }
      }
    })

    state.amagiClientFactory
      .mockReset()
      .mockImplementationOnce(() => createMockAmagiClient({ fetchNoteDetail: staleNoteDetail }))
      .mockImplementationOnce(() => createMockAmagiClient({ fetchNoteDetail: freshNoteDetail }))

    const base = new AmagiBase()
    const result = await base.amagi.xiaohongshu.fetcher.fetchNoteDetail({
      note_id: 'note-1', xsec_token: 'token'
    })

    expect(staleNoteDetail).toHaveBeenCalledTimes(1)
    expect(freshNoteDetail).toHaveBeenCalledTimes(1)
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(2)
    expect(state.refreshPlatform).toHaveBeenCalledWith('xiaohongshu', 'ensure')
    expect(result.data.data.items[0].note_card.note_id).toBe('note-1')
  })

  it('refreshes once after a Xiaohongshu HTTP 461 and retries on a client with the new cookie', async () => {
    const staleNoteDetail = vi.fn().mockResolvedValue(xiaohongshu461)
    const success = {
      success: true,
      code: 200,
      message: '获取成功',
      data: { data: { items: [{ note_card: { note_id: 'note-1' } }] } }
    }
    const freshNoteDetail = vi.fn().mockResolvedValue(success)
    state.amagiClientFactory
      .mockImplementationOnce(() => createMockAmagiClient({ fetchNoteDetail: staleNoteDetail }))
      .mockImplementationOnce(() => createMockAmagiClient({ fetchNoteDetail: freshNoteDetail }))
    state.refreshPlatform.mockImplementationOnce(async () => {
      state.xiaohongshuCookie = 'xhs-fresh-cookie'
      return true
    })

    const { amagi } = new AmagiBase()
    await expect(amagi.xiaohongshu.fetcher.fetchNoteDetail(xiaohongshuNoteOptions)).resolves.toBe(success)
    expect(staleNoteDetail).toHaveBeenCalledExactlyOnceWith(xiaohongshuNoteOptions)
    expect(freshNoteDetail).toHaveBeenCalledExactlyOnceWith(xiaohongshuNoteOptions)
    expect(state.refreshPlatform).toHaveBeenCalledExactlyOnceWith('xiaohongshu', 'ensure')
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(2)
    expect(state.amagiClientFactory).toHaveBeenNthCalledWith(1, expect.objectContaining({
      cookies: expect.objectContaining({ xiaohongshu: 'xhs-secret-cookie-value' })
    }))
    expect(state.amagiClientFactory).toHaveBeenNthCalledWith(2, expect.objectContaining({
      cookies: expect.objectContaining({ xiaohongshu: 'xhs-fresh-cookie' })
    }))
  })

  it('surfaces the retry AmagiError after another Xiaohongshu HTTP 461 and skips refresh during cooldown', async () => {
    const retryError = { ...xiaohongshu461.error, amagiMessage: '刷新后的请求仍被拒绝' }
    const staleNoteDetail = vi.fn().mockResolvedValue(xiaohongshu461)
    const freshNoteDetail = vi.fn().mockResolvedValue({ ...xiaohongshu461, error: retryError })
    state.amagiClientFactory
      .mockImplementationOnce(() => createMockAmagiClient({ fetchNoteDetail: staleNoteDetail }))
      .mockImplementationOnce(() => createMockAmagiClient({ fetchNoteDetail: freshNoteDetail }))

    const { amagi } = new AmagiBase()
    const fetch = () => amagi.xiaohongshu.fetcher.fetchNoteDetail(xiaohongshuNoteOptions)
    const first = fetch()
    await expect(first).rejects.toBeInstanceOf(AmagiError)
    await expect(first).rejects.toMatchObject({ code: 461, rawError: retryError })
    expect(staleNoteDetail).toHaveBeenCalledTimes(1)
    expect(freshNoteDetail).toHaveBeenCalledTimes(1)
    expect(state.refreshPlatform).toHaveBeenCalledExactlyOnceWith('xiaohongshu', 'ensure')
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(2)

    await expect(fetch()).rejects.toMatchObject({ code: 461, rawError: retryError })
    expect(freshNoteDetail).toHaveBeenCalledTimes(2)
    expect(state.refreshPlatform).toHaveBeenCalledTimes(1)
    expect(state.amagiClientFactory).toHaveBeenCalledTimes(2)
  })
})
