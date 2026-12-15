import { describe, expect, it, vi } from 'vitest'

const loadAdminModule = async (removeCache: boolean) => {
  vi.resetModules()

  const task = vi.fn()
  const command = vi.fn((_pattern: RegExp, _handler: unknown, _options: { perm: string }) => null)
  const bilibiliRefreshLogin = vi.fn()
  const app = { removeCache, sharedCacheTtlHours: 24 }
  const unlinkSync = vi.fn()

  vi.doMock('node-karin', () => ({
    default: {
      task,
      command,
      contactGroup: vi.fn(),
      contactFriend: vi.fn(),
      sendMsg: vi.fn()
    },
    logger: {
      debug: vi.fn(),
      trace: vi.fn(),
      info: vi.fn(),
      mark: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      fatal: vi.fn()
    }
  }))

  vi.doMock('@/module', () => ({
    Common: {
      tempDri: {
        video: '/tmp/video/',
        images: '/tmp/images/',
        cache: {
          parsedPost: '/tmp/cache/parsed-post/',
          workBundle: '/tmp/cache/work-bundle/',
          media: '/tmp/cache/media/',
          renderAssets: '/tmp/cache/render-assets/',
          derived: '/tmp/cache/derived/'
        }
      }
    }
  }))

  vi.doMock('@/module/utils/Config', () => ({
    Config: {
      app,
      upload: {
        imageSendMode: 'file'
      },
      bilibili: {
        loginPerm: 'master'
      },
      douyin: {
        loginPerm: 'master'
      }
    }
  }))

  vi.doMock('@/module/utils/ErrorHandler', () => ({
    wrapWithErrorHandler: (fn: (...args: any[]) => any) => fn
  }))

  vi.doMock('@/platform', () => ({
    bilibiliLogin: vi.fn(),
    bilibiliRefreshLogin
  }))

  vi.doMock('@/platform/douyin/login', () => ({
    douyinLogin: vi.fn()
  }))

  vi.doMock('@/module/utils/sharedCache', () => ({
    getSharedCacheTtlMs: vi.fn(() => 24 * 60 * 60 * 1000),
    removeExpiredFilesRecursively: vi.fn(() => 0)
  }))

  vi.doMock('node:fs', () => ({
    default: {
      readdirSync: vi.fn(() => ['expired.mp4']),
      statSync: vi.fn(() => ({ isDirectory: () => false, birthtimeMs: 0 })),
      rmdirSync: vi.fn(),
      unlinkSync
    }
  }))

  await import('../src/apps/admin')
  return { task, command, app, unlinkSync, bilibiliRefreshLogin }
}

describe('admin shared cache cleanup task', () => {
  it('registers Bilibili renewals with the configured login permission', async () => {
    const { command, bilibiliRefreshLogin } = await loadAdminModule(false)
    const renewal = command.mock.calls.find(([pattern]) => pattern.test('#kkk B站 登录态 续期'))
    expect(renewal?.[0].test('#B站续期')).toBe(true)
    expect(renewal?.[0].test('#B站登录')).toBe(false)
    expect(renewal?.[2].perm).toBe('master')
    const event = { msg: '#B站续期' }
    await (renewal?.[1] as (event: unknown) => Promise<unknown>)(event)
    expect(bilibiliRefreshLogin).toHaveBeenCalledExactlyOnceWith(event)
  })

  it('always registers both tasks and toggles temporary deletion without reimporting', async () => {
    const { task, app, unlinkSync } = await loadAdminModule(false)
    expect(task).toHaveBeenCalledTimes(2)
    expect(task.mock.calls[1]?.[0]).toBe('[kkk-共享缓存自动删除]')
    const cleanup = task.mock.calls.find(([name]) => name === '[kkk-缓存自动删除]')?.[2]

    await cleanup()
    expect(unlinkSync).not.toHaveBeenCalled()
    app.removeCache = true
    await cleanup()
    expect(unlinkSync).toHaveBeenCalledTimes(2)
    app.removeCache = false
    await cleanup()
    expect(unlinkSync).toHaveBeenCalledTimes(2)
    app.removeCache = true
    await cleanup()
    expect(unlinkSync).toHaveBeenCalledTimes(4)
  })

  it('registers both temporary-file cleanup and shared-cache cleanup when removeCache is true', async () => {
    const { task } = await loadAdminModule(true)

    expect(task).toHaveBeenCalledTimes(2)
    expect(task.mock.calls[0]?.[0]).toBe('[kkk-缓存自动删除]')
    expect(task.mock.calls[1]?.[0]).toBe('[kkk-共享缓存自动删除]')
  })
})
