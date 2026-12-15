import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type CapturedTask = {
  name: string
  cron: string
  handler: () => Promise<unknown>
  options: Record<string, unknown>
}

type CapturedCommand = {
  pattern: RegExp
  handler: (event: { msg: string, reply?: (message: string) => unknown }) => Promise<unknown>
}

const state = vi.hoisted(() => ({
  tasks: [] as CapturedTask[],
  commands: [] as CapturedCommand[],
  douyinAction: vi.fn(),
  bilibiliAction: vi.fn(),
  setBilibili: vi.fn(),
  setDouyin: vi.fn(),
  fetchUserCard: vi.fn(),
  searchContent: vi.fn(),
  modifyConfig: vi.fn(),
  getBilibiliID: vi.fn(),
  fetchDynamicDetail: vi.fn(),
  addDynamicCache: vi.fn(),
  config: {
    douyin: {
      push: {
        switch: true,
        permission: 'master',
        cron: '*/10 * * * *',
        jitterSeconds: 120
      }
    },
    bilibili: {
      push: {
        switch: true,
        permission: 'master',
        cron: '*/10 * * * *',
        jitterSeconds: 90
      }
    },
    pushlist: {
      douyin: [],
      bilibili: [] as Array<{ host_mid: number, group_id: string[] }>
    },
    cookies: {
      bilibili: ''
    }
  }
}))

vi.mock('node-karin', () => ({
  default: {
    task: (name: string, cron: string, handler: () => Promise<unknown>, options: Record<string, unknown>) => {
      state.tasks.push({ name, cron, handler, options })
      return { name, cron, handler, options }
    },
    command: (pattern: RegExp, handler: CapturedCommand['handler']) => {
      state.commands.push({ pattern, handler })
      return { pattern, handler }
    }
  },
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    mark: vi.fn(),
    warn: vi.fn()
  }
}))

vi.mock('@/module', () => ({
  Common: {
    removeFile: vi.fn()
  },
  Networks: class {
    getData = vi.fn()
  },
  Render: vi.fn()
}))

vi.mock('@/module/db', () => ({
  bilibiliDB: {
    addDynamicCache: state.addDynamicCache
  },
  douyinDB: {
    updateGroupBotId: vi.fn()
  }
}))

vi.mock('@/module/utils/amagiClient', () => ({
  bilibiliFetcher: {
    fetchDynamicDetail: state.fetchDynamicDetail,
    fetchUserCard: state.fetchUserCard
  },
  douyinFetcher: {
    searchContent: state.searchContent
  }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: { ...state.config, Modify: state.modifyConfig }
}))

vi.mock('@/module/utils/ErrorHandler', () => ({
  wrapWithErrorHandler: (handler: unknown) => handler
}))

vi.mock('@/platform', () => ({
  Bilibilipush: class {
    action = state.bilibiliAction
    renderPushList = vi.fn()
    setting = state.setBilibili
  },
  DouYinpush: class {
    action = state.douyinAction
    renderPushList = vi.fn()
    setting = state.setDouyin
  },
  getBilibiliID: state.getBilibiliID,
  getDouyinID: vi.fn()
}))

vi.mock('@/platform/douyin/workType', () => ({
  getWorkCoverUrl: vi.fn(),
  getWorkTypeInfo: vi.fn()
}))

const loadPushApp = async () => {
  vi.resetModules()
  state.tasks.length = 0
  state.commands.length = 0
  await import('../src/apps/push')
}

const taskByName = (name: string) => {
  const task = state.tasks.find(item => item.name === name)
  if (!task) throw new Error(`Missing task ${name}`)
  return task
}

const forcePushCommand = () => {
  const command = state.commands.find(item => item.pattern.test('#抖音强制推送'))
  if (!command) throw new Error('Missing force push command')
  return command
}

