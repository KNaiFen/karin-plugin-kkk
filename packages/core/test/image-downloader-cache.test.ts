import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  imageSendMode: 'file' as 'file' | 'base64' | 'url',
  removeCache: false,
  files: new Map<string, Buffer>(),
  axiosGet: vi.fn(),
  lookup: vi.fn(),
  readFileSync: vi.fn()
}))

vi.mock('node:dns/promises', () => ({
  default: { lookup: state.lookup }
}))

vi.mock('node-karin', () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn()
  }
}))

vi.mock('../src/module/utils/Config', () => ({
  Config: {
    app: {
      get removeCache () {
        return state.removeCache
      }
    },
    upload: {
      get imageSendMode () {
        return state.imageSendMode
      }
    }
  }
}))

vi.mock('@/module/utils/Common', () => ({
  Common: {
    tempDri: {
      cache: {
        root: '/tmp/shared-cache/',
        parsedPost: '/tmp/shared-cache/parsed-post/',
        workBundle: '/tmp/shared-cache/work-bundle/',
        media: '/tmp/shared-cache/media/',
        renderAssets: '/tmp/shared-cache/render-assets/',
        derived: '/tmp/shared-cache/derived/'
      }
    }
  }
}))

const normalizeMockPath = (filePath: string): string => filePath.replace(/\\/g, '/')

vi.mock('node:fs', () => ({
  default: {
    existsSync: (filePath: string) => state.files.has(normalizeMockPath(filePath)),
    mkdirSync: vi.fn(),
    writeFileSync: (filePath: string, content: Buffer) => {
      state.files.set(normalizeMockPath(filePath), Buffer.from(content))
    },
    readFileSync: state.readFileSync,
    unlinkSync: (filePath: string) => {
      state.files.delete(normalizeMockPath(filePath))
    },
    linkSync: (source: string, target: string) => {
      const buffer = state.files.get(normalizeMockPath(source))
      if (!buffer) throw new Error(`missing source: ${source}`)
      state.files.set(normalizeMockPath(target), Buffer.from(buffer))
    },
    copyFileSync: (source: string, target: string) => {
      const buffer = state.files.get(normalizeMockPath(source))
      if (!buffer) throw new Error(`missing source: ${source}`)
      state.files.set(normalizeMockPath(target), Buffer.from(buffer))
    }
  }
}))

const { ImageDownloader } = await import('../src/module/utils/Network/ImageDownloader')

describe('ImageDownloader shared cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.imageSendMode = 'file'
    state.removeCache = false
    state.files = new Map()
    state.lookup.mockResolvedValue([{ address: '8.8.8.8', family: 4 }])
    state.readFileSync.mockImplementation((filePath: string) => state.files.get(normalizeMockPath(filePath)))
    state.axiosGet.mockResolvedValue({
      status: 200,
      data: Buffer.from('image-bytes')
    })
  })

  it('reuses a stable cached image file when cacheIdentity matches and url changes', async () => {
    const downloader = new ImageDownloader({
      get: (...args: unknown[]) => state.axiosGet(...args)
    } as any, '/tmp/images/', '/tmp/shared-cache/media/')

    const first = await downloader.processImage(
      'https://cdn.example.com/image.jpg?token=1',
      '作品',
      0,
      { scope: 'media', key: 'xiaohongshu:note:xhs123:image:0' } as any
    )
    const second = await downloader.processImage(
      'https://cdn.example.com/image.jpg?token=2',
      '作品',
      0,
      { scope: 'media', key: 'xiaohongshu:note:xhs123:image:0' } as any
    )

    const expectedFileUrl = `file://${path.join('/tmp/images/', '作品_0.jpg')}`
    expect(first).toBe(expectedFileUrl)
    expect(second).toBe(expectedFileUrl)
    expect(state.axiosGet).toHaveBeenCalledTimes(1)
  })

  it('reuses a stable cached image for base64 mode when cacheIdentity matches and url changes', async () => {
    state.imageSendMode = 'base64'
    const downloader = new ImageDownloader({
      get: (...args: unknown[]) => state.axiosGet(...args)
    } as any, '/tmp/images/', '/tmp/shared-cache/media/')

    const first = await downloader.processImage(
      'https://cdn.example.com/image.jpg?token=1',
      '作品',
      0,
      { scope: 'media', key: 'xiaohongshu:note:xhs123:image:0' } as any
    )
    expect(state.readFileSync).not.toHaveBeenCalled()
    const second = await downloader.processImage(
      'https://cdn.example.com/image.jpg?token=2',
      '作品',
      0,
      { scope: 'media', key: 'xiaohongshu:note:xhs123:image:0' } as any
    )

    expect(first).toBe(second)
    expect(first).toBe(`base64://${Buffer.from('image-bytes').toString('base64')}`)
    expect(state.readFileSync).toHaveBeenCalledTimes(1)
    expect(state.axiosGet).toHaveBeenCalledTimes(1)
  })

  it('validates both origins before following a cross-origin redirect on the injected Axios instance', async () => {
    state.imageSendMode = 'base64'
    const firstUrl = 'https://cdn.example.com/image.jpg'
    const finalUrl = 'https://static.example.org/image.jpg'
    state.axiosGet.mockResolvedValueOnce({ status: 302, headers: { location: finalUrl } })
    const downloader = new ImageDownloader({ get: state.axiosGet } as any, '/tmp/images/')

    await expect(downloader.processImage(firstUrl, '作品')).resolves.toMatch(/^base64:\/\//)

    expect(state.lookup.mock.calls.map(([host]) => host)).toEqual([
      'cdn.example.com', 'static.example.org', 'static.example.org'
    ])
    expect(state.axiosGet.mock.calls.map(([url]) => url)).toEqual([firstUrl, finalUrl])
    expect(state.axiosGet).toHaveBeenLastCalledWith(finalUrl, expect.objectContaining({
      maxRedirects: 0,
      responseType: 'arraybuffer'
    }))
    expect(state.files.has('/tmp/images/作品.jpg')).toBe(true)
  })

  it.each(['file', 'base64'] as const)('does not retry or return the original URL when a redirect is rejected (%s mode)', async mode => {
    state.imageSendMode = mode
    const url = 'https://cdn.example.com/image.jpg'
    state.axiosGet.mockResolvedValueOnce({ status: 302, headers: { location: 'ftp://static.example.org/image.jpg' } })
    const downloader = new ImageDownloader({ get: state.axiosGet } as any, '/tmp/images/')

    await expect(downloader.processImage(url)).rejects.toMatchObject({ name: 'OutboundPolicyError' })

    expect(state.axiosGet).toHaveBeenCalledTimes(1)
    expect(state.lookup).toHaveBeenCalledTimes(1)
    expect(state.files.size).toBe(0)
  })

  it('retries a temporary network failure and avoids disk I/O for a transient base64 image', async () => {
    state.imageSendMode = 'base64'
    state.removeCache = true
    const downloader = new ImageDownloader({ get: state.axiosGet } as any, '/tmp/images/')
    state.axiosGet.mockRejectedValueOnce(new Error('temporary network failure'))

    vi.useFakeTimers()
    try {
      const result = downloader.processImage('https://cdn.example.com/image.jpg')
      await vi.runAllTimersAsync()
      await expect(result).resolves.toBe(`base64://${Buffer.from('image-bytes').toString('base64')}`)
      expect(state.axiosGet).toHaveBeenCalledTimes(2)
      expect(state.readFileSync).not.toHaveBeenCalled()
      expect(state.files.size).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
