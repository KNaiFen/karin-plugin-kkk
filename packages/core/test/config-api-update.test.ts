import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  allConfig: {
    app: {
      autoUpdate: true,
      autoRestartOnInstalledUpdate: false,
      longTaskCompletionNotify: true,
      longTaskCompletionNotifyThresholdMs: 300000,
      removeCache: true,
      summaryParse: {
        switch: false,
        keywords: ['总结'],
        sendParsedContent: false,
        llm: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: '',
          model: 'gpt-4o-mini',
          timeoutMs: 60000,
          retryCount: 1,
          retryDelayMs: 1500,
          webSearchEnabled: false,
          reasoningEnabled: true,
          reasoningEffort: 'high'
        },
        asr: {
          mode: 'cloud',
          whisperCppPath: 'whisper-cli',
          modelPath: '',
          language: 'zh',
          threads: 4,
          ffmpegPath: 'ffmpeg',
          audioBitrateKbps: 24,
          maxSegmentMinutes: 30,
          cloud: {
            baseUrl: 'https://api.siliconflow.cn/v1',
            apiKey: '',
            model: 'FunAudioLLM/SenseVoiceSmall',
            timeoutMs: 45000,
            retryCount: 1,
            retryDelayMs: 1500
          }
        }
      },
      detailedSummaryParse: {
        switch: false,
        keywords: ['详细总结', '深度总结'],
        sendParsedContent: false,
        markdownRender: {
          enabled: false,
          sendTextVersion: false,
          fontSizePx: 16,
          multiPageEnabled: true,
          multiPageTriggerAspectRatio: 3,
          multiPageMaxAspectRatio: 2.2
        },
        llm: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: '',
          model: 'gpt-5-mini',
          timeoutMs: 90000,
          retryCount: 1,
          retryDelayMs: 1500,
          webSearchEnabled: true,
          reasoningEnabled: true,
          reasoningEffort: 'high'
        },
        asr: {
          mode: 'cloud',
          whisperCppPath: 'whisper-cli',
          modelPath: '',
          language: 'zh',
          threads: 4,
          ffmpegPath: 'ffmpeg',
          audioBitrateKbps: 24,
          maxSegmentMinutes: 30,
          cloud: {
            baseUrl: 'https://api.openai.com/v1',
            apiKey: '',
            model: 'gpt-4o-mini-transcribe',
            timeoutMs: 45000,
            retryCount: 1,
            retryDelayMs: 1500
          }
        }
      }
      ,
      transcriptOriginal: {
        switch: false,
        keywords: ['转写原文', '原文'],
        sendParsedContent: false,
        markdownRender: {
          enabled: false,
          sendTextVersion: false,
          fontSizePx: 16,
          multiPageEnabled: true,
          multiPageTriggerAspectRatio: 3,
          multiPageMaxAspectRatio: 2.2
        },
        llm: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: '',
          model: 'gpt-5-mini',
          timeoutMs: 90000,
          retryCount: 1,
          retryDelayMs: 1500,
          reasoningEnabled: true,
          reasoningEffort: 'high'
        },
        asr: {
          mode: 'cloud',
          whisperCppPath: 'whisper-cli',
          modelPath: '',
          language: 'zh',
          threads: 4,
          ffmpegPath: 'ffmpeg',
          audioBitrateKbps: 24,
          maxSegmentMinutes: 30,
          cloud: {
            baseUrl: 'https://api.openai.com/v1',
            apiKey: '',
            model: 'gpt-4o-mini-transcribe',
            timeoutMs: 45000,
            retryCount: 1,
            retryDelayMs: 1500
          }
        }
      }
    },
    guestCookie: {
      switch: true,
      refreshIntervalHours: 12,
      refreshJitterMinutes: 60,
      minRefreshAgeHours: 6,
      httpTimeoutSeconds: 20,
      browserTimeoutSeconds: 30,
      pageSettleSeconds: 3,
      blockMedia: true,
      blockFont: true,
      logging: {
        switch: true,
        retentionDays: 30,
        maxFileSizeMB: 10
      },
      douyin: {
        switch: true,
        pageUrl: 'https://www.douyin.com/jingxuan?enter=guide',
        testUrl: 'https://v.douyin.com/pGDQzKiWtBM/',
        requiredCookies: ['ttwid', 's_v_web_id']
      },
      xiaohongshu: {
        switch: true,
        pageUrl: 'https://www.xiaohongshu.com/explore',
        testUrl: 'http://xhslink.cn/o/1wPOQ9a9RyI',
        requiredCookies: ['a1', 'webId', 'web_session']
      },
      tiktok: {
        switch: true,
        pageUrl: 'https://www.tiktok.com/',
        testUrl: 'https://vt.tiktok.com/ZSxVY1Gos/',
        requiredCookies: ['ttwid', 'msToken']
      },
      heybox: {
        switch: true,
        pageUrl: 'https://www.xiaoheihe.cn/',
        testUrl: 'https://www.xiaoheihe.cn/app/bbs/link/4a9471857e40',
        requiredCookies: ['x_xhh_tokenid']
      },
      zhihu: {
        switch: true,
        pageUrl: 'https://www.zhihu.com/',
        testUrl: 'https://www.zhihu.com/question/19550283/answer/122329247',
        requiredCookies: ['_zap', 'd_c0']
      },
      weibo: {
        switch: true,
        pageUrl: 'https://m.weibo.cn/',
        testUrl: 'https://weibo.com/5955106173/R2YQog7Pb',
        requiredCookies: ['SUB', 'SUBP']
      }
    },
    pushlist: {
      douyin: [],
      bilibili: []
    },
    douyin: { switch: true },
    cookies: {
      bilibili: 'bili-current',
      bilibiliRefreshToken: 'private-token',
      douyin: 'douyin-current',
      xiaohongshu: undefined as string | null | undefined
    },
    xiaohongshu: { subCommentCount: 0 },
    bilibili: {
      push: {
        riskCooldownEnabled: true,
        riskCooldownMs: 3600000
      }
    },
    weibo: {
      switch: true,
      sendContent: ['info', 'image', 'video'],
      renderCard: {
        enable: true,
        includeImages: false
      },
      plainTitleReply: {
        switch: true,
        types: ['video', 'image', 'text']
      }
    },
    github: {
      switch: true,
      sendContent: ['info', 'image'],
      renderCard: {
        enable: true,
        includeImages: false
      },
      plainTitleReply: {
        switch: true,
        types: ['text', 'image']
      },
      token: ''
    }
  },
  modifyPro: vi.fn(),
  modify: vi.fn(),
  syncConfigToDatabase: vi.fn()
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    All: () => state.allConfig,
    ModifyPro: (...args: unknown[]) => state.modifyPro(...args),
    Modify: (...args: unknown[]) => state.modify(...args),
    syncConfigToDatabase: () => state.syncConfigToDatabase()
  }
}))

