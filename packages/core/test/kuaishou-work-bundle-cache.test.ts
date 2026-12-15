import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  files: new Map<string, string>(),
  kuaishou: { comment: true },
  fetchVideoWork: vi.fn(),
  fetchWorkComments: vi.fn(),
  fetchEmojiList: vi.fn(),
  downloadVideo: vi.fn(),
  render: vi.fn()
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

vi.mock('@/module/utils/Config', () => ({
  Config: {
    kuaishou: state.kuaishou,
    app: {
      parseTip: false,
      sharedCacheTtlHours: 24
    }
  }
}))

vi.mock('node:fs', () => ({
  default: {
    existsSync: (filePath: string) => state.files.has(filePath),
    mkdirSync: vi.fn(),
    readFileSync: (filePath: string) => state.files.get(filePath) ?? '',
    writeFileSync: (filePath: string, content: string) => {
      state.files.set(filePath, String(content))
    },
    readdirSync: vi.fn(() => []),
    statSync: vi.fn(() => ({ isDirectory: () => false, birthtimeMs: Date.now(), mtimeMs: Date.now() })),
    renameSync: (source: string, target: string) => {
      const content = state.files.get(source)
      if (content === undefined) throw new Error('missing source')
      state.files.set(target, content)
      state.files.delete(source)
    },
    rmSync: (filePath: string) => {
      state.files.delete(filePath)
    },
    unlinkSync: vi.fn(),
    rmdirSync: vi.fn()
  }
}))

vi.mock('@/module/utils/amagiClient', () => ({
  kuaishouFetcher: {
    fetchVideoWork: (...args: unknown[]) => state.fetchVideoWork(...args),
    fetchWorkComments: (...args: unknown[]) => state.fetchWorkComments(...args),
    fetchEmojiList: (...args: unknown[]) => state.fetchEmojiList(...args)
  }
}))

vi.mock('@/module/utils/Base', () => ({
  Base: class { headers = {} },
  downloadVideo: state.downloadVideo
}))

vi.mock('@/module/utils/Network/Network', () => ({
  Network: class {
    async getHeaders () { return { 'content-length': '1024' } }
  }
}))

vi.mock('@/module/utils/Render', () => ({
  Render: state.render,
  replyRenderedImages: (e: { reply: (images: unknown[]) => unknown }, images: unknown[]) => e.reply(images)
}))

vi.mock('@/platform/kuaishou/getID', () => ({
  getKuaishouID: vi.fn(async () => ({ type: 'one_work', photoId: 'handler-test' }))
}))

vi.mock('@/module/summaryParse/parsedPostCache', () => ({
  resolveParsedPostWithCache: async ({ url }: { url: string }) => {
    const { resolveKuaishouParsedPost } = await import('../src/platform/resolveParsedPost/resolvers/kuaishou')
    return { parsedPost: await resolveKuaishouParsedPost(url) }
  }
}))

const { fetchKuaishouData } = await import('../src/platform/kuaishou/getdata')
const { Kuaishou } = await import('../src/platform/kuaishou/kuaishou')

