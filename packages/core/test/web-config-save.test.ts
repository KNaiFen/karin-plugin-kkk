import fs from 'node:fs'

import YAML from 'node-karin/yaml'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getConfigSchema } from '../src/module/config'
import type { ConfigType } from '../src/types'

const state = vi.hoisted(() => ({
  allConfig: {
    app: {
      autoRestartOnInstalledUpdate: false,
      longTaskCompletionNotify: true,
      longTaskCompletionNotifyThresholdMs: 300000,
      multiPageRender: true,
      multiPageTriggerAspectRatio: 3,
      multiPageMaxAspectRatio: 2.2,
      renderImageFormat: 'auto',
      renderImageQuality: 95,
      summaryParse: {
        switch: false,
        keywords: ['总结', '解析总结'],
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
            timeoutMs: 45000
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
    request: {
      timeout: 30000,
      'User-Agent': 'UnitTest UA',
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7890,
        protocol: 'http',
        auth: {
          username: 'old-user',
          password: 'old-pass'
        }
      }
    },
    tiktok: {
      switch: true,
      videoTool: true,
      priority: 800,
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7890,
        protocol: 'http',
        auth: {
          username: 'old-user',
          password: 'old-pass'
        }
      }
    },
    x: {
      switch: true,
      sendContent: ['info', 'image', 'video'],
      renderCard: {
        enable: true,
        includeImages: false
      },
      plainTitleReply: {
        switch: true,
        types: ['video', 'image', 'text']
      },
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7890,
        protocol: 'http',
        auth: {
          username: 'old-user',
          password: 'old-pass'
        }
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
    },
    pushlist: {
      douyin: [],
      bilibili: []
    }
  },
  renderedConfig: undefined as ConfigType | undefined,
  modifyPro: vi.fn(),
  reloadAmagiConfig: vi.fn(),
  syncConfigToDatabase: vi.fn()
}))

const component = (kind: string) => (key: string, props: Record<string, any> = {}) => ({
  kind,
  key,
  ...props
})

vi.mock('node-karin', () => ({
  components: {
    accordion: {
      create: component('accordion'),
      createItem: component('accordionItem')
    },
    accordionPro: {
      create: (key: string, data: unknown[], props: Record<string, unknown>) => ({ kind: 'accordionPro', key, data, ...props })
    },
    checkbox: {
      create: component('checkbox'),
      group: component('checkboxGroup')
    },
    button: {
      create: component('button')
    },
    card: {
      create: component('card')
    },
    divider: {
      create: component('divider')
    },
    input: {
      group: component('inputGroup'),
      number: component('numberInput'),
      string: component('stringInput')
    },
    radio: {
      create: component('radio'),
      group: component('radioGroup')
    },
    select: {
      create: component('select')
    },
    switch: {
      create: component('switch')
    }
  },
  defineConfig: (config: any) => config
}))

vi.mock('@/module', () => ({
  Root: {
    pluginVersion: '0.0.0-test'
  }
}))

vi.mock('@/module/utils/amagiClient', () => ({
  reloadAmagiConfig: () => state.reloadAmagiConfig()
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    All: () => state.renderedConfig ?? state.allConfig,
    ModifyPro: (module: string, changes: unknown) =>
      state.modifyPro(module, typeof changes === 'function' ? changes(state.renderedConfig?.cookies) : changes),
    syncConfigToDatabase: () => state.syncConfigToDatabase()
  }
}))

const { webConfig } = await import('../src/web.config')

const guestCookiePlatforms = ['douyin', 'xiaohongshu', 'tiktok', 'weibo', 'zhihu', 'heybox'] as const

interface SettingsComponent {
  kind: string
  key: string
  children?: SettingsComponent | SettingsComponent[]
  template?: { key: string }
  radio?: Array<{ key: string; value: string }>
  defaultValue?: unknown
  defaultSelected?: boolean
  rules?: Array<{ min?: number; max?: number; error?: string }>
  data?: unknown
  isDisabled?: boolean
}

const loadDefaults = () => {
  const directory = new URL('../config/default_config/', import.meta.url)
  return Object.fromEntries(fs.readdirSync(directory)
    .filter(file => file.endsWith('.yaml'))
    .map(file => [file.slice(0, -5), YAML.parse(fs.readFileSync(new URL(file, directory), 'utf8'))])) as ConfigType
}

const getSettingsComponents = async () => await webConfig.components() as unknown as SettingsComponent[]

const panelControls = (panel: SettingsComponent) => Array.isArray(panel.children) ? panel.children : []

// Karin 在初始化时按面板保留字段值，保存时仅去掉每个值的类型包装。
const getComponentValue = (sections: SettingsComponent[]) => Object.fromEntries(sections
  .filter(section => section.kind !== 'divider')
  .map(section => {
    const initValue = (control: SettingsComponent, stored?: unknown) => ({
      key: control.kind,
      value: stored ?? (control.kind === 'switch'
        ? control.defaultSelected ?? false
        : control.kind === 'inputGroup'
          ? control.data ?? []
          : control.defaultValue ?? '')
    })
    if (Array.isArray(section.children)) {
      return [section.key, section.children.map(panel => Object.fromEntries(panelControls(panel)
        .filter(control => control.kind !== 'divider')
        .map(control => [control.key, initValue(control)])))]
    }
    const controls = panelControls(section.children!)
    const rows = section.data as Record<string, unknown>[]
    return [section.key, rows.map(row => Object.fromEntries(Object.entries(row)
      .filter(([key]) => key !== 'title' && key !== 'subtitle')
      .map(([key, value]) => [key, initValue(controls.find(control => control.key === key)!, value)])))]
  }))

const getComponentResult = (values: ReturnType<typeof getComponentValue>) => Object.fromEntries(Object.entries(values)
  .map(([key, panels]) => [key, panels.map(panel => Object.fromEntries(Object.entries(panel)
    .map(([field, entry]) => [field, entry.value])))]))

const configLeafPaths = (value: unknown, prefix = ''): string[] =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).flatMap(([key, entry]) => configLeafPaths(entry, prefix ? prefix + '.' + key : key))
    : [prefix]

