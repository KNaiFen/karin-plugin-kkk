import type { HookCallback, Message } from 'node-karin'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  hooks: [] as Array<{ handle: HookCallback<Message>, priority: number }>,
  commands: new Map<string, (event: Message) => unknown>(),
  config: {
    douyin: { switch: true, shareCommandParse: true },
    tiktok: { videoTool: false },
    app: { summaryParse: { keywords: ['总结'] }, detailedSummaryParse: { keywords: [] }, transcriptOriginal: { keywords: [] } },
    request: { timeout: 9000, 'User-Agent': 'Unit Test', headers: {} },
    cookies: { douyin: 'test-cookie' }
  },
  settings: vi.fn(),
  carrier: vi.fn(),
  retry: vi.fn(),
  trace: vi.fn(),
  quote: vi.fn(),
  resolveSummary: vi.fn(),
  handler: vi.fn(),
  getId: vi.fn(),
  debug: vi.fn()
}))

vi.mock('node-karin', () => ({
  default: {
    command: (_reg: RegExp, handle: (event: Message) => unknown, options: { name: string }) => {
      state.commands.set(options.name, handle)
    }
  },
  hooks: {
    message: (handle: HookCallback<Message>, options: { priority: number }) => {
      state.hooks.push({ handle, priority: options.priority })
      state.hooks.sort((a, b) => a.priority - b.priority)
    }
  },
  logger: { debug: state.debug, warn: vi.fn() }
}))

vi.mock('@ikenxuan/amagi', async importOriginal => {
  const actual = await importOriginal<typeof import('@ikenxuan/amagi')>()
  return {
    ...actual,
    default: () => actual.createAmagiClient({ request: {
      adapter: async config => {
        const url = new URL(config.url!)
        const response = url.pathname.endsWith('/settings/')
          ? await state.settings()
          : await state.carrier(url.searchParams.get('code_info'), Number(url.searchParams.get('carrier_type')), config.timeout)
        return { config, status: 200, statusText: '', headers: {}, data: response }
      }
    } })
  }
})
vi.mock('@/module', () => ({
  Common: { getReplyMessage: state.quote },
  createPlainVideoTitleContext: vi.fn(),
  normalizePlainTitleReplyConfig: () => ({ switch: false, types: [] }),
  initLongTaskCompletionNotify: vi.fn(),
  notifyLongTaskCompletionIfNeeded: vi.fn(),
  resolveSummaryParseContext: state.resolveSummary
}))
vi.mock('@/module/db', () => ({}))
vi.mock('@/module/summaryParse/progress', () => ({}))
vi.mock('@/module/utils/Config', () => ({ Config: state.config }))
vi.mock('@/module/utils/ErrorHandler', () => ({ wrapWithErrorHandler: (fn: unknown) => fn }))
vi.mock('@/module/utils/ErrorTrace', () => ({ recordFailureTraceStep: state.trace }))
vi.mock('@/module/utils/GuestCookieManager', () => ({
  GUEST_COOKIE_PLATFORMS: ['douyin'],
  guestCookieManager: { ensureFreshCookie: vi.fn() }
}))
vi.mock('@/module/utils/GuestCookieRecovery', () => ({ retryWithGuestCookieRecovery: state.retry }))
vi.mock('@/platform/douyin', () => ({
  DouYin: class { DouyinHandler = state.handler },
  getDouyinID: state.getId
}))
vi.mock('@/platform/bilibili', () => ({}))
vi.mock('@/platform/github', () => ({}))
vi.mock('@/platform/heybox', () => ({}))
vi.mock('@/platform/kuaishou', () => ({}))
vi.mock('@/platform/tieba', () => ({}))
vi.mock('@/platform/tiktok', () => ({}))
vi.mock('@/platform/wechat', () => ({}))
vi.mock('@/platform/weibo', () => ({}))
vi.mock('@/platform/x', () => ({}))
vi.mock('@/platform/xiaohongshu', () => ({}))
vi.mock('@/platform/zhihu', () => ({}))