it('registers both subscription aliases and forwards stripped Douyin IDs and Bilibili UIDs to the old handlers', async () => {
  vi.clearAllMocks()
  state.config.cookies.bilibili = 'fixture-cookie'
  state.searchContent.mockResolvedValue({ data: 'douyin-search-results' })
  state.fetchUserCard.mockResolvedValue({ data: 'bilibili-user-card' })
  await loadPushApp()
  const douyin = state.commands.find(command => command.pattern.test('#设置抖音推送 user'))
  const bilibili = state.commands.find(command => command.pattern.test('#设置B站推送 UID:123'))
  expect(douyin?.pattern.test('#订阅抖音推送 user')).toBe(true)
  expect(bilibili?.pattern.test('#订阅B站推送 UID:123')).toBe(true)

  await douyin?.handler({ msg: '#订阅抖音推送 user' })
  expect(state.searchContent).toHaveBeenCalledExactlyOnceWith({ query: 'user', type: 'user', typeMode: 'strict' })
  expect(state.setDouyin).toHaveBeenCalledExactlyOnceWith('douyin-search-results', 'user')
  await bilibili?.handler({ msg: '#订阅B站推送 UID:123' })
  expect(state.fetchUserCard).toHaveBeenCalledExactlyOnceWith({ host_mid: 123, typeMode: 'strict' })
  expect(state.setBilibili).toHaveBeenCalledExactlyOnceWith('bilibili-user-card')

  const reply = vi.fn()
  await douyin?.handler({ msg: '#订阅抖音推送 开启', reply })
  await douyin?.handler({ msg: '#订阅抖音推送 关闭', reply })
  expect(state.modifyConfig.mock.calls).toEqual([['douyin', 'push.switch', true], ['douyin', 'push.switch', false]])
  expect(reply).toHaveBeenCalledTimes(2)
  state.config.cookies.bilibili = ''
})

describe('scheduled push task jitter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.config.douyin.push.jitterSeconds = 120
    state.config.bilibili.push.jitterSeconds = 90
    state.douyinAction.mockResolvedValue(true)
    state.bilibiliAction.mockResolvedValue(true)
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('waits a random delay before running scheduled Douyin push', async () => {
    await loadPushApp()

    const run = taskByName('抖音推送').handler()
    await vi.advanceTimersByTimeAsync(59_999)
    expect(state.douyinAction).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await run

    expect(state.douyinAction).toHaveBeenCalledTimes(1)
  })

  it('waits a random delay before running scheduled Bilibili push', async () => {
    await loadPushApp()

    const run = taskByName('B站推送').handler()
    await vi.advanceTimersByTimeAsync(44_999)
    expect(state.bilibiliAction).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await run

    expect(state.bilibiliAction).toHaveBeenCalledTimes(1)
  })

  it('does not apply jitter to manual force push commands', async () => {
    await loadPushApp()

    await forcePushCommand().handler({ msg: '#抖音强制推送' })

    expect(state.douyinAction).toHaveBeenCalledTimes(1)
  })

  it('merges overlapping Douyin scheduled triggers into one serialized catch-up run', async () => {
    state.config.douyin.push.jitterSeconds = 0
    let finishFirstRun: (() => void) | undefined
    state.douyinAction
      .mockImplementationOnce(async () => await new Promise<void>(resolve => {
        finishFirstRun = resolve
      }))
      .mockResolvedValueOnce(true)

    await loadPushApp()
    const task = taskByName('抖音推送')
    const firstRun = task.handler()
    await vi.advanceTimersByTimeAsync(0)
    expect(state.douyinAction).toHaveBeenCalledTimes(1)

    await expect(task.handler()).resolves.toBe(true)
    expect(state.douyinAction).toHaveBeenCalledTimes(1)
    expect(task.options).not.toHaveProperty('type')

    finishFirstRun?.()
    await firstRun

    expect(state.douyinAction).toHaveBeenCalledTimes(2)
  })
})

it.each(['DYNAMIC_TYPE_DRAW', undefined])('ignores a Bilibili dynamic for all subscribed groups (type %s)', async type => {
  vi.clearAllMocks()
  state.config.pushlist.bilibili = [{ host_mid: 123, group_id: ['100:bot1', '200:bot2'] }]
  state.getBilibiliID.mockResolvedValue({ dynamic_id: '456' })
  state.fetchDynamicDetail.mockResolvedValue({
    data: { data: { item: { type, modules: { module_author: { mid: 123 } } } } }
  })
  await loadPushApp()
  const msg = '#kkk推送全局忽略 https://t.bilibili.com/456'
  const command = state.commands.find(item => item.pattern.test(msg))
  if (!command) throw new Error('Missing global ignore command')
  const reply = vi.fn()

  await command.handler({ msg, reply })

  expect(state.fetchDynamicDetail).toHaveBeenCalledExactlyOnceWith({ dynamic_id: '456', typeMode: 'strict' })
  expect(state.addDynamicCache.mock.calls).toEqual([
    ['456', 123, '100', type ?? 'DYNAMIC_TYPE_WORD'],
    ['456', 123, '200', type ?? 'DYNAMIC_TYPE_WORD']
  ])
  expect(reply).toHaveBeenCalledWith(expect.stringContaining('共 2 个群组'))
})