describe('web config save normalization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.renderedConfig = undefined
    state.allConfig.pushlist = {
      douyin: [],
      bilibili: []
    }
    state.modifyPro.mockResolvedValue(true)
    state.syncConfigToDatabase.mockResolvedValue(undefined)
  })

  it('keeps numeric proxy credentials as strings while preserving numeric ports', async () => {
    const result = await webConfig.save({
      request: [{
        timeout: '30000',
        'User-Agent': 'UnitTest UA',
        'proxy:switch': true,
        'proxy:host': '127.0.0.1',
        'proxy:port': '7891',
        'proxy:protocol': 'http',
        'proxy:auth:username': '123456',
        'proxy:auth:password': '654321'
      }],
      tiktok: [{
        switch: true,
        videoTool: true,
        priority: '800',
        'proxy:switch': true,
        'proxy:host': '127.0.0.1',
        'proxy:port': '7892',
        'proxy:protocol': 'http',
        'proxy:auth:username': '234567',
        'proxy:auth:password': '765432'
      }],
      x: [{
        switch: true,
        sendContent: ['info', 'image', 'video'],
        'renderCard:enable': true,
        'renderCard:includeImages': false,
        'plainTitleReply:switch': true,
        'plainTitleReply:types': ['video', 'image', 'text'],
        'proxy:switch': true,
        'proxy:host': '127.0.0.1',
        'proxy:port': '7893',
        'proxy:protocol': 'http',
        'proxy:auth:username': '345678',
        'proxy:auth:password': '876543'
      }]
    } as any)

    expect(result.formatCfg.request.proxy.auth).toEqual({
      username: '123456',
      password: '654321'
    })
    expect(result.formatCfg.request.proxy.port).toBe(7891)
    expect(result.formatCfg.tiktok.proxy.auth).toEqual({
      username: '234567',
      password: '765432'
    })
    expect(result.formatCfg.tiktok.proxy.port).toBe(7892)
    expect(result.formatCfg.x.proxy.auth).toEqual({
      username: '345678',
      password: '876543'
    })
    expect(result.formatCfg.x.proxy.port).toBe(7893)
  })

  it('preserves github token and nested github switches when saving from web config', async () => {
    const result = await webConfig.save({
      github: [{
        switch: true,
        sendContent: ['info', 'image'],
        'renderCard:enable': true,
        'renderCard:includeImages': false,
        'plainTitleReply:switch': true,
        'plainTitleReply:types': ['text', 'image'],
        token: 'ghp_test_token',
        'proxy:switch': true,
        'proxy:host': '127.0.0.1',
        'proxy:port': '7894',
        'proxy:protocol': 'https',
        'proxy:auth:username': '456789',
        'proxy:auth:password': '987654'
      }]
    } as any)

    expect(result.formatCfg.github).toEqual({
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
      token: 'ghp_test_token',
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7894,
        protocol: 'https',
        auth: {
          username: '456789',
          password: '987654'
        }
      }
    })
  })

  it('converts push jitter seconds to numbers while keeping cron expressions as strings', async () => {
    const result = await webConfig.save({
      bilibili: [{
        'push:switch': true,
        'push:permission': 'master',
        'push:cron': '*/10 * * * *',
        'push:jitterSeconds': '120',
        'push:riskCooldownEnabled': false,
        'push:riskCooldownMs': '1800000'
      }],
      douyin: [{
        'push:switch': true,
        'push:permission': 'master',
        'push:cron': '*/10 * * * *',
        'push:jitterSeconds': '90'
      }]
    } as any)

    expect(result.formatCfg.bilibili.push.cron).toBe('*/10 * * * *')
    expect(result.formatCfg.bilibili.push.jitterSeconds).toBe(120)
    expect(result.formatCfg.bilibili.push.riskCooldownEnabled).toBe(false)
    expect(result.formatCfg.bilibili.push.riskCooldownMs).toBe(1800000)
    expect(result.formatCfg.douyin.push.cron).toBe('*/10 * * * *')
    expect(result.formatCfg.douyin.push.jitterSeconds).toBe(90)
  })

  it('does not generate or persist an empty pushlist when saving another module', async () => {
    state.allConfig.pushlist = {
      douyin: [{
        switch: true,
        sec_uid: 'sec-1',
        short_id: 'author-1',
        group_id: ['100:200'],
        remark: '作者'
      }],
      bilibili: []
    } as any

    const result = await webConfig.save({
      app: [{
        longTaskCompletionNotify: false
      }]
    } as any)

    expect(result.formatCfg).not.toHaveProperty('pushlist')
    expect(state.modifyPro).not.toHaveBeenCalledWith('pushlist', expect.anything())
    expect(state.syncConfigToDatabase).not.toHaveBeenCalled()
  })

  it('reports a failed save when changed subscriptions cannot be synchronized', async () => {
    state.allConfig.pushlist = {
      douyin: [{
        switch: true,
        sec_uid: 'sec-1',
        short_id: 'author-1',
        group_id: ['100:200'],
        remark: '作者'
      }],
      bilibili: []
    } as any
    state.syncConfigToDatabase.mockRejectedValue(new Error('database unavailable'))

    const result = await webConfig.save({
      'pushlist:douyin': []
    } as any)

    expect(state.modifyPro).toHaveBeenCalledWith('pushlist', expect.objectContaining({
      douyin: []
    }))
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(1)
    expect(result.success).toBe(false)
    expect(result.message).toBe('配置已保存，但订阅数据库同步失败')
  })

  it('retries subscription sync when the submitted pushlist is unchanged after a failure', async () => {
    state.allConfig.pushlist = {
      douyin: [{
        switch: true,
        sec_uid: 'sec-1',
        short_id: 'author-1',
        group_id: ['100:200'],
        remark: '作者'
      }],
      bilibili: []
    } as any
    state.modifyPro.mockImplementation(async (module: string, value: any) => {
      if (module === 'pushlist') state.allConfig.pushlist = value
      return true
    })
    state.syncConfigToDatabase
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce(undefined)

    const firstResult = await webConfig.save({
      'pushlist:douyin': []
    } as any)
    const retryResult = await webConfig.save({
      'pushlist:douyin': []
    } as any)

    expect(state.modifyPro).toHaveBeenCalledTimes(1)
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(2)
    expect(firstResult.success).toBe(false)
    expect(firstResult.message).toBe('配置已保存，但订阅数据库同步失败')
    expect(retryResult.success).toBe(true)
    expect(retryResult.message).toBe('保存成功 Ciallo～(∠・ω< )⌒☆')
  })

  it('does not synchronize subscriptions when pushlist persistence fails', async () => {
    state.allConfig.pushlist = {
      douyin: [{
        switch: true,
        sec_uid: 'sec-1',
        short_id: 'author-1',
        group_id: ['100:200'],
        remark: '作者'
      }],
      bilibili: []
    } as any
    state.modifyPro.mockResolvedValue(false)

    const result = await webConfig.save({
      'pushlist:douyin': []
    } as any)

    expect(state.modifyPro).toHaveBeenCalledTimes(1)
    expect(state.syncConfigToDatabase).not.toHaveBeenCalled()
    expect(result.success).toBe(false)
    expect(result.message).toBe('配置保存失败')
  })

  it('reports a partial failure when another module saves before pushlist persistence fails', async () => {
    state.allConfig.pushlist = {
      douyin: [{
        switch: true,
        sec_uid: 'sec-1',
        short_id: 'author-1',
        group_id: ['100:200'],
        remark: '作者'
      }],
      bilibili: []
    } as any
    state.modifyPro.mockImplementation(async (module: string) => module !== 'pushlist')

    const result = await webConfig.save({
      app: [{
        longTaskCompletionNotify: false
      }],
      'pushlist:douyin': []
    } as any)

    expect(state.modifyPro).toHaveBeenCalledWith('app', expect.objectContaining({
      longTaskCompletionNotify: false
    }))
    expect(state.modifyPro).toHaveBeenCalledWith('pushlist', expect.objectContaining({
      douyin: []
    }))
    expect(state.syncConfigToDatabase).not.toHaveBeenCalled()
    expect(result.success).toBe(false)
    expect(result.message).toBe('部分配置保存失败')
  })

  it('keeps partial pushlist submissions scoped to the submitted platform', async () => {
    const result = await webConfig.save({
      'pushlist:douyin': []
    } as any)

    expect(result.formatCfg.pushlist).toEqual({ douyin: [] })
    expect(result.formatCfg.pushlist).not.toHaveProperty('bilibili')
  })

  it('converts smart render ratio settings to numbers while preserving image format as a string', async () => {
    const result = await webConfig.save({
      app: [{
        autoUpdate: true,
        autoRestartOnInstalledUpdate: true,
        multiPageRender: true,
        multiPageTriggerAspectRatio: '3.4',
        multiPageMaxAspectRatio: '2.15',
        renderImageFormat: 'jpeg',
        renderImageQuality: '87'
      }]
    } as any)

    expect(result.formatCfg.app.autoUpdate).toBe(true)
    expect(result.formatCfg.app.autoRestartOnInstalledUpdate).toBe(true)
    expect(result.formatCfg.app.multiPageRender).toBe(true)
    expect(result.formatCfg.app.multiPageTriggerAspectRatio).toBe(3.4)
    expect(result.formatCfg.app.multiPageMaxAspectRatio).toBe(2.15)
    expect(result.formatCfg.app.renderImageFormat).toBe('jpeg')
    expect(result.formatCfg.app.renderImageQuality).toBe(87)
  })

  it('converts long task completion notify settings while preserving booleans and numeric threshold', async () => {
    const result = await webConfig.save({
      app: [{
        longTaskCompletionNotify: false,
        longTaskCompletionNotifyThresholdMs: '420000'
      }]
    } as any)

    expect(result.formatCfg.app.longTaskCompletionNotify).toBe(false)
    expect(result.formatCfg.app.longTaskCompletionNotifyThresholdMs).toBe(420000)
  })

  it('orders the seven sections and gives every ordinary switch and stored field a unique key', async () => {
    state.renderedConfig = loadDefaults()
    const sections = await getSettingsComponents()
    expect(sections.map(section => section.key)).toEqual([
      'divider-section-core', 'app',
      'divider-section-auth', 'cookies', 'guestCookie',
      'divider-section-core-platforms', 'douyin', 'bilibili', 'xiaohongshu', 'kuaishou', 'tiktok',
      'divider-section-external-platforms', 'weibo', 'wechat', 'zhihu', 'tieba', 'heybox', 'x', 'github',
      'divider-section-ai', 'summaryParse', 'detailedSummaryParse', 'transcriptOriginal',
      'divider-section-network', 'upload', 'request',
      'divider-section-pushlist', 'pushlist:douyin', 'pushlist:bilibili'
    ])
    expect(getConfigSchema().modules.map(module => module.key)).toEqual(sections
      .filter(section => section.kind === 'accordion' && section.key !== 'guestCookie')
      .map(section => section.key))
    expect(sections.filter(section => section.kind === 'divider')).toEqual([
      '一、全局基础设置',
      '二、账号与 Cookie 凭证',
      '三、核心视频与图文平台',
      '四、社区资讯与外链平台',
      '五、AI 总结与转写工作流',
      '六、媒体传输与网络代理',
      '七、定时订阅推送列表'
    ].map(description => expect.objectContaining({ description, descPosition: 50 })))
    const switches: string[] = []
    for (const section of sections) {
      if (!Array.isArray(section.children)) continue
      if (section.children.length > 1) {
        expect(section).toMatchObject({ selectionMode: 'multiple', showDivider: true })
        expect(section).not.toHaveProperty('defaultSelectedKeys')
      }
      const controls = section.children.flatMap(panelControls)
      const paths = controls.filter(control => control.kind !== 'divider').map(control =>
        control.key.replace(new RegExp('^' + section.key + ':'), '').replaceAll(':', '.'))
      expect(new Set(paths).size, section.key).toBe(paths.length)
      for (const c of controls) {
        if (c.kind === 'switch') switches.push(c.key)
        if (c.kind === 'divider') expect(c).toMatchObject({ descPosition: 20 })
      }
    }
    expect(new Set(switches).size).toBe(switches.length)

    for (const platform of ['douyin', 'bilibili']) {
      const editor = sections.find(section => section.key === 'pushlist:' + platform)!.children as SettingsComponent
      const controls = panelControls(editor)
      const prefix = 'push:' + platform + ':'
      expect(controls.find(control => control.key === 'filterMode')?.radio?.map(option => option.key))
        .toEqual([prefix + 'filterMode.radio-1', prefix + 'filterMode.radio-2'])
      expect(controls.find(control => control.key === 'Keywords')?.template?.key).toBe(prefix + 'filterKeywords')
      expect(controls.find(control => control.key === 'Tags')?.template?.key).toBe(prefix + 'filterTags')
    }
  })

  it('round-trips every editable default field and saves changes across panels without losing existing values', async () => {
    const defaults = loadDefaults()
    defaults.app.multiPageRender = false
    defaults.app.multiPageTriggerAspectRatio = 4.2
    defaults.pushlist.douyin.push({
      switch: false,
      short_id: '123',
      sec_uid: 'abc',
      group_id: ['100:200'],
      remark: '抖音订阅',
      pushTypes: ['post'],
      filterMode: 'blacklist',
      Keywords: ['广告'],
      Tags: ['日常']
    })
    defaults.pushlist.bilibili.push({
      switch: true,
      host_mid: 12345,
      group_id: ['100:200'],
      remark: 'B站订阅',
      pushTypes: ['video'],
      filterMode: 'whitelist',
      Keywords: [],
      Tags: ['技术']
    })
    state.renderedConfig = defaults
    const sections = await getSettingsComponents()
    const values = getComponentValue(sections)
    expect(panelControls((sections.find(section => section.key === 'app')!.children as SettingsComponent[])[1])
      .find(control => control.key === 'multiPageTriggerAspectRatio')?.isDisabled).toBe(true)
    values.app[0].EmojiReply.value = false
    const livePhotoPanel = values.app.find(panel => 'livePhotoTip' in panel)!
    expect(livePhotoPanel.livePhotoTip.value).toBe(true)
    livePhotoPanel.livePhotoTip.value = false
    values.app[3].sharedCacheTtlHours.value = '36'
    const setDouyinValue = (key: string, value: string | boolean | string[]) => {
      values.douyin.find(panel => key in panel)![key].value = value
    }
    setDouyinValue('douyin:video:danmaku:burn', true)
    setDouyinValue('video:sendContent', [])
    setDouyinValue('gallery:sendContent', ['images'])
    setDouyinValue('gallery:infoMode', 'text')
    setDouyinValue('gallery:textFields', [])
    setDouyinValue('douyin:gallery:longTitleFullText', true)
    setDouyinValue('gallery:longTitleThreshold', '17')
    setDouyinValue('article:sendContent', ['content'])
    setDouyinValue('article:infoMode', 'text')
    setDouyinValue('article:textFields', ['title'])
    setDouyinValue('live:sendContent', ['info', 'record'])
    setDouyinValue('mix:mode', 'poster')
    setDouyinValue('music:sendContent', ['info'])
    setDouyinValue('douyin:user:enable', false)
    setDouyinValue('textForward:maxImages', '5')
    setDouyinValue('textForward:maxChars', '420')
    setDouyinValue('comment:limit', '8')
    setDouyinValue('push:jitterSeconds', '90')
    values.bilibili[0]['bilibili:sendDynamicInfoCard'].value = false
    values.guestCookie[1]['guestCookie:douyin:switch'].value = false
    values.summaryParse[0]['summaryParse:keywords'].value = []
    values.summaryParse[1]['summaryParse:llm:reasoningEnabled'].value = false
    values.summaryParse[2]['summaryParse:asr:cloud:timeoutMs'].value = '56000'
    values.summaryParse[3]['summaryParse:asr:videoFrames:maxImages'].value = '9'
    values['pushlist:bilibili'][0].host_mid.value = '12345'
    const result = await webConfig.save(getComponentResult(values))

    const expected = structuredClone(defaults)
    // Karin 把未填写的字段初始化为空字符串；托管平台和原样提交的 B 站凭证保留保存时的值。
    const { bilibiliRefreshToken: _token, ...publicCookies } = defaults.cookies
    const expectedCookieForm = { kuaishou: '', tieba: '' }
    const expectedMergedCookies = { ...publicCookies, ...expectedCookieForm }
    expected.app.EmojiReply = false
    expected.app.livePhotoTip = false
    expected.app.sharedCacheTtlHours = 36
    expected.douyin.video.danmaku.burn = true
    expected.douyin.video.sendContent = []
    expected.douyin.gallery = {
      ...expected.douyin.gallery,
      sendContent: ['images'],
      infoMode: 'text',
      textFields: [],
      longTitleFullText: true,
      longTitleThreshold: 17
    }
    expected.douyin.article = {
      sendContent: ['content'],
      infoMode: 'text',
      textFields: ['title']
    }
    expected.douyin.live.sendContent = ['info', 'record']
    expected.douyin.mix.mode = 'poster'
    expected.douyin.music.sendContent = ['info']
    expected.douyin.user.enable = false
    expected.douyin.textForward = { maxImages: 5, maxChars: 420 }
    expected.douyin.comment.limit = 8
    expected.douyin.push.jitterSeconds = 90
    expected.bilibili.sendDynamicInfoCard = false
    expected.guestCookie.douyin.switch = false
    expected.app.summaryParse.keywords = []
    expected.app.summaryParse.llm.reasoningEnabled = false
    expected.app.summaryParse.asr.cloud.timeoutMs = 56000
    expected.app.summaryParse.asr.videoFrames.maxImages = 9

    const editablePaths = configLeafPaths({ ...expected, cookies: expectedCookieForm }).filter(path => !/^guestCookie\.[^.]+\.requiredCookies$/.test(path))
    expect(configLeafPaths(result.formatCfg).sort()).toEqual(editablePaths.sort())
    expect(result.formatCfg.app).toEqual(expected.app)
    expect(result.formatCfg.douyin).toEqual(expected.douyin)
    expect(result.formatCfg.bilibili).toEqual(expected.bilibili)
    expect(result.formatCfg.pushlist).toEqual(expected.pushlist)
    expect(result.mergeCfg).toEqual({ ...expected, cookies: expectedMergedCookies })
    expect(result.success).toBe(true)
    expect(state.modifyPro.mock.calls).toEqual([
      ['app', expected.app],
      ['bilibili', expected.bilibili],
      ['douyin', expected.douyin],
      ['guestCookie', expected.guestCookie]
    ])
    expect(state.syncConfigToDatabase).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      video: ['video'],
      gallery: ['info'],
      article: ['content'],
      live: ['info'],
      galleryMode: 'image',
      articleMode: 'image',
      videoDisabled: false,
      galleryLiveBgmDisabled: true,
      liveDisabled: true,
      commentsDisabled: true,
      textForwardDisabled: true
    },
    {
      video: [],
      gallery: ['images', 'comment'],
      article: ['content'],
      live: ['info', 'record'],
      galleryMode: 'text',
      articleMode: 'image',
      videoDisabled: true,
      galleryLiveBgmDisabled: false,
      liveDisabled: false,
      commentsDisabled: false,
      textForwardDisabled: false
    },
    {
      video: [],
      gallery: [],
      article: ['content', 'comment'],
      live: [],
      galleryMode: 'image',
      articleMode: 'text',
      videoDisabled: true,
      galleryLiveBgmDisabled: true,
      liveDisabled: true,
      commentsDisabled: false,
      textForwardDisabled: false
    }
  ] as const)('uses independent video, gallery, live, textForward and comment control states', async ({
    video, gallery, article, live, galleryMode, articleMode,
    videoDisabled, galleryLiveBgmDisabled, liveDisabled, commentsDisabled, textForwardDisabled
  }) => {
    const defaults = loadDefaults()
    defaults.douyin.video.sendContent = [...video]
    defaults.douyin.gallery.sendContent = [...gallery]
    defaults.douyin.gallery.infoMode = galleryMode
    defaults.douyin.article.sendContent = [...article]
    defaults.douyin.article.infoMode = articleMode
    defaults.douyin.live.sendContent = [...live]
    state.renderedConfig = defaults
    const section = (await getSettingsComponents()).find(item => item.key === 'douyin')!
    const controls = panelControls(section).flatMap(panelControls)
    const disabled = (key: string) => controls.find(control => control.key === key)!.isDisabled
    expect(disabled('video:quality')).toBe(videoDisabled)
    expect(disabled('douyin:video:danmaku:burn')).toBe(videoDisabled)
    expect(disabled('gallery:liveImageMergeMode')).toBe(galleryLiveBgmDisabled)
    expect(disabled('live:quality')).toBe(liveDisabled)
    expect(disabled('live:recordSeconds')).toBe(liveDisabled)
    expect(disabled('textForward:maxImages')).toBe(textForwardDisabled)
    expect(disabled('textForward:maxChars')).toBe(textForwardDisabled)
    for (const key of ['comment:limit', 'comment:subLimit', 'douyin:comment:collectImages']) {
      expect(disabled(key)).toBe(commentsDisabled)
    }
  })

  it('does not return or accept the internal token and only saves changed public Cookie fields', async () => {
    const defaults = loadDefaults()
    defaults.guestCookie.douyin.switch = false
    Object.assign(defaults.cookies, { bilibili: 'bili-current', bilibiliRefreshToken: 'private-token', douyin: 'douyin-current' })
    state.renderedConfig = defaults
    const result = await webConfig.save({ cookies: [{ bilibili: 'bili-current', douyin: 'douyin-next', bilibiliRefreshToken: 'injected' }] })

    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('cookies', { douyin: 'douyin-next' })
    expect(result.formatCfg.cookies).toEqual({ bilibili: 'bili-current', douyin: 'douyin-next' })
    expect(result.mergeCfg.cookies).toMatchObject({ bilibili: 'bili-current', douyin: 'douyin-next' })
    expect(JSON.stringify(result)).not.toMatch(/bilibiliRefreshToken|private-token|injected/)
  })

  it('preserves freshly renewed credentials when a previously opened Karin form is saved unchanged', async () => {
    const defaults = loadDefaults()
    defaults.guestCookie.douyin.switch = false
    Object.assign(defaults.cookies, { bilibili: 'bili-before', bilibiliRefreshToken: 'token-before', douyin: 'douyin-before' })
    state.renderedConfig = defaults
    const cookieSection = (await getSettingsComponents()).find(section => section.key === 'cookies')!
    const values = getComponentValue([cookieSection])
    const panel = values.cookies.find(item => 'douyin' in item)!
    panel.douyin.value = 'douyin-next'
    Object.assign(defaults.cookies, { bilibili: 'bili-renewed', bilibiliRefreshToken: 'token-renewed' })

    const result = await webConfig.save(getComponentResult(values))
    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('cookies', { douyin: 'douyin-next' })
    expect(result.mergeCfg.cookies?.bilibili).toBe('bili-renewed')
    expect(JSON.stringify(result)).not.toMatch(/bilibiliRefreshToken|token-before|token-renewed/)
  })

  it.each(['none', 'global', 'xiaohongshu'] as const)('renders Cookie inputs with %s auto acquisition disabled', async disabled => {
    const defaults = loadDefaults()
    if (disabled === 'global') defaults.guestCookie.switch = false
    if (disabled === 'xiaohongshu') defaults.guestCookie.xiaohongshu.switch = false
    defaults.cookies.douyin = 'guest-cookie'
    state.renderedConfig = defaults

    const section = (await getSettingsComponents()).find(section => section.key === 'cookies')!
    const inputs = (section.children as SettingsComponent[]).flatMap(panelControls)
    for (const platform of guestCookiePlatforms) {
      const locked = disabled !== 'global' && disabled !== platform
      const input = inputs.find(input => input.key === platform)
      expect(input).toMatchObject({
        kind: 'stringInput',
        defaultValue: defaults.cookies[platform],
        isDisabled: locked,
        placeholder: locked ? '由系统自动获取并维护' : '',
        description: locked
          ? '已开启游客 Cookie 自动获取，当前由系统自动维护；如需手动填写，请先在下方关闭对应平台的自动获取开关并保存，重新打开设置后再填写'
          : expect.stringContaining(`如需自动获取游客 ${platform === 'heybox' ? 'Token' : 'Cookie'}，可在下方开启总开关和对应平台的开关`)
      })
    }
    for (const platform of ['bilibili', 'kuaishou', 'tieba']) {
      const input = inputs.find(input => input.key.split(':')[0] === platform)
      expect(input).toMatchObject({ kind: 'stringInput' })
      expect(input).not.toHaveProperty('isDisabled')
    }
  })

  it('preserves refreshed guest Cookies when a cached form saves unrelated settings', async () => {
    const defaults = loadDefaults()
    defaults.cookies.douyin = 'guest-before'
    state.renderedConfig = defaults
    const sections = (await getSettingsComponents()).filter(section => ['cookies', 'app'].includes(section.key))
    const values = getComponentValue(sections)
    values.app[0].EmojiReply.value = !defaults.app.EmojiReply
    defaults.cookies.douyin = 'guest-refreshed'
    defaults.cookies.weibo = 'weibo-refreshed'

    const result = await webConfig.save(getComponentResult(values))

    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('app', { ...defaults.app, EmojiReply: !defaults.app.EmojiReply })
    expect(result.success).toBe(true)
    expect(result.formatCfg.cookies).toEqual({ kuaishou: '', tieba: '' })
    expect(result.mergeCfg.cookies).toMatchObject({ douyin: 'guest-refreshed', weibo: 'weibo-refreshed' })
  })

  it('preserves the refreshed Cookie on the save that disables its automatic acquisition', async () => {
    const defaults = loadDefaults()
    state.renderedConfig = defaults
    const sections = (await getSettingsComponents()).filter(section => ['cookies', 'guestCookie'].includes(section.key))
    const values = getComponentValue(sections)
    values.guestCookie[1]['guestCookie:xiaohongshu:switch'].value = false
    defaults.cookies.xiaohongshu = 'guest-refreshed'

    const result = await webConfig.save(getComponentResult(values))

    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('guestCookie', {
      ...defaults.guestCookie,
      xiaohongshu: { ...defaults.guestCookie.xiaohongshu, switch: false }
    })
    expect(result.success).toBe(true)
    expect(result.formatCfg.cookies).not.toHaveProperty('xiaohongshu')
    expect(result.mergeCfg.cookies?.xiaohongshu).toBe('guest-refreshed')
  })

  it('ignores a manual Cookie submitted in the same save that enables automatic acquisition', async () => {
    const defaults = loadDefaults()
    defaults.guestCookie.xiaohongshu.switch = false
    defaults.cookies.xiaohongshu = 'previous-manual'
    state.renderedConfig = defaults

    const result = await webConfig.save({
      cookies: [{ xiaohongshu: 'new-manual' }],
      guestCookie: [{ 'guestCookie:xiaohongshu:switch': true }]
    })

    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('guestCookie', {
      ...defaults.guestCookie,
      xiaohongshu: { ...defaults.guestCookie.xiaohongshu, switch: true }
    })
    expect(result.success).toBe(true)
    expect(result.formatCfg.cookies).not.toHaveProperty('xiaohongshu')
    expect(result.mergeCfg.cookies?.xiaohongshu).toBe('previous-manual')
  })

  it('returns no changes when only a managed Cookie is manually submitted', async () => {
    const defaults = loadDefaults()
    defaults.cookies.douyin = 'current-guest'
    state.renderedConfig = defaults

    const result = await webConfig.save({ cookies: [{ douyin: 'manual' }] })

    expect(state.modifyPro).not.toHaveBeenCalled()
    expect(state.reloadAmagiConfig).not.toHaveBeenCalled()
    expect(result.success).toBe(false)
    expect(result.message).toContain('配置无变化')
    expect(result.formatCfg.cookies).not.toHaveProperty('douyin')
    expect(result.mergeCfg.cookies?.douyin).toBe('current-guest')
  })

  it.each(['manual-cookie', ''])('clears the token when a user edits the Bilibili Cookie to %j in the form', async newCookie => {
    const defaults = loadDefaults()
    Object.assign(defaults.cookies, { bilibili: 'bili-current', bilibiliRefreshToken: 'private-token' })
    state.renderedConfig = defaults
    const cookieSection = (await getSettingsComponents()).find(section => section.key === 'cookies')!
    const values = getComponentValue([cookieSection])
    const panel = values.cookies.find(item => 'douyin' in item)!
    const key = Object.keys(panel).find(key => key.startsWith('bilibili:'))!
    panel[key].value = newCookie

    const result = await webConfig.save(getComponentResult(values))
    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('cookies', { bilibili: newCookie, bilibiliRefreshToken: '' })
    expect(result.mergeCfg.cookies?.bilibili).toBe(newCookie)
    expect(JSON.stringify(result)).not.toMatch(/bilibiliRefreshToken|private-token/)
  })

  it.each([-1, 51, 0.5, '1.5', '', null])('rejects invalid Xiaohongshu sub-comment count %j in the form', async subCommentCount => {
    state.renderedConfig = loadDefaults()
    const result = await webConfig.save({ xiaohongshu: [{ subCommentCount }] })
    expect(result).toMatchObject({ success: false, message: '小红书子评论数量须为 0 到 50 的整数' })
    expect(state.modifyPro).not.toHaveBeenCalled()
  })

  it('exposes the Xiaohongshu field and accepts the integer endpoints from the form', async () => {
    state.renderedConfig = loadDefaults()
    const section = (await getSettingsComponents()).find(section => section.key === 'xiaohongshu')!
    const control = panelControls(section).flatMap(panelControls).find(control => control.key === 'subCommentCount')
    expect(control).toMatchObject({ defaultValue: '0', rules: [{ min: 0, max: 50 }] })
    for (const value of ['0', '50']) {
      const result = await webConfig.save({ xiaohongshu: [{ subCommentCount: value }] })
      expect(result.formatCfg.xiaohongshu.subCommentCount).toBe(Number(value))
    }
    expect(state.modifyPro).toHaveBeenCalledExactlyOnceWith('xiaohongshu', expect.objectContaining({ subCommentCount: 50 }))
  })

  it.each(['video_only', 'video_and_livephoto', 'livephoto_only'] as const)(
    'disables the Live Photo tip and system fields only without still images (%s)', async mode => {
      const defaults = loadDefaults()
      defaults.app.livePhotoMode = mode
      state.renderedConfig = defaults
      const app = (await getSettingsComponents()).find(section => section.key === 'app')!
      const fields = panelControls(app).flatMap(panelControls)
      for (const key of ['livePhotoTip', 'livePhotoSystem']) {
        expect(fields.find(field => field.key === key)?.isDisabled).toBe(mode === 'video_only')
      }
    }
  )

  it('accepts legacy module objects and multiple panels with prefixed fields and later values', async () => {
    const result = await webConfig.save({
      douyin: [
        { 'douyin:switch': true, 'douyin:sendGraphicBgm': true },
        null,
        { numcomment: '10' },
        ['ignored'],
        { 'douyin:burnDanmaku': true, 'douyin:sendGraphicBgm': false },
        {},
        { 'douyin:push:switch': false }
      ],
      x: [{ switch: true }, { 'x:proxy:switch': true, 'x:proxy:auth:password': '12345' }]
    })
    expect(result.formatCfg).toEqual({
      douyin: { switch: true, sendGraphicBgm: false, numcomment: 10, burnDanmaku: true, push: { switch: false } },
      x: { switch: true, proxy: { switch: true, auth: { password: '12345' } } }
    })
    const legacy = { switch: true, sendGraphicBgm: false }
    expect((await webConfig.save({ douyin: legacy })).formatCfg.douyin).toEqual(legacy)
    expect((await webConfig.save({ douyin: [legacy] })).formatCfg.douyin).toEqual(legacy)
  })

  it.each([true, false])('renders and saves the opt-in Douyin command switch as %s', async value => {
    const defaults = loadDefaults()
    expect(defaults.douyin.shareCommandParse).toBe(false)
    defaults.douyin.shareCommandParse = !value
    state.renderedConfig = defaults
    const values = getComponentValue(await getSettingsComponents())
    const field = values.douyin[0]['douyin:shareCommandParse']
    expect(field.value).toBe(!value)
    field.value = value
    const result = await webConfig.save(getComponentResult(values))
    expect(result.success).toBe(true)
    expect(state.modifyPro).toHaveBeenCalledWith('douyin', expect.objectContaining({ shareCommandParse: value }))
  })

  it('preserves the complete key order, nested options and defaults of every AI accordion', async () => {
    const defaults = loadDefaults()
    state.renderedConfig = defaults
    let sections: SettingsComponent[]
    try {
      sections = await getSettingsComponents()
    } finally {
      state.renderedConfig = undefined
    }

    const specs = [
      ['summaryParse', 'summary-parse', '60000', 600],
      ['detailedSummaryParse', 'detailed-summary-parse', '90000', 600],
      ['transcriptOriginal', 'transcript-original', '90000', 3600]
    ] as const
    expect(sections.filter(section => specs.some(([module]) => section.key === module)).map(section => section.key))
      .toEqual(specs.map(([module]) => module))
    for (const [module, slug, timeout, skipMax] of specs) {
      const divider = `divider-${slug}`
      const fieldsByPanel = {
        basic: [
          'switch', 'keywords', 'keywords:item', 'sendParsedContent',
          ...(module === 'summaryParse' ? [] : [
            divider + '-markdown', 'markdownRender:enabled', 'markdownRender:sendTextVersion', 'markdownRender:fontSizePx',
            'markdownRender:multiPageEnabled', 'markdownRender:multiPageTriggerAspectRatio', 'markdownRender:multiPageMaxAspectRatio'
          ])
        ],
        llm: [
          'llm:baseUrl', 'llm:apiKey', 'llm:model', divider + '-llm-capabilities',
          ...(module === 'transcriptOriginal' ? [] : ['llm:webSearchEnabled']),
          'llm:reasoningEnabled', 'llm:reasoningEffort', 'llm:reasoningEffort-minimal',
          'llm:reasoningEffort-low', 'llm:reasoningEffort-medium', 'llm:reasoningEffort-high', 'llm:reasoningEffort-xhigh',
          divider + '-llm-retry', 'llm:timeoutMs', 'llm:retryCount', 'llm:retryDelayMs', divider + '-prompt-note'
        ],
        asr: [
          'asr:mode', 'asr:mode-cloud', 'asr:mode-local', 'asr:language', divider + '-asr-cloud',
          'asr:cloud:baseUrl', 'asr:cloud:apiKey', 'asr:cloud:model', 'asr:cloud:timeoutMs',
          'asr:cloud:retryCount', 'asr:cloud:retryDelayMs',
          divider + '-asr-local', 'asr:whisperCppPath', 'asr:modelPath', 'asr:threads',
          divider + '-asr-audio', 'asr:ffmpegPath', 'asr:audioBitrateKbps', 'asr:maxSegmentMinutes'
        ],
        videoFrames: [
          divider + '-video-frames', 'asr:videoFrames:enabled', 'asr:videoFrames:sourceMode',
          'asr:videoFrames:sourceMode-auto', 'asr:videoFrames:sourceMode-summary-optimized',
          'asr:videoFrames:sourceMode-parsed-content', 'asr:videoFrames:minIntervalSeconds',
          'asr:videoFrames:maxImages', 'asr:videoFrames:skipStartSeconds', 'asr:videoFrames:skipEndSeconds'
        ]
      }
      const section = sections.find(section => section.key === module)
      const panels = Array.isArray(section?.children) ? section.children : []
      expect(panels.map(item => item.key)).toEqual(Object.keys(fieldsByPanel).map(panel => 'cfg:' + module + ':' + panel))
      for (const [index, fieldKeys] of Object.values(fieldsByPanel).entries()) {
        expect(panelControls(panels[index]).flatMap(control => [
          control.key,
          ...(control.template ? [control.template.key] : []),
          ...(control.radio?.map(option => option.key) ?? [])
        ])).toEqual(fieldKeys.map(key => key.startsWith('divider-') ? key : module + ':' + key))
      }
      const controls = panels.flatMap(panelControls)
      const get = (field: string) => controls.find(control => control.key === `${module}:${field}`)
      for (const control of controls.filter(control => control.kind !== 'divider')) {
        const field = control.key.slice(module.length + 1)
        const value = field.split(':').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], defaults.app[module])
        if (control.kind === 'switch') expect(control.defaultSelected, field).toBe(value)
        else if (control.kind === 'inputGroup') expect(control.data, field).toEqual(value)
        else if (control.kind === 'numberInput') expect(control.defaultValue, field).toBe(String(value))
        else expect(control.defaultValue, field).toBe(value)
      }
      const numberRanges: Record<string, [number, number]> = {
        'llm:timeoutMs': [1000, 300000],
        'llm:retryCount': [0, 10],
        'llm:retryDelayMs': [0, 60000],
        'asr:cloud:timeoutMs': [1000, 300000],
        'asr:cloud:retryCount': [0, 10],
        'asr:cloud:retryDelayMs': [0, 60000],
        'asr:threads': [1, 128],
        'asr:audioBitrateKbps': [8, 320],
        'asr:maxSegmentMinutes': [1, 60],
        'asr:videoFrames:minIntervalSeconds': [1, 3600],
        'asr:videoFrames:maxImages': [1, 60],
        'asr:videoFrames:skipStartSeconds': [0, skipMax],
        'asr:videoFrames:skipEndSeconds': [0, skipMax]
      }
      if (module !== 'summaryParse') {
        numberRanges['markdownRender:fontSizePx'] = [12, 24]
        numberRanges['markdownRender:multiPageTriggerAspectRatio'] = [1.2, 10]
        numberRanges['markdownRender:multiPageMaxAspectRatio'] = [1.1, 10]
      }
      for (const [field, [min, max]] of Object.entries(numberRanges)) {
        expect(get(field)?.rules, field).toEqual([{ min, max, error: `请输入一个范围在 ${min} 到 ${max} 之间的数字` }])
      }
      expect(get('llm:timeoutMs')?.defaultValue).toBe(timeout)
      expect(get('llm:reasoningEffort')?.radio?.map(option => option.value)).toEqual(['minimal', 'low', 'medium', 'high', 'xhigh'])
      expect(get('asr:mode')?.radio?.map(option => option.value)).toEqual(['cloud', 'local'])
      expect(get('asr:videoFrames:sourceMode')?.radio?.map(option => option.value)).toEqual(['auto', 'summary_optimized', 'parsed_content'])
      expect(get('asr:videoFrames:skipStartSeconds')?.rules?.[0]?.max).toBe(skipMax)
      expect(get('asr:videoFrames:skipEndSeconds')?.rules?.[0]?.max).toBe(skipMax)
    }
  })

  it('normalizes summary parse settings with nested llm and asr fields', async () => {
    const result = await webConfig.save({
      summaryParse: [{
        'summaryParse:switch': true,
        'summaryParse:keywords': ['总结', '速览'],
        'summaryParse:sendParsedContent': true,
        'summaryParse:llm:baseUrl': 'https://example.com/v1',
        'summaryParse:llm:apiKey': 'secret',
        'summaryParse:llm:model': 'glm-4.5',
        'summaryParse:llm:timeoutMs': '45000',
        'summaryParse:llm:retryCount': '2',
        'summaryParse:llm:retryDelayMs': '2000',
        'summaryParse:llm:webSearchEnabled': true,
        'summaryParse:llm:reasoningEnabled': true,
        'summaryParse:llm:reasoningEffort': 'medium',
        'summaryParse:asr:mode': 'local',
        'summaryParse:asr:whisperCppPath': '/usr/local/bin/whisper-cli',
        'summaryParse:asr:modelPath': '/models/ggml-base.bin',
        'summaryParse:asr:language': 'zh',
        'summaryParse:asr:threads': '6',
        'summaryParse:asr:ffmpegPath': '/usr/local/bin/ffmpeg',
        'summaryParse:asr:audioBitrateKbps': '32',
        'summaryParse:asr:maxSegmentMinutes': '25',
        'summaryParse:asr:cloud:baseUrl': 'https://api.siliconflow.cn/v1',
        'summaryParse:asr:cloud:apiKey': 'asr-secret',
        'summaryParse:asr:cloud:model': 'TeleAI/TeleSpeechASR',
        'summaryParse:asr:cloud:timeoutMs': '55000',
        'summaryParse:asr:cloud:retryCount': '3',
        'summaryParse:asr:cloud:retryDelayMs': '2500'
      }]
    } as any)

    expect(result.formatCfg.app.summaryParse).toEqual({
      switch: true,
      keywords: ['总结', '速览'],
      sendParsedContent: true,
      llm: {
        baseUrl: 'https://example.com/v1',
        apiKey: 'secret',
        model: 'glm-4.5',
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
        modelPath: '/models/ggml-base.bin',
        language: 'zh',
        threads: 6,
        ffmpegPath: '/usr/local/bin/ffmpeg',
        audioBitrateKbps: 32,
        maxSegmentMinutes: 25,
        cloud: {
          baseUrl: 'https://api.siliconflow.cn/v1',
          apiKey: 'asr-secret',
          model: 'TeleAI/TeleSpeechASR',
          timeoutMs: 55000,
          retryCount: 3,
          retryDelayMs: 2500
        }
      }
    })
  })

  it('normalizes detailed summary parse settings with responses llm options', async () => {
    const result = await webConfig.save({
      detailedSummaryParse: [{
        'detailedSummaryParse:switch': true,
        'detailedSummaryParse:keywords': ['详细总结', '研报'],
        'detailedSummaryParse:sendParsedContent': true,
        'detailedSummaryParse:markdownRender:enabled': true,
        'detailedSummaryParse:markdownRender:sendTextVersion': true,
        'detailedSummaryParse:markdownRender:fontSizePx': '18',
        'detailedSummaryParse:markdownRender:multiPageEnabled': true,
        'detailedSummaryParse:markdownRender:multiPageTriggerAspectRatio': '3.5',
        'detailedSummaryParse:markdownRender:multiPageMaxAspectRatio': '2.05',
        'detailedSummaryParse:llm:baseUrl': 'https://api.openai.com/v1',
        'detailedSummaryParse:llm:apiKey': 'secret',
        'detailedSummaryParse:llm:model': 'gpt-5',
        'detailedSummaryParse:llm:timeoutMs': '90000',
        'detailedSummaryParse:llm:retryCount': '2',
        'detailedSummaryParse:llm:retryDelayMs': '2500',
        'detailedSummaryParse:llm:webSearchEnabled': true,
        'detailedSummaryParse:llm:reasoningEnabled': true,
        'detailedSummaryParse:llm:reasoningEffort': 'xhigh',
        'detailedSummaryParse:asr:mode': 'local',
        'detailedSummaryParse:asr:whisperCppPath': '/usr/local/bin/whisper-cli',
        'detailedSummaryParse:asr:modelPath': '/models/ggml-base.bin',
        'detailedSummaryParse:asr:language': 'zh',
        'detailedSummaryParse:asr:threads': '6',
        'detailedSummaryParse:asr:ffmpegPath': '/usr/local/bin/ffmpeg',
        'detailedSummaryParse:asr:audioBitrateKbps': '32',
        'detailedSummaryParse:asr:maxSegmentMinutes': '25',
        'detailedSummaryParse:asr:cloud:baseUrl': 'https://api.openai.com/v1',
        'detailedSummaryParse:asr:cloud:apiKey': 'asr-secret',
        'detailedSummaryParse:asr:cloud:model': 'gpt-4o-mini-transcribe',
        'detailedSummaryParse:asr:cloud:timeoutMs': '55000',
        'detailedSummaryParse:asr:cloud:retryCount': '3',
        'detailedSummaryParse:asr:cloud:retryDelayMs': '2500'
      }]
    } as any)

    expect(result.formatCfg.app.detailedSummaryParse).toEqual({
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
        apiKey: 'secret',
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
        modelPath: '/models/ggml-base.bin',
        language: 'zh',
        threads: 6,
        ffmpegPath: '/usr/local/bin/ffmpeg',
        audioBitrateKbps: 32,
        maxSegmentMinutes: 25,
        cloud: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'asr-secret',
          model: 'gpt-4o-mini-transcribe',
          timeoutMs: 55000,
          retryCount: 3,
          retryDelayMs: 2500
        }
      }
    })
  })

  it('normalizes transcript original settings with responses llm options', async () => {
    const result = await webConfig.save({
      transcriptOriginal: [{
        'transcriptOriginal:switch': true,
        'transcriptOriginal:keywords': ['转写原文', '原文'],
        'transcriptOriginal:sendParsedContent': true,
        'transcriptOriginal:markdownRender:enabled': true,
        'transcriptOriginal:markdownRender:sendTextVersion': true,
        'transcriptOriginal:markdownRender:fontSizePx': '18',
        'transcriptOriginal:markdownRender:multiPageEnabled': true,
        'transcriptOriginal:markdownRender:multiPageTriggerAspectRatio': '3.5',
        'transcriptOriginal:markdownRender:multiPageMaxAspectRatio': '2.05',
        'transcriptOriginal:llm:baseUrl': 'https://api.openai.com/v1',
        'transcriptOriginal:llm:apiKey': 'secret',
        'transcriptOriginal:llm:model': 'gpt-5',
        'transcriptOriginal:llm:timeoutMs': '90000',
        'transcriptOriginal:llm:retryCount': '2',
        'transcriptOriginal:llm:retryDelayMs': '2500',
        'transcriptOriginal:llm:reasoningEnabled': true,
        'transcriptOriginal:llm:reasoningEffort': 'xhigh',
        'transcriptOriginal:asr:mode': 'local',
        'transcriptOriginal:asr:whisperCppPath': '/usr/local/bin/whisper-cli',
        'transcriptOriginal:asr:modelPath': '/models/ggml-base.bin',
        'transcriptOriginal:asr:language': 'zh',
        'transcriptOriginal:asr:threads': '6',
        'transcriptOriginal:asr:ffmpegPath': '/usr/local/bin/ffmpeg',
        'transcriptOriginal:asr:audioBitrateKbps': '32',
        'transcriptOriginal:asr:maxSegmentMinutes': '25',
        'transcriptOriginal:asr:cloud:baseUrl': 'https://api.openai.com/v1',
        'transcriptOriginal:asr:cloud:apiKey': 'asr-secret',
        'transcriptOriginal:asr:cloud:model': 'gpt-4o-mini-transcribe',
        'transcriptOriginal:asr:cloud:timeoutMs': '55000',
        'transcriptOriginal:asr:cloud:retryCount': '3',
        'transcriptOriginal:asr:cloud:retryDelayMs': '2500'
      }]
    } as any)

    expect(result.formatCfg.app.transcriptOriginal).toEqual({
      switch: true,
      keywords: ['转写原文', '原文'],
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
        apiKey: 'secret',
        model: 'gpt-5',
        timeoutMs: 90000,
        retryCount: 2,
        retryDelayMs: 2500,
        reasoningEnabled: true,
        reasoningEffort: 'xhigh'
      },
      asr: {
        mode: 'local',
        whisperCppPath: '/usr/local/bin/whisper-cli',
        modelPath: '/models/ggml-base.bin',
        language: 'zh',
        threads: 6,
        ffmpegPath: '/usr/local/bin/ffmpeg',
        audioBitrateKbps: 32,
        maxSegmentMinutes: 25,
        cloud: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'asr-secret',
          model: 'gpt-4o-mini-transcribe',
          timeoutMs: 55000,
          retryCount: 3,
          retryDelayMs: 2500
        }
      }
    })
  })
})