const { getAllConfig, getConfigModule, patchConfigItem, updateAllConfig, updateConfigModule } = await import('../src/module/server/api/config')

const createResponse = () => {
  const response = {
    statusCode: 200,
    payload: null as any,
    status (code: number) {
      this.statusCode = code
      return this
    },
    json (payload: any) {
      this.payload = payload
      return this
    }
  }

  return response
}

describe('config api update', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.allConfig.guestCookie.douyin.switch = true
    Object.assign(state.allConfig.cookies, { bilibili: 'bili-current', bilibiliRefreshToken: 'private-token', douyin: 'douyin-current', xiaohongshu: undefined })
    state.modifyPro.mockReset().mockResolvedValue(true)
    state.syncConfigToDatabase.mockResolvedValue(undefined)
  })

  const configRequest = async (handler: typeof getAllConfig, module?: string, body?: unknown) => {
    const response = createResponse()
    await handler({ params: { module }, body } as unknown as Parameters<typeof handler>[0], response as unknown as Parameters<typeof handler>[1])
    return response
  }

  const writeCookiePatch = () => {
    state.modifyPro.mockImplementation(async (module: string, patch: (current: typeof state.allConfig.cookies) => Partial<typeof state.allConfig.cookies>) => {
      expect(module).toBe('cookies')
      Object.assign(state.allConfig.cookies, patch({ ...state.allConfig.cookies }))
      return true
    })
  }

  it('never includes the private token in GET, PUT, or PATCH config responses, and keeps it when the Bilibili Cookie is unchanged', async () => {
    state.allConfig.guestCookie.douyin.switch = false
    writeCookiePatch()
    const responses = [
      await configRequest(getAllConfig),
      await configRequest(getConfigModule, 'cookies'),
      await configRequest(updateAllConfig, undefined, { cookies: { douyin: 'douyin-next' } }),
      await configRequest(updateConfigModule, 'cookies', { config: { bilibili: 'bili-current' } }),
      await configRequest(patchConfigItem, 'cookies', { key: 'bilibili', value: 'bili-current' })
    ]
    for (const response of responses) {
      expect(response.statusCode).toBe(200)
      expect(response.payload.success).toBe(true)
      expect(JSON.stringify(response.payload)).not.toMatch(/bilibiliRefreshToken|private-token/)
    }
    expect(state.allConfig.cookies).toEqual({ bilibili: 'bili-current', bilibiliRefreshToken: 'private-token', douyin: 'douyin-next' })
  })

  it.each(['replacement-cookie', ''])('invalidates the old token when the API sets the Bilibili Cookie to %j', async newCookie => {
    writeCookiePatch()
    const response = await configRequest(patchConfigItem, 'cookies', { key: 'bilibili', value: newCookie })
    expect(response.statusCode).toBe(200)
    expect(response.payload.data).toEqual({ bilibili: newCookie, douyin: 'douyin-current' })
    expect(state.allConfig.cookies.bilibiliRefreshToken).toBe('')
  })

  it('rejects private token submissions through all three generic write shapes', async () => {
    const responses = [
      await configRequest(updateAllConfig, undefined, { cookies: { bilibiliRefreshToken: 'injected-token' } }),
      await configRequest(updateConfigModule, 'cookies', { config: { bilibiliRefreshToken: 'injected-token' } }),
      await configRequest(patchConfigItem, 'cookies', { key: 'bilibiliRefreshToken', value: 'injected-token' })
    ]
    for (const response of responses) {
      expect(response.statusCode).toBe(400)
      expect(JSON.stringify(response.payload)).not.toMatch(/bilibiliRefreshToken|private-token|injected-token/)
    }
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it('rejects a PATCH that changes a managed Cookie and explains how to unlock it', async () => {
    const response = await configRequest(patchConfigItem, 'cookies', { key: 'douyin', value: 'douyin-current ' })

    expect(response.statusCode).toBe(400)
    expect(response.payload).toEqual({
      success: false,
      message: '抖音已开启游客 Cookie 自动获取，无法手动修改，请先关闭对应平台的自动获取开关',
      data: null
    })
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it('returns the current public Cookies without writing a same-value managed PATCH', async () => {
    const response = await configRequest(patchConfigItem, 'cookies', { key: 'douyin', value: 'douyin-current' })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(true)
    expect(response.payload.data.douyin).toBe('douyin-current')
    expect(response.payload.data).not.toHaveProperty('bilibiliRefreshToken')
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it.each([
    { current: null, submitted: '' },
    { current: '', submitted: undefined },
    { current: undefined, submitted: null }
  ])('treats managed PATCH empty values as equal: $current and $submitted', async ({ current, submitted }) => {
    state.allConfig.cookies.xiaohongshu = current
    const response = await configRequest(patchConfigItem, 'cookies', { key: 'xiaohongshu', value: submitted })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(true)
    expect(response.payload.data.xiaohongshu).toBe(current)
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it('rejects the entire Cookie module update and lists every changed managed platform', async () => {
    const response = await configRequest(updateConfigModule, 'cookies', {
      bilibili: 'bili-next',
      douyin: 'manual-douyin',
      xiaohongshu: 'manual-xiaohongshu'
    })

    expect(response.statusCode).toBe(400)
    expect(response.payload.message).toBe('抖音、小红书已开启游客 Cookie 自动获取，无法手动修改，请先关闭对应平台的自动获取开关')
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it('writes only editable Cookie fields in a module update with unchanged managed values', async () => {
    state.allConfig.cookies.xiaohongshu = null
    writeCookiePatch()
    const response = await configRequest(updateConfigModule, 'cookies', {
      bilibili: 'bili-next', douyin: 'douyin-current', xiaohongshu: ''
    })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(true)
    expect(response.payload.data).toEqual({ bilibili: 'bili-next', douyin: 'douyin-current', xiaohongshu: null })
    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('cookies', expect.any(Function))
    const [, changes] = state.modifyPro.mock.calls[0]
    expect(changes({ bilibili: 'bili-current', douyin: 'douyin-refreshed', xiaohongshu: 'xiaohongshu-refreshed' }))
      .toEqual({ bilibili: 'bili-next', bilibiliRefreshToken: '' })
    expect(state.allConfig.cookies.bilibiliRefreshToken).toBe('')
    expect(state.allConfig.cookies.xiaohongshu).toBeNull()
  })

  it('does not rewrite Cookies when a module update contains only unchanged managed fields', async () => {
    const response = await configRequest(updateConfigModule, 'cookies', { douyin: 'douyin-current', xiaohongshu: null })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(true)
    expect(response.payload.data).not.toHaveProperty('bilibiliRefreshToken')
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it('saves the guest switch before the unlocked Cookie in a bulk request with Cookies listed first', async () => {
    writeCookiePatch()
    state.modifyPro.mockImplementationOnce(async (module: string, patch: { douyin: { switch: boolean } }) => {
      expect(module).toBe('guestCookie')
      state.allConfig.guestCookie.douyin.switch = patch.douyin.switch
      return true
    })
    const response = await configRequest(updateAllConfig, undefined, {
      cookies: { douyin: 'manual-douyin', xiaohongshu: '' },
      guestCookie: { 'douyin.switch': false }
    })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(true)
    expect(state.modifyPro.mock.calls).toEqual([
      ['guestCookie', { douyin: { switch: false } }],
      ['cookies', expect.any(Function)]
    ])
    expect(response.payload.data.results).toEqual([
      { module: 'guestCookie', success: true },
      { module: 'cookies', success: true }
    ])
    expect(response.payload.data.config.cookies.douyin).toBe('manual-douyin')
    expect(state.allConfig.cookies.xiaohongshu).toBeUndefined()
  })

  it.each(['false', 'throw'] as const)('skips dependent Cookie writes if saving the unlock returns %s', async failure => {
    if (failure === 'false') state.modifyPro.mockResolvedValueOnce(false)
    else state.modifyPro.mockRejectedValueOnce(new Error('write failed'))

    const response = await configRequest(updateAllConfig, undefined, {
      cookies: { douyin: 'manual-douyin', bilibili: 'bili-next' },
      guestCookie: { douyin: { switch: false } },
      app: { removeCache: false }
    })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(false)
    expect(state.modifyPro.mock.calls).toEqual([
      ['guestCookie', { douyin: { switch: false } }],
      ['app', { removeCache: false }]
    ])
    expect(response.payload.data.results).toEqual([
      { module: 'guestCookie', success: false, ...(failure === 'throw' ? { error: 'write failed' } : {}) },
      { module: 'cookies', success: false, error: '游客 Cookie 自动获取开关保存失败，已跳过对应平台 Cookie 写入' },
      { module: 'app', success: true }
    ])
  })

  it('still writes independent Cookies if an unrelated guest setting fails to save', async () => {
    writeCookiePatch()
    state.modifyPro.mockResolvedValueOnce(false)
    const response = await configRequest(updateAllConfig, undefined, {
      cookies: { bilibili: 'bili-next' },
      guestCookie: { 'douyin.switch': false }
    })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(false)
    expect(state.modifyPro.mock.calls).toEqual([
      ['guestCookie', { douyin: { switch: false } }],
      ['cookies', expect.any(Function)]
    ])
    expect(response.payload.data.results).toEqual([
      { module: 'guestCookie', success: false },
      { module: 'cookies', success: true }
    ])
    expect(state.allConfig.cookies.bilibili).toBe('bili-next')
  })

  it('keeps a successful result without writing the Cookie module when all managed values are unchanged', async () => {
    const response = await configRequest(updateAllConfig, undefined, {
      cookies: { douyin: 'douyin-current', xiaohongshu: '' },
      app: { removeCache: false }
    })

    expect(response.statusCode).toBe(200)
    expect(response.payload.success).toBe(true)
    expect(response.payload.data.results).toEqual([
      { module: 'cookies', success: true },
      { module: 'app', success: true }
    ])
    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('app', { removeCache: false })
  })

  it.each([false, true])('rejects a bulk managed Cookie change before any write, even if management is newly enabled: %s', async newlyEnabled => {
    state.allConfig.guestCookie.douyin.switch = !newlyEnabled
    const response = await configRequest(updateAllConfig, undefined, {
      app: { removeCache: false },
      cookies: { douyin: 'manual-douyin' },
      guestCookie: newlyEnabled ? { 'douyin.switch': true } : { 'xiaohongshu.switch': false }
    })

    expect(response.statusCode).toBe(400)
    expect(response.payload).toMatchObject({ success: false, message: expect.stringContaining('抖音已开启游客 Cookie 自动获取') })
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it.each([-1, 51, 0.5, '1', null])('rejects Xiaohongshu sub-comment count %j on API update and patch', async subCommentCount => {
    expect((await configRequest(updateConfigModule, 'xiaohongshu', { subCommentCount })).statusCode).toBe(400)
    expect((await configRequest(patchConfigItem, 'xiaohongshu', { key: 'subCommentCount', value: subCommentCount })).statusCode).toBe(400)
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it.each([0, 50])('accepts boundary Xiaohongshu sub-comment count %d on API update and patch', async subCommentCount => {
    expect((await configRequest(updateConfigModule, 'xiaohongshu', { subCommentCount })).statusCode).toBe(200)
    expect((await configRequest(patchConfigItem, 'xiaohongshu', { key: 'subCommentCount', value: subCommentCount })).statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('xiaohongshu', { subCommentCount })
    expect(state.modify).toHaveBeenCalledExactlyOnceWith('xiaohongshu', 'subCommentCount', subCommentCount)
  })

  it('returns an error and skips subscription sync when pushlist persistence fails', async () => {
    state.modifyPro.mockResolvedValue(false)
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'pushlist' },
      body: {
        douyin: [],
        bilibili: []
      }
    } as any, res as any)

    expect(res.statusCode).toBe(500)
    expect(res.payload).toMatchObject({
      success: false,
      message: '配置更新失败',
      data: null
    })
    expect(state.syncConfigToDatabase).not.toHaveBeenCalled()
  })

  it('returns an error when pushlist subscription sync fails after persistence', async () => {
    state.syncConfigToDatabase.mockRejectedValue(new Error('database unavailable'))
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'pushlist' },
      body: {
        douyin: [],
        bilibili: []
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('pushlist', {
      douyin: [],
      bilibili: []
    })
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(500)
    expect(res.payload).toEqual({
      success: false,
      message: '配置已保存，但订阅数据库同步失败',
      data: null
    })
  })

  it('persists and synchronizes a pushlist item patch through ModifyPro', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'pushlist' },
      body: {
        key: 'douyin',
        value: []
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('pushlist', {
      douyin: []
    })
    expect(state.modify).not.toHaveBeenCalled()
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('keeps concurrent platform patches scoped to the submitted platform', async () => {
    const douyinRes = createResponse()
    const bilibiliRes = createResponse()

    await Promise.all([
      patchConfigItem({
        params: { module: 'pushlist' },
        body: { key: 'douyin', value: [] }
      } as any, douyinRes as any),
      patchConfigItem({
        params: { module: 'pushlist' },
        body: { key: 'bilibili', value: [] }
      } as any, bilibiliRes as any)
    ])

    expect(state.modifyPro.mock.calls).toEqual(expect.arrayContaining([
      ['pushlist', { douyin: [] }],
      ['pushlist', { bilibili: [] }]
    ]))
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(2)
    expect(douyinRes.statusCode).toBe(200)
    expect(bilibiliRes.statusCode).toBe(200)
  })

  it('skips pushlist subscription sync when an item patch cannot be persisted', async () => {
    state.modifyPro.mockResolvedValue(false)
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'pushlist' },
      body: {
        key: 'bilibili',
        value: []
      }
    } as any, res as any)

    expect(state.syncConfigToDatabase).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(500)
    expect(res.payload).toEqual({
      success: false,
      message: '配置更新失败',
      data: null
    })
  })

  it('reports a fixed error when an item patch subscription sync fails', async () => {
    state.syncConfigToDatabase.mockRejectedValue(new Error('database unavailable'))
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'pushlist' },
      body: {
        key: 'douyin',
        value: []
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledTimes(1)
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(500)
    expect(res.payload).toEqual({
      success: false,
      message: '配置已保存，但订阅数据库同步失败',
      data: null
    })
  })

  it('marks a bulk pushlist update failed when subscription sync fails', async () => {
    state.syncConfigToDatabase.mockRejectedValue(new Error('database unavailable'))
    const res = createResponse()

    await updateAllConfig({
      body: {
        pushlist: {
          douyin: [],
          bilibili: []
        }
      }
    } as any, res as any)

    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(200)
    expect(res.payload).toMatchObject({
      success: false,
      message: '部分配置更新失败',
      data: {
        results: [{
          module: 'pushlist',
          success: false,
          error: '订阅数据库同步失败'
        }]
      }
    })
  })

  it('normalizes dotted payloads before persisting module config', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'weibo' },
      body: {
        'renderCard.enable': false,
        'renderCard.includeImages': true,
        'plainTitleReply.switch': false,
        'plainTitleReply.types': ['image']
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('weibo', {
      renderCard: {
        enable: false,
        includeImages: true
      },
      plainTitleReply: {
        switch: false,
        types: ['image']
      }
    })
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('updates github config with dotted payloads and token field', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'github' },
      body: {
        'renderCard.enable': false,
        'renderCard.includeImages': true,
        'plainTitleReply.switch': false,
        'plainTitleReply.types': ['image'],
        token: 'ghp_test',
        'proxy.switch': true,
        'proxy.host': '127.0.0.1',
        'proxy.port': 7894,
        'proxy.protocol': 'https',
        'proxy.auth.username': 'proxy-user',
        'proxy.auth.password': 'proxy-pass'
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('github', {
      renderCard: {
        enable: false,
        includeImages: true
      },
      plainTitleReply: {
        switch: false,
        types: ['image']
      },
      token: 'ghp_test',
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7894,
        protocol: 'https',
        auth: {
          username: 'proxy-user',
          password: 'proxy-pass'
        }
      }
    })
  })

  it('persists autoRestartOnInstalledUpdate through the app module config api', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'app' },
      body: {
        autoUpdate: true,
        autoRestartOnInstalledUpdate: true
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      autoUpdate: true,
      autoRestartOnInstalledUpdate: true
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('persists long task completion notify settings through the app module config api', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'app' },
      body: {
        longTaskCompletionNotify: false,
        longTaskCompletionNotifyThresholdMs: 480000
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      longTaskCompletionNotify: false,
      longTaskCompletionNotifyThresholdMs: 480000
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('persists bilibili push risk cooldown settings through the bilibili module config api', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'bilibili' },
      body: {
        'push.riskCooldownEnabled': false,
        'push.riskCooldownMs': 1800000
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('bilibili', expect.objectContaining({
      push: expect.objectContaining({
        riskCooldownEnabled: false,
        riskCooldownMs: 1800000
      })
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('reads summaryParse from app.summaryParse via config module alias', async () => {
    const res = createResponse()

    await getConfigModule({
      params: { module: 'summaryParse' }
    } as any, res as any)

    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
    expect(res.payload?.data).toEqual(state.allConfig.app.summaryParse)
  })

  it('reads detailedSummaryParse from app.detailedSummaryParse via config module alias', async () => {
    const res = createResponse()

    await getConfigModule({
      params: { module: 'detailedSummaryParse' }
    } as any, res as any)

    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
    expect(res.payload?.data).toEqual(state.allConfig.app.detailedSummaryParse)
  })

  it('reads transcriptOriginal from app.transcriptOriginal via config module alias', async () => {
    const res = createResponse()

    await getConfigModule({
      params: { module: 'transcriptOriginal' }
    } as any, res as any)

    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
    expect(res.payload?.data).toEqual(state.allConfig.app.transcriptOriginal)
  })

  it('normalizes nested summary parse payloads before persisting alias module config', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'summaryParse' },
      body: {
        switch: true,
        keywords: ['总结', '速览'],
        sendParsedContent: true,
        'llm.baseUrl': 'https://example.com/v1',
        'llm.apiKey': 'secret',
        'llm.model': 'qwen-plus',
        'llm.timeoutMs': 45000,
        'llm.retryCount': 2,
        'llm.retryDelayMs': 2000,
        'llm.webSearchEnabled': true,
        'llm.reasoningEnabled': true,
        'llm.reasoningEffort': 'medium',
        'asr.mode': 'local',
        'asr.whisperCppPath': '/usr/local/bin/whisper-cli',
        'asr.modelPath': '/models/ggml.bin',
        'asr.language': 'zh',
        'asr.threads': 8,
        'asr.ffmpegPath': '/usr/local/bin/ffmpeg',
        'asr.audioBitrateKbps': 32,
        'asr.maxSegmentMinutes': 25,
        'asr.cloud.baseUrl': 'https://api.siliconflow.cn/v1',
        'asr.cloud.apiKey': 'asr-secret',
        'asr.cloud.model': 'FunAudioLLM/SenseVoiceSmall',
        'asr.cloud.timeoutMs': 55000
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      summaryParse: {
        switch: true,
        keywords: ['总结', '速览'],
        sendParsedContent: true,
        llm: {
          baseUrl: 'https://example.com/v1',
          apiKey: 'secret',
          model: 'qwen-plus',
          timeoutMs: 45000,
          retryCount: 2,
          retryDelayMs: 2000,
          webSearchEnabled: true,
          reasoningEnabled: true,
          reasoningEffort: 'medium'
        },
        asr: {
          mode: 'local',
          whisperCppPath: '/usr/local/bin/whisper-cli',
          modelPath: '/models/ggml.bin',
          language: 'zh',
          threads: 8,
          ffmpegPath: '/usr/local/bin/ffmpeg',
          audioBitrateKbps: 32,
          maxSegmentMinutes: 25,
          cloud: expect.objectContaining({
            baseUrl: 'https://api.siliconflow.cn/v1',
            apiKey: 'asr-secret',
            model: 'FunAudioLLM/SenseVoiceSmall',
            timeoutMs: 55000
          })
        }
      }
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('patches summaryParse nested items via the app config file', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'summaryParse' },
      body: {
        key: 'llm.timeoutMs',
        value: 45000
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'summaryParse.llm.timeoutMs', 45000)
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('patches autoRestartOnInstalledUpdate via the app config file', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'app' },
      body: {
        key: 'autoRestartOnInstalledUpdate',
        value: true
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'autoRestartOnInstalledUpdate', true)
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('patches longTaskCompletionNotify via the app config file', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'app' },
      body: {
        key: 'longTaskCompletionNotify',
        value: false
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'longTaskCompletionNotify', false)
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('patches longTaskCompletionNotifyThresholdMs via the app config file', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'app' },
      body: {
        key: 'longTaskCompletionNotifyThresholdMs',
        value: 420000
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'longTaskCompletionNotifyThresholdMs', 420000)
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('normalizes nested detailed summary parse payloads before persisting alias module config', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'detailedSummaryParse' },
      body: {
        switch: true,
        keywords: ['详细总结', '研报'],
        sendParsedContent: true,
        'markdownRender.enabled': true,
        'markdownRender.sendTextVersion': true,
        'markdownRender.fontSizePx': 18,
        'markdownRender.multiPageEnabled': true,
        'markdownRender.multiPageTriggerAspectRatio': 3.5,
        'markdownRender.multiPageMaxAspectRatio': 2.05,
        'llm.baseUrl': 'https://api.openai.com/v1',
        'llm.apiKey': 'openai-secret',
        'llm.model': 'gpt-5',
        'llm.timeoutMs': 90000,
        'llm.retryCount': 2,
        'llm.retryDelayMs': 2500,
        'llm.webSearchEnabled': true,
        'llm.reasoningEnabled': true,
        'llm.reasoningEffort': 'xhigh',
        'asr.mode': 'local',
        'asr.whisperCppPath': '/usr/local/bin/whisper-cli',
        'asr.modelPath': '/models/ggml.bin',
        'asr.language': 'zh',
        'asr.threads': 8,
        'asr.ffmpegPath': '/usr/local/bin/ffmpeg',
        'asr.audioBitrateKbps': 32,
        'asr.maxSegmentMinutes': 25,
        'asr.cloud.baseUrl': 'https://api.openai.com/v1',
        'asr.cloud.apiKey': 'asr-secret',
        'asr.cloud.model': 'gpt-4o-mini-transcribe',
        'asr.cloud.timeoutMs': 55000
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      detailedSummaryParse: {
        switch: true,
        keywords: ['详细总结', '研报'],
        sendParsedContent: true,
        markdownRender: {
          enabled: true,
          sendTextVersion: true,
          fontSizePx: 18,
          multiPageEnabled: true,
          multiPageTriggerAspectRatio: 3.5,
          multiPageMaxAspectRatio: 2.05
        },
        llm: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'openai-secret',
          model: 'gpt-5',
          timeoutMs: 90000,
          retryCount: 2,
          retryDelayMs: 2500,
          webSearchEnabled: true,
          reasoningEnabled: true,
          reasoningEffort: 'xhigh'
        },
        asr: {
          mode: 'local',
          whisperCppPath: '/usr/local/bin/whisper-cli',
          modelPath: '/models/ggml.bin',
          language: 'zh',
          threads: 8,
          ffmpegPath: '/usr/local/bin/ffmpeg',
          audioBitrateKbps: 32,
          maxSegmentMinutes: 25,
          cloud: expect.objectContaining({
            baseUrl: 'https://api.openai.com/v1',
            apiKey: 'asr-secret',
            model: 'gpt-4o-mini-transcribe',
            timeoutMs: 55000
          })
        }
      }
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('normalizes nested transcript original payloads before persisting alias module config', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'transcriptOriginal' },
      body: {
        switch: true,
        keywords: ['转写原文', '原文'],
        sendParsedContent: true,
        'markdownRender.enabled': true,
        'markdownRender.sendTextVersion': true,
        'markdownRender.fontSizePx': 18,
        'markdownRender.multiPageEnabled': true,
        'markdownRender.multiPageTriggerAspectRatio': 3.5,
        'markdownRender.multiPageMaxAspectRatio': 2.05,
        'llm.baseUrl': 'https://api.openai.com/v1',
        'llm.apiKey': 'openai-secret',
        'llm.model': 'gpt-5',
        'llm.timeoutMs': 90000,
        'llm.retryCount': 2,
        'llm.retryDelayMs': 2500,
        'llm.reasoningEnabled': true,
        'llm.reasoningEffort': 'xhigh',
        'asr.mode': 'local',
        'asr.whisperCppPath': '/usr/local/bin/whisper-cli',
        'asr.modelPath': '/models/ggml.bin',
        'asr.language': 'zh',
        'asr.threads': 8,
        'asr.ffmpegPath': '/usr/local/bin/ffmpeg',
        'asr.audioBitrateKbps': 32,
        'asr.maxSegmentMinutes': 25,
        'asr.cloud.baseUrl': 'https://api.openai.com/v1',
        'asr.cloud.apiKey': 'asr-secret',
        'asr.cloud.model': 'gpt-4o-mini-transcribe',
        'asr.cloud.timeoutMs': 55000
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      transcriptOriginal: expect.objectContaining({
        switch: true,
        keywords: ['转写原文', '原文'],
        sendParsedContent: true,
        markdownRender: expect.objectContaining({
          enabled: true,
          sendTextVersion: true,
          fontSizePx: 18,
          multiPageEnabled: true,
          multiPageTriggerAspectRatio: 3.5,
          multiPageMaxAspectRatio: 2.05
        }),
        llm: expect.objectContaining({
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'openai-secret',
          model: 'gpt-5',
          timeoutMs: 90000,
          retryCount: 2,
          retryDelayMs: 2500,
          reasoningEnabled: true,
          reasoningEffort: 'xhigh'
        })
      })
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('patches detailedSummaryParse nested items via the app config file', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'detailedSummaryParse' },
      body: {
        key: 'llm.reasoningEffort',
        value: 'medium'
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'detailedSummaryParse.llm.reasoningEffort', 'medium')
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('patches transcriptOriginal nested items via the app config file', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'transcriptOriginal' },
      body: {
        key: 'llm.reasoningEffort',
        value: 'medium'
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'transcriptOriginal.llm.reasoningEffort', 'medium')
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('maps summaryParse in bulk updates back into app.summaryParse', async () => {
    const res = createResponse()

    await updateAllConfig({
      body: {
        summaryParse: {
          'llm.timeoutMs': 52000,
          'llm.retryCount': 3,
          'llm.reasoningEnabled': true,
          'llm.reasoningEffort': 'xhigh',
          'llm.webSearchEnabled': true
        },
        weibo: {
          'renderCard.enable': false
        }
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      summaryParse: expect.objectContaining({
        llm: expect.objectContaining({
          timeoutMs: 52000,
          retryCount: 3,
          reasoningEnabled: true,
          reasoningEffort: 'xhigh',
          webSearchEnabled: true
        })
      })
    }))
    expect(state.modifyPro).toHaveBeenCalledWith('weibo', {
      renderCard: {
        enable: false
      }
    })
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('keeps autoRestartOnInstalledUpdate in app during bulk updates', async () => {
    const res = createResponse()

    await updateAllConfig({
      body: {
        app: {
          autoRestartOnInstalledUpdate: true
        }
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      autoRestartOnInstalledUpdate: true
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('keeps long task completion notify settings in app during bulk updates', async () => {
    const res = createResponse()

    await updateAllConfig({
      body: {
        app: {
          longTaskCompletionNotify: false,
          longTaskCompletionNotifyThresholdMs: 420000
        }
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      longTaskCompletionNotify: false,
      longTaskCompletionNotifyThresholdMs: 420000
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('rejects unknown summaryParse dotted keys before persisting', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'summaryParse' },
      body: {
        'llm.timeoutMs': 52000,
        'llm.unknownField': 'bad'
      }
    } as any, res as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('非法配置项')
    expect(res.payload?.message).toContain('llm.unknownField')
  })

  it('rejects removed summary prompt keys before persisting', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'summaryParse' },
      body: {
        'prompt.system': '不应再允许'
      }
    } as any, res as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('非法配置项')
    expect(res.payload?.message).toContain('prompt.system')
  })

  it('rejects dangerous dotted keys before persisting module config', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'weibo' },
      body: {
        'renderCard.__proto__.polluted': true
      }
    } as any, res as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('非法配置项')
  })

  it('accepts summaryParse patch keys with or without alias prefix', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'summaryParse' },
      body: {
        key: 'summaryParse.llm.retryCount',
        value: 2
      }
    } as any, res as any)

    expect(state.modify).toHaveBeenCalledWith('app', 'summaryParse.llm.retryCount', 2)
    expect(res.statusCode).toBe(200)
  })

  it('maps detailedSummaryParse in bulk updates back into app.detailedSummaryParse', async () => {
    const res = createResponse()

    await updateAllConfig({
      body: {
        detailedSummaryParse: {
          'markdownRender.enabled': true,
          'markdownRender.sendTextVersion': true,
          'markdownRender.fontSizePx': 20,
          'markdownRender.multiPageEnabled': false,
          'markdownRender.multiPageTriggerAspectRatio': 3.4,
          'markdownRender.multiPageMaxAspectRatio': 2.1,
          'llm.reasoningEnabled': true,
          'llm.reasoningEffort': 'xhigh',
          'llm.webSearchEnabled': true
        },
        weibo: {
          'renderCard.enable': false
        }
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      detailedSummaryParse: expect.objectContaining({
        markdownRender: expect.objectContaining({
          enabled: true,
          sendTextVersion: true,
          fontSizePx: 20,
          multiPageEnabled: false,
          multiPageTriggerAspectRatio: 3.4,
          multiPageMaxAspectRatio: 2.1
        }),
        llm: expect.objectContaining({
          reasoningEnabled: true,
          reasoningEffort: 'xhigh',
          webSearchEnabled: true
        })
      })
    }))
    expect(state.modifyPro).toHaveBeenCalledWith('weibo', {
      renderCard: {
        enable: false
      }
    })
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('maps transcriptOriginal in bulk updates back into app.transcriptOriginal', async () => {
    const res = createResponse()

    await updateAllConfig({
      body: {
        transcriptOriginal: {
          'markdownRender.enabled': true,
          'markdownRender.sendTextVersion': true,
          'markdownRender.fontSizePx': 20,
          'markdownRender.multiPageEnabled': false,
          'markdownRender.multiPageTriggerAspectRatio': 3.4,
          'markdownRender.multiPageMaxAspectRatio': 2.1,
          'llm.reasoningEnabled': true,
          'llm.reasoningEffort': 'xhigh'
        },
        weibo: {
          'renderCard.enable': false
        }
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      transcriptOriginal: expect.objectContaining({
        markdownRender: expect.objectContaining({
          enabled: true,
          sendTextVersion: true,
          fontSizePx: 20,
          multiPageEnabled: false,
          multiPageTriggerAspectRatio: 3.4,
          multiPageMaxAspectRatio: 2.1
        }),
        llm: expect.objectContaining({
          reasoningEnabled: true,
          reasoningEffort: 'xhigh'
        })
      })
    }))
    expect(res.statusCode).toBe(200)
    expect(res.payload?.success).toBe(true)
  })

  it('rejects unknown transcriptOriginal dotted keys before persisting', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'transcriptOriginal' },
      body: {
        'llm.reasoningEnabled': true,
        'llm.unknownField': 'bad'
      }
    } as any, res as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('非法配置项')
    expect(res.payload?.message).toContain('llm.unknownField')
  })

  it('rejects unknown detailedSummaryParse dotted keys before persisting', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'detailedSummaryParse' },
      body: {
        'llm.reasoningEnabled': true,
        'llm.unknownField': 'bad'
      }
    } as any, res as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('非法配置项')
    expect(res.payload?.message).toContain('llm.unknownField')
  })

  it('rejects unknown patch keys before touching config files', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'summaryParse' },
      body: {
        key: 'llm.notAllowed',
        value: 'bad'
      }
    } as any, res as any)

    expect(state.modify).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('非法配置项')
  })

  it('rejects wrong value types and out-of-range values before persisting', async () => {
    const wrongTypeRes = createResponse()
    await updateConfigModule({
      params: { module: 'app' },
      body: {
        removeCache: 'false'
      }
    } as any, wrongTypeRes as any)

    expect(wrongTypeRes.statusCode).toBe(400)
    expect(wrongTypeRes.payload?.message).toContain('removeCache')
    expect(state.modifyPro).not.toHaveBeenCalled()

    const outOfRangeRes = createResponse()
    await updateConfigModule({
      params: { module: 'summaryParse' },
      body: {
        'llm.timeoutMs': 999
      }
    } as any, outOfRangeRes as any)

    expect(outOfRangeRes.statusCode).toBe(400)
    expect(outOfRangeRes.payload?.message).toContain('llm.timeoutMs')
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it.each([
    ['shareCommandParse', false], ['shareCommandParse', true]
  ])('accepts %s=%s in Douyin PUT and PATCH', async (key, value) => {
    const putRes = createResponse()
    await updateConfigModule({
      params: { module: 'douyin' },
      body: { [key]: value }
    } as Parameters<typeof updateConfigModule>[0], putRes as unknown as Parameters<typeof updateConfigModule>[1])

    expect(putRes.statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledWith('douyin', expect.objectContaining({ [key]: value }))

    const patchRes = createResponse()
    state.modify.mockResolvedValueOnce(true)
    await patchConfigItem({
      params: { module: 'douyin' },
      body: { key, value }
    } as Parameters<typeof patchConfigItem>[0], patchRes as unknown as Parameters<typeof patchConfigItem>[1])

    expect(patchRes.statusCode).toBe(200)
    expect(state.modify).toHaveBeenCalledWith('douyin', key, value)
  })

  it('rejects a string user.enable in Douyin PUT and PATCH before persistence', async () => {
    const putRes = createResponse()
    await updateConfigModule({
      params: { module: 'douyin' },
      body: { user: { enable: 'false' } }
    } as Parameters<typeof updateConfigModule>[0], putRes as unknown as Parameters<typeof updateConfigModule>[1])
    const patchRes = createResponse()
    await patchConfigItem({
      params: { module: 'douyin' },
      body: { key: 'user.enable', value: 'false' }
    } as Parameters<typeof patchConfigItem>[0], patchRes as unknown as Parameters<typeof patchConfigItem>[1])

    for (const res of [putRes, patchRes]) {
      expect(res.statusCode).toBe(400)
      expect(res.payload?.message).toContain('user.enable')
    }
    expect(state.modify).not.toHaveBeenCalled()
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it.each([false, true])('accepts livePhotoTip=%s in app PUT and PATCH', async (value) => {
    const putRes = createResponse()
    await updateConfigModule({
      params: { module: 'app' },
      body: { livePhotoTip: value }
    } as Parameters<typeof updateConfigModule>[0], putRes as unknown as Parameters<typeof updateConfigModule>[1])

    expect(putRes.statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({ livePhotoTip: value }))

    const patchRes = createResponse()
    state.modify.mockResolvedValueOnce(true)
    await patchConfigItem({
      params: { module: 'app' },
      body: { key: 'livePhotoTip', value }
    } as Parameters<typeof patchConfigItem>[0], patchRes as unknown as Parameters<typeof patchConfigItem>[1])

    expect(patchRes.statusCode).toBe(200)
    expect(state.modify).toHaveBeenCalledWith('app', 'livePhotoTip', value)
  })

  it('rejects a string livePhotoTip in app PUT and PATCH before persistence', async () => {
    const putRes = createResponse()
    await updateConfigModule({
      params: { module: 'app' },
      body: { livePhotoTip: 'false' }
    } as Parameters<typeof updateConfigModule>[0], putRes as unknown as Parameters<typeof updateConfigModule>[1])
    const patchRes = createResponse()
    await patchConfigItem({
      params: { module: 'app' },
      body: { key: 'livePhotoTip', value: 'false' }
    } as Parameters<typeof patchConfigItem>[0], patchRes as unknown as Parameters<typeof patchConfigItem>[1])

    for (const res of [putRes, patchRes]) {
      expect(res.statusCode).toBe(400)
      expect(res.payload?.message).toContain('livePhotoTip')
    }
    expect(state.modify).not.toHaveBeenCalled()
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it.each([false, true])('accepts sendDynamicInfoCard=%s in Bilibili PUT and PATCH', async (value) => {
    const putRes = createResponse()
    await updateConfigModule({
      params: { module: 'bilibili' },
      body: { sendDynamicInfoCard: value }
    } as Parameters<typeof updateConfigModule>[0], putRes as unknown as Parameters<typeof updateConfigModule>[1])

    expect(putRes.statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledWith('bilibili', expect.objectContaining({ sendDynamicInfoCard: value }))

    const patchRes = createResponse()
    state.modify.mockResolvedValueOnce(true)
    await patchConfigItem({
      params: { module: 'bilibili' },
      body: { key: 'sendDynamicInfoCard', value }
    } as Parameters<typeof patchConfigItem>[0], patchRes as unknown as Parameters<typeof patchConfigItem>[1])

    expect(patchRes.statusCode).toBe(200)
    expect(state.modify).toHaveBeenCalledWith('bilibili', 'sendDynamicInfoCard', value)
  })

  it('rejects a string sendDynamicInfoCard in Bilibili PUT and PATCH before persistence', async () => {
    const putRes = createResponse()
    await updateConfigModule({
      params: { module: 'bilibili' },
      body: { sendDynamicInfoCard: 'false' }
    } as Parameters<typeof updateConfigModule>[0], putRes as unknown as Parameters<typeof updateConfigModule>[1])
    const patchRes = createResponse()
    await patchConfigItem({
      params: { module: 'bilibili' },
      body: { key: 'sendDynamicInfoCard', value: 'false' }
    } as Parameters<typeof patchConfigItem>[0], patchRes as unknown as Parameters<typeof patchConfigItem>[1])

    for (const res of [putRes, patchRes]) {
      expect(res.statusCode).toBe(400)
      expect(res.payload?.message).toContain('sendDynamicInfoCard')
    }
    expect(state.modify).not.toHaveBeenCalled()
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it('validates alias patch values against runtime schema constraints', async () => {
    const res = createResponse()

    await patchConfigItem({
      params: { module: 'summaryParse' },
      body: {
        key: 'llm.retryCount',
        value: 11
      }
    } as any, res as any)

    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('llm.retryCount')
    expect(state.modify).not.toHaveBeenCalled()
  })

  it('accepts a GET app payload in a following PUT without dropping summary aliases', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'app' },
      body: state.allConfig.app
    } as any, res as any)

    expect(res.statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      summaryParse: state.allConfig.app.summaryParse,
      detailedSummaryParse: state.allConfig.app.detailedSummaryParse,
      transcriptOriginal: state.allConfig.app.transcriptOriginal
    }))
  })

  it('accepts douyin runtime paths returned by GET during PUT round trips', async () => {
    const douyin = {
      switch: true,
      shareCommandParse: false,
      plainTitleReply: { switch: true, types: ['video', 'image', 'article', 'live'] },
      loginPerm: 'master',
      video: {
        sendContent: ['info', 'video', 'comment'],
        infoMode: 'image',
        textFields: ['cover', 'title', 'author', 'stats'],
        longTitleFullText: false,
        longTitleThreshold: 40,
        quality: '4k',
        maxAutoSize: 50,
        danmaku: {
          burn: false,
          area: 0.5,
          fontSize: 'medium',
          opacity: 70,
          verticalMode: 'off',
          codec: 'h265'
        }
      },
      gallery: {
        sendContent: ['info', 'images'],
        infoMode: 'text',
        textFields: ['title'],
        longTitleFullText: true,
        longTitleThreshold: 31,
        liveImageMergeMode: 'continuous'
      },
      article: {
        sendContent: ['content', 'images'],
        infoMode: 'text',
        textFields: ['cover', 'title']
      },
      live: {
        sendContent: ['info'],
        quality: 'auto',
        recordSeconds: 10
      },
      mix: { mode: 'select' },
      music: { sendContent: ['info', 'audio'] },
      user: { enable: true },
      textForward: { maxImages: 3, maxChars: 300 },
      comment: { limit: 5, subLimit: 5, collectImages: true },
      push: {
        switch: true,
        permission: 'master',
        cron: '*/10 * * * *',
        jitterSeconds: 0,
        parsedynamic: false,
        shareType: 'web',
        pushVideoQuality: '4k',
        pushMaxAutoVideoSize: 50
      }
    }
    state.allConfig.douyin = douyin as any
    const get = await configRequest(getConfigModule, 'douyin')
    expect(get.statusCode).toBe(200)
    expect(get.payload.data.gallery).toEqual(douyin.gallery)
    expect(get.payload.data.article).toEqual(douyin.article)
    const res = await configRequest(updateConfigModule, 'douyin', get.payload.data)

    expect(res.statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledWith('douyin', douyin)

    const empty = {
      video: { sendContent: [], textFields: [] },
      gallery: { sendContent: [], textFields: [] },
      article: { sendContent: [], textFields: [] },
      live: { sendContent: [] },
      music: { sendContent: [] }
    }
    expect((await configRequest(updateConfigModule, 'douyin', empty)).statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenLastCalledWith('douyin', empty)

    for (const [key, value] of [
      ['gallery.sendContent', []],
      ['gallery.textFields', []],
      ['gallery.infoMode', 'image'],
      ['gallery.longTitleThreshold', 10000],
      ['article.sendContent', ['content']],
      ['article.infoMode', 'text'],
      ['live.sendContent', ['info', 'record']],
      ['mix.mode', 'poster'],
      ['textForward.maxImages', 0],
      ['textForward.maxChars', 500]
    ] as const) {
      expect((await configRequest(patchConfigItem, 'douyin', { key, value })).statusCode).toBe(200)
      expect(state.modify).toHaveBeenLastCalledWith('douyin', key, value)
    }
  })

  it.each([
    ['gallery', 'sendContent', ['video']],
    ['gallery', 'infoMode', 'markdown'],
    ['gallery', 'textFields', ['desc']],
    ['gallery', 'longTitleThreshold', 10001],
    ['article', 'sendContent', ['video']],
    ['article', 'infoMode', 'html'],
    ['live', 'sendContent', ['media']],
    ['mix', 'mode', 'all'],
    ['textForward', 'maxImages', -1],
    ['textForward', 'maxChars', 20001]
  ])('rejects invalid Douyin %s.%s on PUT and PATCH', async (section, field, value) => {
    const key = `${section}.${field}`
    for (const response of [
      await configRequest(updateConfigModule, 'douyin', { [section]: { [field]: value } }),
      await configRequest(patchConfigItem, 'douyin', { key, value })
    ]) {
      expect(response.statusCode).toBe(400)
      expect(response.payload.message).toContain(key)
    }
    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.modify).not.toHaveBeenCalled()
  })

  it('strips _method only at the HTTP body top level', async () => {
    const topLevelRes = createResponse()
    await updateConfigModule({
      params: { module: 'app' },
      body: {
        _method: 'PUT',
        removeCache: false
      }
    } as any, topLevelRes as any)

    expect(topLevelRes.statusCode).toBe(200)
    expect(state.modifyPro).toHaveBeenCalledWith('app', { removeCache: false })

    vi.clearAllMocks()
    state.modifyPro.mockResolvedValue(true)
    const nestedRes = createResponse()
    await updateConfigModule({
      params: { module: 'app' },
      body: {
        summaryParse: {
          _method: 'PUT'
        }
      }
    } as any, nestedRes as any)

    expect(nestedRes.statusCode).toBe(400)
    expect(nestedRes.payload?.message).toContain('非法配置项')
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it('rejects bulk updates atomically when any module contains invalid keys', async () => {
    const res = createResponse()

    await updateAllConfig({
      body: {
        summaryParse: {
          'llm.timeoutMs': 52000
        },
        weibo: {
          'renderCard.unknown': true
        }
      }
    } as any, res as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(400)
    expect(res.payload?.message).toContain('weibo')
    expect(res.payload?.message).toContain('renderCard.unknown')
  })

  it('accepts guestCookie nested updates derived from default config shape', async () => {
    const res = createResponse()

    await updateConfigModule({
      params: { module: 'guestCookie' },
      body: {
        'logging.retentionDays': 14,
        'douyin.requiredCookies': ['ttwid']
      }
    } as any, res as any)

    expect(state.modifyPro).toHaveBeenCalledWith('guestCookie', {
      logging: {
        retentionDays: 14
      },
      douyin: {
        requiredCookies: ['ttwid']
      }
    })
    expect(res.statusCode).toBe(200)
  })

  it('accepts pushlist whole-array updates and rejects unknown item keys', async () => {
    const successRes = createResponse()

    await updateConfigModule({
      params: { module: 'pushlist' },
      body: {
        douyin: [{
          switch: true,
          sec_uid: 'sec-1',
          short_id: '',
          group_id: ['123:456'],
          remark: '作者',
          pushTypes: ['post'],
          filterMode: 'blacklist',
          Keywords: ['关键词'],
          Tags: ['标签']
        }],
        bilibili: []
      }
    } as any, successRes as any)

    expect(state.modifyPro).toHaveBeenCalledWith('pushlist', {
      douyin: [{
        switch: true,
        sec_uid: 'sec-1',
        short_id: '',
        group_id: ['123:456'],
        remark: '作者',
        pushTypes: ['post'],
        filterMode: 'blacklist',
        Keywords: ['关键词'],
        Tags: ['标签']
      }],
      bilibili: []
    })
    expect(successRes.statusCode).toBe(200)

    vi.clearAllMocks()
    state.modifyPro.mockResolvedValue(true)
    state.syncConfigToDatabase.mockResolvedValue(undefined)

    const failRes = createResponse()
    await updateConfigModule({
      params: { module: 'pushlist' },
      body: {
        douyin: [{
          switch: true,
          sec_uid: 'sec-1',
          short_id: '',
          group_id: ['123:456'],
          remark: '作者',
          extra: 'bad'
        }]
      }
    } as any, failRes as any)

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(failRes.statusCode).toBe(400)
    expect(failRes.payload?.message).toContain('非法配置项')
  })
})
