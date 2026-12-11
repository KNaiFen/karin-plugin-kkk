import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { removeCacheFile } from '@/module/utils/commonTools/cacheFiles'

const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn() }))

vi.mock('node-karin', () => ({ logger }))
vi.mock('@/module/utils/Config', () => ({ Config: { app: { removeCache: true } } }))

beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.restoreAllMocks())

it.each([
  ['ENOENT', true, 0],
  ['EACCES', false, 1]
] as const)('handles unlink error %s (result %s, error logs %i)', async (code, result, errorLogs) => {
  const root = path.resolve('unit-test-cache')
  const error = Object.assign(new Error(code), { code })
  vi.spyOn(fs.promises, 'unlink').mockRejectedValueOnce(error)

  await expect(removeCacheFile(path.join(root, 'file.jpg'), root)).resolves.toBe(result)
  expect(logger.error).toHaveBeenCalledTimes(errorLogs)
})
