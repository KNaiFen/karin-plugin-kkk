import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())

vi.mock('node-karin/axios', () => ({ default: { get } }))

beforeEach(() => {
  vi.resetModules()
  get.mockReset()
})

afterEach(() => vi.unstubAllEnvs())

it('exports a usable default immediately and updates the same headers after the version request', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('VITEST', undefined)
  const { promise, resolve } = Promise.withResolvers<{ data: { channels: { Stable: { version: string } } } }>()
  get.mockReturnValueOnce(promise)

  const { BASE_HEADERS } = await import('../src/module/utils/Network/constants')
  expect(BASE_HEADERS['User-Agent']).toContain('Chrome/137.0.0.0')
  expect(get).toHaveBeenCalledTimes(1)

  resolve({ data: { channels: { Stable: { version: '146.0.7680.76' } } } })
  await vi.waitFor(() => expect(BASE_HEADERS['User-Agent']).toContain('Chrome/146.0.7680.76'))
})

it.each([
  ['test', undefined],
  ['production', 'true']
] as const)('does not request a version with NODE_ENV=%s and VITEST=%s', async (nodeEnv, vitest) => {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('VITEST', vitest)

  const { BASE_HEADERS } = await import('../src/module/utils/Network/constants')
  expect(BASE_HEADERS['User-Agent']).toContain('Chrome/137.0.0.0')
  expect(get).not.toHaveBeenCalled()
})
