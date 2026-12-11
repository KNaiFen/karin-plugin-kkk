import type { Message } from 'node-karin'
import { expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  modify: vi.fn(),
  reloadAmagiConfig: vi.fn()
}))

vi.mock('node:fs', () => ({ default: { writeFileSync: vi.fn() } }))
vi.mock('node-karin', () => ({ common: { sleep: vi.fn() } }))
vi.mock('@/module/utils', () => ({
  Common: { tempDri: { default: '' } },
  Render: vi.fn(async () => [{ file: 'base64://AA==' }])
}))
vi.mock('@/module/utils/Config', () => ({ Config: { Modify: state.modify } }))
vi.mock('@/module/utils/amagiClient', () => ({
  reloadAmagiConfig: state.reloadAmagiConfig,
  bilibiliFetcher: {
    requestLoginQrcode: vi.fn(async () => ({ data: { data: { url: 'https://example.com', qrcode_key: 'test' } } })),
    checkQrcodeStatus: vi.fn(async () => ({
      data: { data: { data: { code: 0 }, headers: { 'set-cookie': ['session=one', 'other=two'] } } }
    }))
  }
}))

const { bilibiliLogin } = await import('../src/platform/bilibili/login')

it('reloads Amagi after persisting the Bilibili cookies and before reporting success', async () => {
  const reply = vi.fn(async (_message: unknown) => ({ messageId: 'qr' }))
  const event = { reply, bot: { recallMsg: vi.fn() }, contact: {} } as unknown as Message

  await bilibiliLogin(event)

  expect(state.modify).toHaveBeenCalledExactlyOnceWith('cookies', 'bilibili', 'session=one; other=two')
  expect(state.reloadAmagiConfig).toHaveBeenCalledTimes(1)
  expect(state.modify).toHaveBeenCalledBefore(state.reloadAmagiConfig)
  expect(reply).toHaveBeenLastCalledWith('登录成功！用户登录凭证已保存至cookies.yaml', { reply: true })
  expect(state.reloadAmagiConfig.mock.invocationCallOrder[0]).toBeLessThan(reply.mock.invocationCallOrder[1])
})
