import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sanitizeExternalPostHtml } from '../src/module/utils/html'
import type { ParsedPost } from '../src/platform/parsedPost'

const state = vi.hoisted(() => ({
  executeSafeAxiosRequest: vi.fn(),
  readFileSync: vi.fn(),
  files: new Map<string, string>(),
  mtimes: new Map<string, number>(),
  now: Date.now()
}))

vi.mock('node-karin', () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn()
  }
}))

vi.mock('node:fs', () => ({
  default: {
    existsSync: (filePath: string) => state.files.has(filePath),
    readFileSync: state.readFileSync,
    writeFileSync: (filePath: string, content: string) => {
      state.files.set(filePath, String(content))
      state.mtimes.set(filePath, state.now)
    },
    statSync: (filePath: string) => ({
      mtimeMs: state.mtimes.get(filePath) ?? state.now,
      isDirectory: () => false
    }),
    renameSync: (source: string, target: string) => {
      const content = state.files.get(source)
      if (content === undefined) throw new Error('missing source')
      state.files.set(target, content)
      state.mtimes.set(target, state.mtimes.get(source) ?? state.now)
      state.files.delete(source)
      state.mtimes.delete(source)
    },
    rmSync: (filePath: string) => {
      state.files.delete(filePath)
      state.mtimes.delete(filePath)
    },
    mkdirSync: vi.fn()
  }
}))

