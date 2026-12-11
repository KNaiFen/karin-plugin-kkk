import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetcher = vi.hoisted(() => ({
  fetchVideoInfo: vi.fn(),
  fetchVideoStreamUrl: vi.fn(),
  fetchComments: vi.fn(),
  fetchEmojiList: vi.fn(),
  fetchDynamicDetail: vi.fn(),
  fetchUserCard: vi.fn()
}))

vi.mock('@/module/utils/amagiClient', () => ({ bilibiliFetcher: fetcher }))
vi.mock('../src/platform/bilibili/api/risk-control', () => ({ handleBilibiliRiskControl: async () => false }))

const { parseVideo, parseDynamic, parseDynamicRaw } = await import('../src/platform/bilibili/api/parse')

const invoke = async (handler: typeof parseVideo, body: object) => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis()
  }
  await handler({ body } as Parameters<typeof handler>[0], res as unknown as Parameters<typeof handler>[1], vi.fn())
  return { code: res.status.mock.calls[0]?.[0], payload: res.json.mock.calls[0]?.[0] }
}

describe('Bilibili parse API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetcher.fetchVideoInfo.mockResolvedValue({ data: { data: { aid: 170001, cid: 42, bvid: 'BV17x411w7KC' } } })
    fetcher.fetchVideoStreamUrl.mockResolvedValue({ data: { data: {} } })
    fetcher.fetchComments.mockResolvedValue({ data: { data: { replies: [] } } })
    fetcher.fetchEmojiList.mockResolvedValue({ data: {} })
    fetcher.fetchUserCard.mockResolvedValue({ data: { data: { card: { name: '作者' } } } })
  })

  it.each([
    [{ aid: '170001' }, 'BV17x411w7KC'],
    [{ aid: 170001 }, 'BV17x411w7KC'],
    [{ aid: 'invalid', bvid: 'BV1xx411c7mD' }, 'BV1xx411c7mD']
  ])('resolves %j to %s before fetching the video', async (body, bvid) => {
    expect((await invoke(parseVideo, body)).code).toBe(200)
    expect(fetcher.fetchVideoInfo).toHaveBeenCalledExactlyOnceWith({ bvid, typeMode: 'strict' })
  })

  it.each([0, -2, 1.5, '', null, true, '1e3', '9007199254740992'])('rejects invalid aid %s without fetching', async aid => {
    expect((await invoke(parseVideo, { aid })).code).toBe(400)
    expect(fetcher.fetchVideoInfo).not.toHaveBeenCalled()
  })

  const mockDynamic = (type: string, basic: object, major: object) => {
    const item = {
      id_str: '888',
      type,
      basic,
      modules: {
        module_dynamic: { major },
        module_author: { mid: 42, name: '作者' },
        module_stat: { comment: { count: 1 } }
      }
    }
    fetcher.fetchDynamicDetail.mockResolvedValue({ data: { data: { item } } })
    return item
  }

  it.each([
    ['DYNAMIC_TYPE_AV', {}, { archive: { aid: 170001, title: '视频' } }, 1, '170001'],
    ['DYNAMIC_TYPE_DRAW', { rid_str: '456' }, { opus: { summary: { text: '图文' } } }, 11, '456'],
    ['DYNAMIC_TYPE_WORD', { rid_str: '999' }, { opus: { summary: { text: '文字' } } }, 17, '888']
  ])('uses %s details to request the correct comments', async (type, basic, major, commentType, oid) => {
    mockDynamic(type, basic, major)
    const result = await invoke(parseDynamic, { dynamic_id: '888' })

    expect(result.code).toBe(200)
    expect(result.payload.data).toMatchObject({ id: '888', dynamicType: type })
    expect(fetcher.fetchDynamicDetail).toHaveBeenCalledExactlyOnceWith({ dynamic_id: '888', typeMode: 'strict' })
    expect(fetcher.fetchComments).toHaveBeenCalledExactlyOnceWith({ type: commentType, oid, typeMode: 'strict' })
  })

  it('returns the raw response shape with a null legacy card and no comment request', async () => {
    const item = mockDynamic('DYNAMIC_TYPE_WORD', {}, {})
    const result = await invoke(parseDynamicRaw, { dynamic_id: '888' })

    expect(result.code).toBe(200)
    expect(result.payload.data).toEqual({
      dynamicInfo: { item },
      dynamicCard: null,
      userProfile: { card: { name: '作者' } },
      comments: null,
      emoji: null
    })
    expect(fetcher.fetchUserCard).toHaveBeenCalledExactlyOnceWith({ host_mid: 42, typeMode: 'strict' })
    expect(fetcher.fetchComments).not.toHaveBeenCalled()
  })
})
