import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  launch: vi.fn(),
  goto: vi.fn(),
  record: vi.fn(),
  axiosGet: vi.fn()
}))

vi.mock('node-karin', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  mkdirSync: vi.fn()
}))

vi.mock('node-karin/root', () => ({ karinPathBase: 'unit-test' }))

vi.mock('node-karin/axios', () => ({ default: { get: state.axiosGet } }))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    cookies: {},
    request: { proxy: { switch: false } },
    douyin: { switch: false, push: { switch: true } },
    xiaohongshu: { switch: false },
    tiktok: { switch: false },
    heybox: { switch: false },
    zhihu: { switch: false },
    weibo: { switch: false },
    guestCookie: { refreshIntervalHours: 1, refreshJitterMinutes: 0, pageSettleSeconds: 0 },
    Modify: vi.fn()
  }
}))

vi.mock('@/module/utils/BrowserRuntime', () => ({
  applyBrowserProxyToLaunchOptions: vi.fn(),
  closeBrowserSafely: vi.fn(),
  configureRequestBlocking: vi.fn(),
  createInjectedPage: async () => ({
    goto: state.goto,
    content: async () => '<html></html>',
    evaluate: async () => ({ teaTokenValues: [] })
  }),
  getBrowserLaunchOptions: vi.fn(),
  getBrowserProxyCredentials: vi.fn()
}))

vi.mock('@/module/utils/GuestCookieAuditLogger', async importOriginal => ({
  ...await importOriginal<typeof import('@/module/utils/GuestCookieAuditLogger')>(),
  GuestCookieAuditLogger: class {
    record = state.record
  }
}))

vi.mock('@snapka/puppeteer', () => ({ snapka: { launch: state.launch } }))

const { guestCookieManager } = await import('@/module/utils/GuestCookieManager')

afterEach(() => vi.useRealTimers())

it('refreshes at startup and on schedule for Douyin push alone and audits incomplete browser cookies without HTTP fallback', async () => {
  vi.useFakeTimers()
  state.launch
    .mockResolvedValueOnce({ browser: { cookies: async () => [{ name: 'ttwid', value: 'partial' }] } })
    .mockResolvedValueOnce({ browser: { cookies: async () => [] } })
  guestCookieManager.start()

  await vi.advanceTimersByTimeAsync(30_001)
  expect(state.launch).toHaveBeenCalledTimes(1)

  await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
  expect(state.launch).toHaveBeenCalledTimes(2)
  expect(state.goto.mock.calls.map(([url]) => url)).toEqual([
    'https://www.douyin.com/jingxuan?enter=guide',
    'https://www.douyin.com/jingxuan?enter=guide'
  ])
  const fetchEvents = state.record.mock.calls.map(([event]) => event)
    .filter(event => event.event.startsWith('fetch.'))
  expect(fetchEvents.map(event => [event.event, event.level, event.platform])).toEqual([
    ['fetch.browser.start', 'info', 'douyin'],
    ['fetch.browser.incomplete', 'warn', 'douyin'],
    ['fetch.browser.start', 'info', 'douyin'],
    ['fetch.browser.incomplete', 'warn', 'douyin']
  ])
  expect(state.axiosGet).not.toHaveBeenCalled()
})