vi.mock('@/module/utils/OutboundRequest', () => ({
  executeSafeAxiosRequest: (...args: unknown[]) => state.executeSafeAxiosRequest(...args)
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    request: {
      timeout: 10000,
      'User-Agent': 'Unit Test UA',
      proxy: {
        switch: false
      },
      headers: {}
    },
    app: {
      sharedCacheTtlHours: 24
    },
    x: {
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7890,
        protocol: 'http',
        auth: {
          username: 'x-user',
          password: 'x-pass'
        }
      }
    },
    github: {
      proxy: {
        switch: true,
        host: '127.0.0.1',
        port: 7891,
        protocol: 'https',
        auth: {
          username: 'gh-user',
          password: 'gh-pass'
        }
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

vi.mock('../src/platform/weibo/api', () => ({
  buildWeiboCredentialHeaders: vi.fn(() => ({})),
  shouldPrefetchWeiboMedia: vi.fn(() => true)
}))

const { MAX_RENDER_ASSET_CACHE_BYTES, prepareParsedPostForCardRender } = await import('../src/platform/parsedPostAssets')
const { removeSharedCacheFile } = await import('../src/module/utils/sharedCache')

const createImageResponse = (content: string | Buffer) => ({
  response: {
    data: typeof content === 'string' ? Buffer.from(content) : content,
    headers: {
      'content-type': 'image/png'
    }
  }
})

const githubImagePost = (...names: string[]): ParsedPost => ({
  platform: 'github',
  platformLabel: 'GitHub',
  subtype: 'article',
  title: 'owner/repo',
  url: 'https://github.com/owner/repo',
  images: names.map(name => ({ url: `https://example.com/${name}.png` })),
  contentBlocks: [],
  videos: [],
  stats: [],
  meta: [],
  raw: {}
})

describe('prepareParsedPostForCardRender', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.files = new Map()
    state.mtimes = new Map()
    state.readFileSync.mockImplementation((filePath: string) => state.files.get(filePath) ?? '')
    state.now = Date.now()
    state.executeSafeAxiosRequest.mockResolvedValue(createImageResponse('img'))
  })

  it('localizes github render images and html inline images through the GitHub proxy', async () => {
    const post = await prepareParsedPostForCardRender({
      platform: 'github',
      platformLabel: 'GitHub',
      subtype: 'article',
      title: 'owner/repo',
      summary: 'summary',
      url: 'https://github.com/owner/repo',
      author: {
        name: 'owner',
        avatar: 'https://avatars.githubusercontent.com/u/2'
      },
      contentBlocks: [
        {
          type: 'html',
          html: '<p>README</p><img src="https://raw.githubusercontent.com/owner/repo/main/demo-2.png" alt="demo">'
        }
      ],
      images: [{ url: 'https://img.shields.io/badge/demo-green' }],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    } as any)

    expect(state.executeSafeAxiosRequest).toHaveBeenCalled()
    const firstCall = state.executeSafeAxiosRequest.mock.calls[0]?.[0]
    expect(firstCall?.proxy).toEqual({
      host: '127.0.0.1',
      port: 7891,
      protocol: 'https',
      auth: {
        username: 'gh-user',
        password: 'gh-pass'
      }
    })
    expect(post.author?.avatar).toMatch(/^data:image\/png;base64,/)
    expect(post.images[0]?.url).toMatch(/^data:image\/png;base64,/)
    expect((post.contentBlocks[0] as any).html).toContain('data:image/png;base64,')
  })

  it('reuses cached github render assets across repeated preparations', async () => {
    const sourcePost = {
      platform: 'github',
      platformLabel: 'GitHub',
      subtype: 'article',
      title: 'owner/repo',
      summary: 'summary',
      url: 'https://github.com/owner/repo',
      author: {
        name: 'owner',
        avatar: 'https://avatars.githubusercontent.com/u/1'
      },
      contentBlocks: [
        {
          type: 'html',
          html: '<p>README</p><img src="https://raw.githubusercontent.com/owner/repo/main/demo.png" alt="demo">'
        }
      ],
      images: [{ url: 'https://img.shields.io/badge/demo-blue' }],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    } as any

    await prepareParsedPostForCardRender(sourcePost)
    await prepareParsedPostForCardRender(sourcePost)

    expect(state.executeSafeAxiosRequest).toHaveBeenCalledTimes(3)
  })

  it('coalesces concurrent render asset fetches for the same URL', async () => {
    let releaseRequest: (() => void) | null = null
    state.executeSafeAxiosRequest.mockImplementation(async () => {
      await new Promise<void>(resolve => {
        releaseRequest = resolve
      })
      return createImageResponse('same-image')
    })
    const sourcePost = {
      platform: 'github',
      platformLabel: 'GitHub',
      subtype: 'article',
      title: 'owner/repo',
      summary: 'summary',
      url: 'https://github.com/owner/repo',
      contentBlocks: [],
      images: [{ url: 'https://raw.githubusercontent.com/owner/repo/main/shared.png' }],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    } as any

    const first = prepareParsedPostForCardRender(sourcePost)
    const second = prepareParsedPostForCardRender(sourcePost)
    releaseRequest?.()
    await Promise.all([first, second])

    expect(state.executeSafeAxiosRequest).toHaveBeenCalledTimes(1)
  })

  it('evicts a memory entry when its backing file was removed', async () => {
    const sourcePost = {
      platform: 'github',
      platformLabel: 'GitHub',
      subtype: 'article',
      title: 'owner/repo',
      summary: 'summary',
      url: 'https://github.com/owner/repo',
      contentBlocks: [],
      images: [{ url: 'https://raw.githubusercontent.com/owner/repo/main/removed.png' }],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    } as any

    await prepareParsedPostForCardRender(sourcePost)
    state.files = new Map()
    state.mtimes = new Map()
    await prepareParsedPostForCardRender(sourcePost)

    expect(state.executeSafeAxiosRequest).toHaveBeenCalledTimes(2)
  })

  it('evicts the least recently used image at the byte limit and accounts for file removal', async () => {
    // Reuse the response bytes; each encoded image occupies just over one third of the budget.
    state.executeSafeAxiosRequest.mockResolvedValue(createImageResponse(Buffer.alloc(MAX_RENDER_ASSET_CACHE_BYTES / 4)))
    const posts = ['budget-a', 'budget-b', 'budget-c'].map(name => githubImagePost(name))
    await prepareParsedPostForCardRender(posts[0])
    const [firstPath] = state.files.keys()
    await prepareParsedPostForCardRender(posts[1])
    await prepareParsedPostForCardRender(posts[0])
    await prepareParsedPostForCardRender(posts[2])
    removeSharedCacheFile(firstPath)

    await prepareParsedPostForCardRender(posts[2])
    expect(state.readFileSync).not.toHaveBeenCalled()
    await prepareParsedPostForCardRender(posts[1])
    expect(state.readFileSync).toHaveBeenCalledTimes(1)
    await prepareParsedPostForCardRender(posts[2])
    expect(state.readFileSync).toHaveBeenCalledTimes(1)
    expect(state.executeSafeAxiosRequest).toHaveBeenCalledTimes(3)
  })

  it('keeps an oversized encoded image on disk without admitting it to memory', async () => {
    const responseBytes = Math.ceil(MAX_RENDER_ASSET_CACHE_BYTES * 3 / 4)
    state.executeSafeAxiosRequest.mockResolvedValue(createImageResponse(Buffer.alloc(responseBytes)))
    const post = githubImagePost('large')
    const first = await prepareParsedPostForCardRender(post)
    expect(first.images[0].url.length).toBeGreaterThan(MAX_RENDER_ASSET_CACHE_BYTES)
    expect(state.files.size).toBe(1)
    expect(state.readFileSync).not.toHaveBeenCalled()

    await prepareParsedPostForCardRender(post)
    await prepareParsedPostForCardRender(post)
    expect(state.readFileSync).toHaveBeenCalledTimes(2)
    expect(state.executeSafeAxiosRequest).toHaveBeenCalledTimes(1)
  })

  it('limits downloads across simultaneous posts and releases a slot after failure', async () => {
    const requests: Array<() => void> = []
    let active = 0
    let peak = 0
    state.executeSafeAxiosRequest.mockImplementation(async () => {
      const index = requests.length
      peak = Math.max(peak, ++active)
      await new Promise<void>(resolve => requests.push(resolve))
      active--
      if (index === 0) throw new Error('temporary failure')
      return createImageResponse('img')
    })

    const first = prepareParsedPostForCardRender(githubImagePost('limit-a', 'limit-b', 'limit-c'))
    const second = prepareParsedPostForCardRender(githubImagePost('limit-d', 'limit-e', 'limit-f'))
    expect(requests).toHaveLength(4)

    requests[0]()
    requests[1]()
    await vi.waitFor(() => expect(requests).toHaveLength(6))
    requests.slice(2).forEach(release => release())
    const [firstPost, secondPost] = await Promise.all([first, second])
    expect(peak).toBe(4)
    expect(firstPost.images[0].url).toBe('https://example.com/limit-a.png')
    expect(secondPost.images.every(image => image.url.startsWith('data:image/'))).toBe(true)
  })

  it('evicts an expired render asset even while it is still in memory', async () => {
    const sourcePost = {
      platform: 'github',
      platformLabel: 'GitHub',
      subtype: 'article',
      title: 'owner/repo',
      summary: 'summary',
      url: 'https://github.com/owner/repo',
      contentBlocks: [],
      images: [{ url: 'https://raw.githubusercontent.com/owner/repo/main/expired.png' }],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    } as any

    await prepareParsedPostForCardRender(sourcePost)
    for (const filePath of state.files.keys()) {
      state.mtimes.set(filePath, state.now - 25 * 60 * 60 * 1000)
    }
    await prepareParsedPostForCardRender(sourcePost)

    expect(state.executeSafeAxiosRequest).toHaveBeenCalledTimes(2)
  })

  it('localizes x render images through the X proxy', async () => {
    const post = await prepareParsedPostForCardRender({
      platform: 'x',
      platformLabel: 'X',
      subtype: 'status',
      title: 'tweet',
      summary: 'tweet',
      url: 'https://x.com/user/status/1',
      author: {
        name: 'user',
        avatar: 'https://pbs.twimg.com/profile_images/test.jpg'
      },
      contentBlocks: [
        { type: 'image', url: 'https://pbs.twimg.com/media/test.jpg:orig' }
      ],
      images: [{ url: 'https://pbs.twimg.com/media/test.jpg:orig' }],
      videos: [],
      stats: [],
      meta: [],
      raw: {}
    } as any)

    expect(state.executeSafeAxiosRequest).toHaveBeenCalled()
    const firstCall = state.executeSafeAxiosRequest.mock.calls[0]?.[0]
    expect(firstCall?.proxy).toEqual({
      host: '127.0.0.1',
      port: 7890,
      protocol: 'http',
      auth: {
        username: 'x-user',
        password: 'x-pass'
      }
    })
    expect(post.author?.avatar).toMatch(/^data:image\/png;base64,/)
    expect(post.images[0]?.url).toMatch(/^data:image\/png;base64,/)
    expect((post.contentBlocks[0] as any).url).toMatch(/^data:image\/png;base64,/)
    expect(post.raw.replyImages).toEqual([post.images[0].url.replace('data:image/png;base64,', 'base64://')])
  })

  it('keeps proxy SVGs remote and preserves only trusted raster data in GitHub image tags', async () => {
    state.executeSafeAxiosRequest.mockImplementation(async ({ url }) => ({
      response: {
        data: Buffer.from('asset'),
        headers: { 'content-type': url.endsWith('.svg') ? 'image/svg+xml' : 'image/png; charset=binary' }
      }
    }))
    const original = githubImagePost('proxy-raster')
    const vector = 'https://example.com/proxy-vector.svg'
    const result = await prepareParsedPostForCardRender({
      ...original,
      contentBlocks: [{ type: 'html', html: '<details><summary>展开</summary><img src="' + original.images[0].url + '"><img src="' + vector + '"></details>' }]
    })
    const block = result.contentBlocks[0]
    if (block.type !== 'html') throw new Error('missing GitHub README')
    expect(block.html).toContain(vector)
    const raster = 'data:image/png;base64,YXNzZXQ='
    expect(block.html).toContain(raster)
    const sanitized = sanitizeExternalPostHtml(block.html + '<a href="' + raster + '">链接</a><img src="data:image/svg+xml;base64,YXNzZXQ=">', { trustedPlatform: 'github' })
    expect(sanitized).toContain('<details open>')
    expect(sanitized).toContain('<img src="' + raster + '">')
    expect(sanitized).toContain('<a>链接</a>')
    expect(sanitized).not.toContain('image/svg+xml')
  })
})