const raw = '§(AA[0-9]{4})§'
const command = '§AA1234§'
const articlePattern = '[ωω|我|好|嗯|哈|︽︽|ǚǚ]([0-9a-zA-Z]{11,16})[ωω|我|好|嗯|哈|︽︽|ǚǚ]'
const articleCapture = 'Kbx2C7vlmThpc9'
const articleDelimited = 'ǚǚ ' + articleCapture + ' ︽︽'
const articleCommand = '9n 06/06:2pm t@r.EU 【南周删文：当旧时代的赎罪券，遇上后现代】长按复制打开抖音，即可阅读文:/章 ' + articleDelimited
const articleId = '7720176174617365786'
const articleUrl = 'https://www.douyin.com/article/' + articleId
const articleCarrier = {
  status_code: 0,
  data: { schema: 'aweme://article/detail?item_id=' + articleId, share_scene: 'long_article' }
}
const notFound = { status_code: 0, data: { schema: null } }
const resolved = (schema = 'aweme://detail/42') => ({ status_code: 0, data: { schema } })
const canonical = 'https://www.douyin.com/video/42'
const message = (msg: string) => ({
  msg, reply: vi.fn(), contact: { peer: 'group' }, sender: { userId: 'alice' }
} as unknown as Message)

// Mirrors Karin 1.15.5: next() marks continuation; it never recursively calls the next hook.
const dispatch = async (event: Message, route: (event: Message) => unknown) => {
  for (const { handle } of state.hooks) {
    let proceed = false
    await handle(event, () => { proceed = true })
    if (!proceed) return
  }
  return route(event)
}
const load = async () => {
  await import('../src/apps/tools')
  return import('../src/platform/douyin/shareCommand')
}

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  state.hooks.length = 0
  state.commands.clear()
  state.config.douyin.shareCommandParse = true
  state.config.douyin.switch = true
  state.settings.mockResolvedValue({ status_code: 0, command_patterns: [raw] })
  state.quote.mockResolvedValue('分享文案 ' + command)
  state.getId.mockResolvedValue({ type: 'one_work', aweme_id: '42' })
})
afterEach(() => vi.useRealTimers())

it('compiles supported Unicode escapes, drops broad and invalid rules, and deduplicates matches in rule order', async () => {
  const { compileDouyinShareCommandPatterns, extractDouyinShareCommandMatches } = await load()
  const rules = compileDouyinShareCommandPatterns([
    String.raw`\x{00A7}(AA[0-9]{4})\U000000A7`,
    raw, '(\\d+)', '(.*)', '(.+)', '((?=a))', 'AA[0-9]{4}', '(', '(x)'.padEnd(257, 'x'),
    '!(BB[0-9]{4})!'
  ])
  expect(rules.map(rule => rule.flags)).toEqual(['gu', 'gu', 'gu', 'gu'])
  expect(extractDouyinShareCommandMatches('!BB4321! ' + command + ' ' + command, rules)).toEqual([
    { full: command, capture: 'AA1234', preferCapture: false },
    { full: '!BB4321!', capture: 'BB4321', preferCapture: false }
  ])
  expect(extractDouyinShareCommandMatches('x'.repeat(2001) + command, rules)).toEqual([])
  expect(compileDouyinShareCommandPatterns(Array(65).fill(raw))).toHaveLength(64)
})

it.each([articleDelimited, 'ǚǚ' + articleCapture + '︽︽', 'ǚǚ\t' + articleCapture + '\t︽︽'])(
  'prefers the complete two-symbol match and redeems the bare article code once: %s', async (input) => {
    state.settings.mockResolvedValue({ status_code: 0, command_patterns: [articlePattern] })
    const share = await load()
    const rules = await share.loadDouyinShareCommandPatterns()
    expect(share.extractDouyinShareCommandMatches(input, rules!)).toEqual([
      { full: input, capture: articleCapture, preferCapture: true }
    ])
    state.carrier.mockResolvedValue(articleCarrier)
    const event = message(input === articleDelimited ? articleCommand : input)
    const route = vi.fn()
    await dispatch(event, route)
    expect(event.msg).toContain('\n' + articleUrl)
    expect(route).toHaveBeenCalledExactlyOnceWith(event)
    expect(state.carrier).toHaveBeenCalledExactlyOnceWith(articleCapture, 3, 4000)
  }
)