describe('fetchKuaishouData shared bundle cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.files = new Map()
    state.kuaishou.comment = true
    state.fetchVideoWork.mockResolvedValue({ success: true, data: { data: { visionVideoDetail: { status: 1, photo: { photoUrl: 'https://example.com/video.mp4' } } } } })
    state.fetchWorkComments.mockResolvedValue({ success: true, data: { data: { visionCommentList: { rootComments: [] } } } })
    state.fetchEmojiList.mockResolvedValue({ success: true, data: { data: { visionBaseEmoticons: { iconUrls: { '[smile]': '//example.com/smile.png' } } } } })
  })

  it('reuses the one_work bundle on repeated calls for the same photoId', async () => {
    const first = await fetchKuaishouData('one_work', { photoId: 'abc123' })
    const second = await fetchKuaishouData('one_work', { photoId: 'abc123' })

    expect(first).toEqual(second)
    expect(state.fetchVideoWork).toHaveBeenCalledTimes(1)
    expect(state.fetchWorkComments).toHaveBeenCalledTimes(1)
    expect(state.fetchEmojiList).toHaveBeenCalledTimes(1)
  })

  it('caches video-only and full bundles separately and retries invalid video-only results', async () => {
    state.kuaishou.comment = false
    const id = { photoId: 'toggle-comment' }
    state.fetchVideoWork.mockResolvedValueOnce({ success: false, code: 401 })
    const failure = await fetchKuaishouData('one_work', id)
    expect(failure).toMatchObject({ VideoData: { success: false } })
    expect(state.files.size).toBe(0)
    const videoOnly = await fetchKuaishouData('one_work', id)
    expect(videoOnly).toMatchObject({ VideoData: { success: true } })
    expect(videoOnly).not.toHaveProperty('CommentsData')
    expect(await fetchKuaishouData('one_work', id)).toEqual(videoOnly)
    expect(state.fetchVideoWork).toHaveBeenCalledTimes(2)
    expect(state.fetchWorkComments).not.toHaveBeenCalled()
    expect(state.fetchEmojiList).not.toHaveBeenCalled()

    state.kuaishou.comment = true
    const complete = await fetchKuaishouData('one_work', id)
    expect(complete).toHaveProperty('CommentsData')
    expect(complete).toHaveProperty('EmojiData')
    expect(await fetchKuaishouData('one_work', id)).toEqual(complete)
    state.kuaishou.comment = false
    expect(await fetchKuaishouData('one_work', id)).toEqual(videoOnly)
    expect(state.fetchVideoWork).toHaveBeenCalledTimes(3)
    expect(state.fetchWorkComments).toHaveBeenCalledOnce()
    expect(state.fetchEmojiList).toHaveBeenCalledOnce()
  })

  it.each([false, true])('sends the video and respects the comment switch during a cold parse (%s)', async comment => {
    state.kuaishou.comment = comment
    state.render.mockResolvedValue(['comment-card'])
    const id = { type: 'one_work', photoId: 'handler-test' } as const
    const result = await fetchKuaishouData('one_work', id)
    const reply = vi.fn()
    const event = { reply } as unknown as ConstructorParameters<typeof Kuaishou>[0]
    await new Kuaishou(event, id).KuaishouHandler(result, 'https://v.kuaishou.com/example')

    expect(state.fetchVideoWork).toHaveBeenCalledOnce()
    expect(state.fetchWorkComments).toHaveBeenCalledTimes(Number(comment))
    expect(state.fetchEmojiList).toHaveBeenCalledTimes(Number(comment))
    expect(state.downloadVideo).toHaveBeenCalledExactlyOnceWith(event, expect.objectContaining({
      video_url: 'https://example.com/video.mp4',
      knownFileSizeBytes: 1024
    }))
    if (comment) {
      expect(state.render).toHaveBeenCalledWith(event, 'kuaishou/comment', expect.anything())
      expect(reply).toHaveBeenCalledExactlyOnceWith(['comment-card'])
    } else {
      expect(state.render).not.toHaveBeenCalled()
      expect(reply).not.toHaveBeenCalled()
    }
  })

  it('does not cache a temporary strict API failure and retries after recovery', async () => {
    state.fetchVideoWork
      .mockResolvedValueOnce({
        success: false,
        code: 401,
        message: 'cookie expired',
        error: 'UNAUTHORIZED'
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          data: {
            visionVideoDetail: {
              status: 1,
              photo: { photoUrl: 'https://example.com/recovered.mp4' }
            }
          }
        }
      })

    const first = await fetchKuaishouData('one_work', { photoId: 'recover-video' })
    const second = await fetchKuaishouData('one_work', { photoId: 'recover-video' })

    expect(first.VideoData.success).toBe(false)
    expect(second.VideoData.success).toBe(true)
    expect(state.fetchVideoWork).toHaveBeenCalledTimes(2)
    expect(state.fetchWorkComments).toHaveBeenCalledTimes(2)
    expect(state.fetchEmojiList).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['comments', 'fetchWorkComments', {
      success: true,
      data: { data: {} }
    }],
    ['emoji', 'fetchEmojiList', {
      success: true,
      data: { data: { visionBaseEmoticons: null } }
    }]
  ] as const)('does not cache an invalid %s payload', async (_label, method, failure) => {
    state[method].mockResolvedValueOnce(failure)

    await fetchKuaishouData('one_work', { photoId: `recover-${method}` })
    await fetchKuaishouData('one_work', { photoId: `recover-${method}` })

    expect(state[method]).toHaveBeenCalledTimes(2)
  })
})
