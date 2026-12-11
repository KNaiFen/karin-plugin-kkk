import { EventEmitter } from 'node:events'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  close: vi.fn(async () => {}),
  ctx: vi.fn(),
  cookies: vi.fn(async () => [{ name: 'sessionid_ss', value: 'test-value' }]),
  modify: vi.fn(),
  reloadAmagiConfig: vi.fn(),
  newInjectedPage: vi.fn(),
  warn: vi.fn()
}))

vi.mock('node:fs', () => ({ default: { promises: { writeFile: vi.fn(async () => {}) } } }))
vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number, value: undefined, { signal }: { signal: AbortSignal }) =>
    new Promise(resolve => {
      const timer = setTimeout(() => resolve(value), ms)
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    })
}))
vi.mock('node-karin', () => ({
  karin: { ctx: state.ctx },
  logger: { debug: vi.fn(), error: vi.fn(), mark: vi.fn(), warn: state.warn }
}))
vi.mock('fingerprint-injector', () => ({ newInjectedPage: state.newInjectedPage }))
vi.mock('@karinjs/plugin-puppeteer', () => ({
  snapka: { launch: async () => ({ browser: { close: state.close, cookies: state.cookies } }) }
}))
vi.mock('@/module', () => ({
  Common: { tempDri: { default: '' } },
  QRCodeScanner: { scanFromBuffer: vi.fn(async () => null) },
  Render: vi.fn(async () => [{ file: 'base64://AA==' }]),
  Root: { pluginName: 'test' }
}))
vi.mock('@/module/utils/Config', () => ({ Config: { Modify: state.modify } }))
vi.mock('@/module/utils/amagiClient', () => ({ reloadAmagiConfig: state.reloadAmagiConfig }))

const { douyinLogin } = await import('../src/platform/douyin/login')

const createLogin = async () => {
  const page = Object.assign(new EventEmitter(), {
    setRequestInterception: vi.fn(),
    evaluateOnNewDocument: vi.fn(),
    goto: vi.fn(),
    waitForSelector: vi.fn(),
    $$eval: vi.fn(() => [{ src: 'data:image/png;base64,AA==', ariaLabel: '二维码' }]),
    evaluate: vi.fn(async () => true),
    type: vi.fn()
  })
  state.newInjectedPage.mockResolvedValue(page)
  const recallMsg = vi.fn(async () => {})
  const reply = vi.fn(async (_message: unknown) => ({ messageId: 'qr-msg' }))
  const done = douyinLogin({ contact: {}, reply, bot: { recallMsg } } as any)
  await vi.waitFor(() => expect(page.waitForSelector).toHaveBeenCalled())
  await vi.advanceTimersByTimeAsync(1000)
  expect(page.listenerCount('response')).toBe(1)
  return { page, recallMsg, reply, done }
}

const response = (url: string, body = {}, signed = false) => ({
  url: () => url,
  headers: () => signed ? { 'set-cookie': 'sid_guard=test' } : {},
  text: async () => JSON.stringify(body)
})

describe('Douyin QR login termination', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    state.modify.mockReset()
    state.ctx.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it.each(['rejected', 'pending'])('ends on timeout and closes the browser when recall is %s', async recall => {
    const { page, recallMsg, reply, done } = await createLogin()
    recallMsg.mockImplementation(() => recall === 'rejected'
      ? Promise.reject(new Error('recall failed'))
      : new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(120000)
    await expect(done).resolves.toBe(true)
    expect(recallMsg).toHaveBeenCalledWith({}, 'qr-msg')
    if (recall === 'rejected') expect(state.warn).toHaveBeenCalledWith('撤回登录提示失败:', expect.any(Error))
    expect(reply.mock.lastCall?.[0]).toBe('登录超时！二维码已失效！')
    expect(state.close).toHaveBeenCalledTimes(1)
    expect(page.eventNames()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['success', 'save-fails'])('settles after signed response when saving is %s', async outcome => {
    const { page, recallMsg, reply, done } = await createLogin()
    recallMsg.mockRejectedValue(new Error('recall failed'))
    if (outcome === 'save-fails') state.modify.mockImplementationOnce(() => { throw new Error('write failed') })
    page.emit('response', response('/check_qrconnect', {}, true))
    page.emit('response', response('/check_qrconnect', {}, true))
    await expect(done).resolves.toBe(true)
    expect(state.modify).toHaveBeenCalledTimes(1)
    if (outcome === 'success') {
      expect(state.modify).toHaveBeenCalledWith('cookies', 'douyin', 'sessionid_ss=test-value')
      expect(state.reloadAmagiConfig).toHaveBeenCalledTimes(1)
      expect(state.modify).toHaveBeenCalledBefore(state.reloadAmagiConfig)
      expect(state.reloadAmagiConfig).toHaveBeenCalledBefore(state.close)
    } else {
      expect(state.reloadAmagiConfig).not.toHaveBeenCalled()
    }
    expect(reply.mock.lastCall?.[0]).toContain(outcome === 'success' ? '登录成功' : '登录凭证保存失败')
    expect(state.close).toHaveBeenCalledTimes(1)
    expect(page.eventNames()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('closes the browser when 2FA succeeds but no final login response arrives', async () => {
    const { page, reply, done } = await createLogin()
    state.ctx.mockResolvedValue({ msg: '123456' })
    page.evaluate.mockImplementationOnce(async () => true).mockImplementationOnce(async () => true).mockImplementationOnce(async () => {
      page.emit('response', response('/validate_code', { message: 'success' }))
      return true
    })
    page.emit('response', response('/check_qrconnect', { data: { error_code: 2046 } }))
    await vi.advanceTimersByTimeAsync(100)
    expect(page.type).toHaveBeenCalledWith('#uc-second-verify input', '123456')
    await vi.advanceTimersByTimeAsync(30000)
    await expect(done).resolves.toBe(true)
    expect(reply.mock.lastCall?.[0]).toBe('二次验证已通过，但最终登录确认超时')
    expect(state.modify).not.toHaveBeenCalled()
    expect(state.close).toHaveBeenCalledTimes(1)
    expect(page.eventNames()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})