it('routes a quoted article command to its canonical article URL after one bare code request', async () => {
  state.settings.mockResolvedValue({ status_code: 0, command_patterns: [articlePattern] })
  state.quote.mockResolvedValue(articleCommand)
  state.carrier.mockResolvedValue(articleCarrier)
  state.getId.mockResolvedValue({ type: 'one_work', aweme_id: articleId, typeHint: 'article' })
  await load()
  const event = message('#解析')
  await state.commands.get('kkk-视频功能-引用解析')!(event)
  expect(state.carrier).toHaveBeenCalledExactlyOnceWith(articleCapture, 3, expect.any(Number))
  expect(state.getId).toHaveBeenCalledExactlyOnceWith(event, articleUrl)
  expect(state.handler).toHaveBeenCalledExactlyOnceWith({ type: 'one_work', aweme_id: articleId, typeHint: 'article' })
})

it('tries only carrier types 3 and 4 with the bare article code under one deadline', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  state.settings.mockResolvedValue({ status_code: 0, command_patterns: [articlePattern] })
  state.carrier.mockImplementationOnce(async () => {
    vi.setSystemTime(Date.now() + 5000)
    return notFound
  }).mockResolvedValueOnce(articleCarrier)
  const share = await load()
  expect(await share.resolveDouyinShareCommandExplicit(articleCommand)).toMatchObject({ status: 'resolved' })
  expect(state.carrier.mock.calls).toEqual([[articleCapture, 3, 9000], [articleCapture, 4, 4000]])
})

it.each(['我 abcdef123456 好', '## ABC123456789 ##', '%% ABC123456789 %%', 'ǚǚ\n' + articleCapture + '\n︽︽'])(
  'passes ordinary text through without attempting redemption: %s', async (input) => {
    state.settings.mockResolvedValue({
      status_code: 0, command_patterns: [articlePattern, '##([0-9a-zA-Z]{11,16})##', '%%([0-9a-zA-Z]{11,16})%%']
    })
    const share = await load()
    const rules = await share.loadDouyinShareCommandPatterns()
    expect(share.extractDouyinShareCommandMatches(input, rules!)).toEqual([])
    const event = message(input)
    const route = vi.fn()
    await dispatch(event, route)
    expect(route).toHaveBeenCalledExactlyOnceWith(event)
    expect(await share.resolveDouyinShareCommandExplicit(input)).toEqual({ status: 'not_recognized' })
    expect(state.carrier).not.toHaveBeenCalled()
  }
)

it('passes cold chat through while merging background refreshes and skips guarded input with zero requests', async () => {
  const pending = Promise.withResolvers<unknown>()
  state.settings.mockReturnValue(pending.promise)
  const share = await load()
  expect(state.hooks.map(item => item.priority)).toEqual([50, 100])
  const route = vi.fn()
  state.config.douyin.shareCommandParse = false
  await dispatch(message(command), route)
  state.config.douyin.shareCommandParse = true
  for (const input of ['', 'x'.repeat(2001), '#测试 ' + command, '#KKK ' + command,
    'https://www.bilibili.com/video/BV1a4411h7FN ' + command, '#总结 ' + canonical + ' ' + command]) {
    await dispatch(message(input), route)
  }
  expect(state.settings).not.toHaveBeenCalled()
  const ordinary = message('普通聊天')
  await dispatch(ordinary, route)
  await dispatch(message(command), route)
  expect(route).toHaveBeenCalledWith(ordinary)
  expect(state.settings).toHaveBeenCalledOnce()
  expect(state.carrier).not.toHaveBeenCalled()
  pending.resolve({ status_code: 0, command_patterns: [raw] })
  await share.loadDouyinShareCommandPatterns()
  expect(share.getLoadedDouyinShareCommandPatterns()).toHaveLength(1)
})

it('keeps a one-hour cache and waits 30 seconds before retrying failed rule loads', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const share = await load()
  state.settings.mockRejectedValueOnce(new Error('sensitive response'))
  expect(await share.loadDouyinShareCommandPatterns()).toBeNull()
  expect(await share.loadDouyinShareCommandPatterns()).toBeNull()
  expect(state.settings).toHaveBeenCalledOnce()
  vi.setSystemTime(Date.now() + 30_000)
  await share.loadDouyinShareCommandPatterns()
  vi.setSystemTime(Date.now() + 60 * 60_000 - 1)
  expect(share.getLoadedDouyinShareCommandPatterns()).toHaveLength(1)
  vi.setSystemTime(Date.now() + 1)
  expect(share.getLoadedDouyinShareCommandPatterns()).toEqual([])
  await share.loadDouyinShareCommandPatterns()
  expect(state.settings).toHaveBeenCalledTimes(3)
  expect(JSON.stringify(state.debug.mock.calls)).not.toContain('sensitive response')
})

