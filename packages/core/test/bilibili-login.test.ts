import type { BilibiliCredentialRefreshOptions, BilibiliCredentialRefreshResult } from '@ikenxuan/amagi'
import type { Message } from 'node-karin'
import { beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  cookies: { douyin: 'other-platform', bilibili: 'old-cookie', bilibiliRefreshToken: 'old-token' },
  persisted: vi.fn(),
  reloadAmagiConfig: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  checkQrcodeStatus: vi.fn(),
  refreshCredential: vi.fn<(options: BilibiliCredentialRefreshOptions) => Promise<BilibiliCredentialRefreshResult>>()
}))

vi.mock('node:fs', () => ({ default: { writeFileSync: vi.fn() } }))
vi.mock('node-karin', () => ({ common: { sleep: vi.fn() }, logger: { warn: state.warn, error: state.error } }))
vi.mock('@/module/utils', () => ({
  Common: { tempDri: { default: '' } },
  Render: vi.fn(async () => [{ file: 'base64://AA==' }])
}))
vi.mock('@/module/utils/Config', () => ({
  Config: {
    get cookies () { return state.cookies },
    ModifyPro: async (module: string, changes: Partial<typeof state.cookies> | ((current: typeof state.cookies) => Partial<typeof state.cookies>)) => {
      const patch = typeof changes === 'function' ? changes(state.cookies) : changes
      state.persisted(module, patch)
      Object.assign(state.cookies, patch)
      return true
    }
  }
}))
vi.mock('@/module/utils/amagiClient', () => ({
  reloadAmagiConfig: state.reloadAmagiConfig,
  bilibiliFetcher: {
    requestLoginQrcode: vi.fn(async () => ({ data: { data: { url: 'https://example.com', qrcode_key: 'test' } } })),
    checkQrcodeStatus: state.checkQrcodeStatus,
    refreshCredential: state.refreshCredential
  }
}))

const { bilibiliLogin, bilibiliRefreshLogin } = await import('../src/platform/bilibili/login')

const createEvent = () => {
  const reply = vi.fn(async (_message: unknown) => ({ messageId: 'qr' }))
  const event = { reply, bot: { recallMsg: vi.fn() }, contact: {} } as unknown as Message
  return { event, reply }
}

beforeEach(() => {
  vi.resetAllMocks()
  Object.assign(state.cookies, { douyin: 'other-platform', bilibili: 'old-cookie', bilibiliRefreshToken: 'old-token' })
})

it.each(['qr-token', undefined])('persists the QR Cookie and token together, then reloads before reporting success (%s)', async token => {
  state.checkQrcodeStatus.mockResolvedValue({
    data: { data: { data: { code: 0, refresh_token: token }, headers: { 'set-cookie': ['session=one; Path=/', 'other=two'] } } }
  })
  const { event, reply } = createEvent()
  await bilibiliLogin(event)

  expect(state.persisted).toHaveBeenCalledExactlyOnceWith('cookies', { bilibili: 'session=one; other=two', bilibiliRefreshToken: token ?? '' })
  expect(state.reloadAmagiConfig).toHaveBeenCalledTimes(1)
  expect(state.persisted).toHaveBeenCalledBefore(state.reloadAmagiConfig)
  expect(reply).toHaveBeenLastCalledWith('登录成功！用户登录凭证已保存至cookies.yaml', { reply: true })
  expect(state.reloadAmagiConfig.mock.invocationCallOrder[0]).toBeLessThan(reply.mock.invocationCallOrder[1])
  if (token) expect(state.warn).not.toHaveBeenCalled()
  else expect(state.warn).toHaveBeenCalledExactlyOnceWith('[B站登录] 扫码响应未提供续期令牌')
})

const credential = { cookie: 'new-cookie', refreshToken: 'new-token' }

it.each([
  [{ ok: true, status: 'confirmed', credential }, 'B站登录态续期成功'],
  [{ ok: false, status: 'confirm_failed', stage: 'confirm', message: '作废失败', credential }, 'B站新登录凭证已保存生效，但作废旧令牌失败'],
  [{ ok: false, status: 'failed', stage: 'refresh', message: '接口失败' }, 'B站登录态续期失败，原凭证未改动：接口失败']
] as const)('reports $status and keeps all credential values out of replies and logs', async (result, message) => {
  state.refreshCredential.mockImplementation(async options => {
    expect(options.refreshToken).toBe('old-token')
    if ('credential' in result) await options.onCredentialIssued?.(credential)
    return result
  })
  const { event, reply } = createEvent()
  await bilibiliRefreshLogin(event)
  expect(reply).toHaveBeenCalledExactlyOnceWith(message, { reply: true })
  if ('credential' in result) {
    expect(state.persisted).toHaveBeenCalledExactlyOnceWith('cookies', { bilibili: 'new-cookie', bilibiliRefreshToken: 'new-token' })
    expect(state.cookies.douyin).toBe('other-platform')
    expect(state.persisted).toHaveBeenCalledBefore(state.reloadAmagiConfig)
    expect(state.reloadAmagiConfig).toHaveBeenCalledBefore(reply)
  } else {
    expect(state.persisted).not.toHaveBeenCalled()
    expect(state.reloadAmagiConfig).not.toHaveBeenCalled()
  }
  expect(JSON.stringify([reply.mock.calls, state.warn.mock.calls, state.error.mock.calls])).not.toMatch(/(?:old|new)-(?:cookie|token)/)
})

it('asks the user to scan the QR code first when there is no token', async () => {
  state.cookies.bilibiliRefreshToken = ''
  const { event, reply } = createEvent()
  await bilibiliRefreshLogin(event)
  expect(state.refreshCredential).not.toHaveBeenCalled()
  expect(reply).toHaveBeenCalledWith(expect.stringContaining('#B站登录'), { reply: true })
})

it('blocks overlapping refresh commands and releases the lock after completion', async () => {
  const failed = { ok: false, status: 'failed', stage: 'info', message: '登录检查失败' } as const
  const pending = Promise.withResolvers<BilibiliCredentialRefreshResult>()
  state.refreshCredential.mockReturnValueOnce(pending.promise).mockResolvedValue(failed)
  const first = bilibiliRefreshLogin(createEvent().event)
  const { event, reply } = createEvent()
  await bilibiliRefreshLogin(event)
  expect(state.refreshCredential).toHaveBeenCalledTimes(1)
  expect(reply).toHaveBeenCalledWith('B站登录态正在续期，请稍候', { reply: true })
  pending.resolve(failed)
  await first
  await bilibiliRefreshLogin(createEvent().event)
  expect(state.refreshCredential).toHaveBeenCalledTimes(2)
})

it('rejects issuance at write time if another QR login has changed the account', async () => {
  state.refreshCredential.mockImplementation(async ({ onCredentialIssued }) => {
    Object.assign(state.cookies, { bilibili: 'different-cookie', bilibiliRefreshToken: 'different-token' })
    await expect(onCredentialIssued?.(credential)).rejects.toThrow('B站登录凭证已变更')
    return { ok: false, status: 'failed', stage: 'persist', message: '凭证保存失败' }
  })
  const { event, reply } = createEvent()
  await bilibiliRefreshLogin(event)
  expect(state.persisted).not.toHaveBeenCalled()
  expect(state.reloadAmagiConfig).not.toHaveBeenCalled()
  expect(state.cookies.bilibili).toBe('different-cookie')
  expect(state.cookies.bilibiliRefreshToken).toBe('different-token')
  expect(reply).toHaveBeenCalledWith('B站登录凭证已变更，本次续期未覆盖当前凭证', { reply: true })
})