it.each([notFound, resolved('aweme://unrelated?item_id=42'), { status_code: 1 }])(
  'attempts only the full match with carrier type 3 and silently passes failures through', async response => {
    const share = await load()
    await share.loadDouyinShareCommandPatterns()
    state.carrier.mockResolvedValue(response)
    const e = message(command + ' §AA5678§')
    const route = vi.fn()
    await dispatch(e, route)
    expect(state.carrier).toHaveBeenCalledExactlyOnceWith(command, 3, 4000)
    expect(route).toHaveBeenCalledExactlyOnceWith(e)
    expect(e.reply).not.toHaveBeenCalled()
    expect(state.retry).not.toHaveBeenCalled()
    expect(state.trace).not.toHaveBeenCalled()
    expect(JSON.stringify(state.debug.mock.calls)).not.toContain(command)
  }
)

it('appends the canonical URL for routing while giving summary parsing only the trigger and URL', async () => {
  const share = await load()
  await share.loadDouyinShareCommandPatterns()
  state.carrier.mockResolvedValue(resolved())
  const e = message('#总结 复制打开抖音 ' + command)
  await dispatch(e, event => expect(event.msg).toBe('#总结 复制打开抖音 ' + command + '\n' + canonical))
  await state.commands.get('kkk-视频功能-解析总结')!(e)
  expect(state.resolveSummary).toHaveBeenCalledWith(expect.objectContaining({ msg: '#总结\n' + canonical }))
})

it('tries full, capture and carrier type 4 in order for a quoted command and routes the canonical link', async () => {
  await load()
  state.carrier.mockResolvedValueOnce(notFound).mockResolvedValueOnce(notFound).mockResolvedValueOnce(resolved())
  const e = message('#解析')
  await state.commands.get('kkk-视频功能-引用解析')!(e)
  expect(state.carrier.mock.calls.map(([code, type]) => [code, type])).toEqual([[command, 3], ['AA1234', 3], [command, 4]])
  expect(state.getId).toHaveBeenCalledExactlyOnceWith(e, canonical)
  expect(state.handler).toHaveBeenCalledExactlyOnceWith({ type: 'one_work', aweme_id: '42' })
  expect(state.retry).not.toHaveBeenCalled()
})

it('reports expiry, unsupported text and request failure distinctly for explicit quotes and does not retry other errors', async () => {
  await load()
  const quote = state.commands.get('kkk-视频功能-引用解析')!
  state.carrier.mockResolvedValue(notFound)
  const expired = message('#解析')
  await quote(expired)
  expect(expired.reply).toHaveBeenCalledWith(expect.stringContaining('未匹配或已失效'), { reply: true })
  expect(state.carrier).toHaveBeenCalledTimes(3)
  state.quote.mockResolvedValueOnce('普通文字')
  const unsupported = message('#解析')
  await quote(unsupported)
  expect(unsupported.reply).toHaveBeenCalledWith(expect.stringContaining('未识别到'), { reply: true })
  expect(state.carrier).toHaveBeenCalledTimes(3)
  state.carrier.mockResolvedValueOnce({ status_code: 7, data: {} })
  const failed = message('#弹幕解析')
  await quote(failed)
  expect(failed.reply).toHaveBeenCalledWith(expect.stringContaining('接口请求失败'), { reply: true })
  expect(state.carrier).toHaveBeenCalledTimes(4)
})

it('gives all explicit fallbacks one deadline and does not start another attempt after it', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const share = await load()
  await share.loadDouyinShareCommandPatterns()
  state.carrier.mockImplementation(async () => {
    vi.setSystemTime(Date.now() + 5000)
    return notFound
  })
  expect(await share.resolveDouyinShareCommandExplicit(command)).toEqual({ status: 'request_failed' })
  expect(state.carrier.mock.calls).toEqual([[command, 3, 9000], ['AA1234', 3, 4000]])
})
