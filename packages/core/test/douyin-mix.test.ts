import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { MixAweme, MixAwemeItem } from '@ikenxuan/amagi'
import type { HookCallback, ImageElement, Message } from 'node-karin'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { reactServerRender } from '../../template/src/render/SSRRender'
import {
  handlePaginatedEpisodeSelection, hasActiveEpisodeSelection, parseEpisodePosterPageAction,
  resetPaginatedEpisodeSelectionsForTest, startPaginatedEpisodeSelection
} from '../src/module/utils/EpisodeSelection'
import { DouYin } from '../src/platform/douyin/douyin'
import { getDouyinID, parseDouyinLongLink } from '../src/platform/douyin/getID'
import { buildDouyinMixPosterPage, normalizeDouyinMix } from '../src/platform/douyin/mix'
import { resolveDouyinParsedPost } from '../src/platform/resolveParsedPost/resolvers/douyin'

const state = vi.hoisted(() => ({
  fetchMixAweme: vi.fn(),
  fetchDouyinOneWork: vi.fn(),
  render: vi.fn(),
  heic: vi.fn(),
  redirect: vi.fn(),
  config: {
    app: { parseTip: false },
    douyin: { sendContent: ['video'], nonVideo: { sendContent: ['info'] } },
    cookies: {},
    request: { 'User-Agent': '' }
  }
}))

vi.mock('node-karin', () => ({
  default: {},
  logger: { warn: vi.fn(), debug: vi.fn(), info: vi.fn(), error: vi.fn(), yellow: String },
  segment: {
    at: (userId: string) => ({ type: 'at', userId }),
    text: (text: string) => ({ type: 'text', text })
  }
}))
vi.mock('@/module', () => ({ baseHeaders: {} }))
vi.mock('@/module/utils', () => ({
  Base: class {
    headers = {}
    amagi = { douyin: { fetcher: { fetchMixAweme: state.fetchMixAweme } } }
  },
  createPlainVideoTitleContext: vi.fn(),
  Render: state.render,
  recordFailureTraceStep: vi.fn(),
  replyRenderedImages: (e: Message, images: ImageElement[]) => e.reply(images)
}))
vi.mock('@/module/utils/Config', () => ({ Config: state.config }))
vi.mock('@/module/utils/amagiClient', () => ({
  amagiClient: {},
  runWithoutGuestCookieRecovery: <T>(fn: () => Promise<T>) => fn()
}))
vi.mock('@/module/utils/ErrorHandler', () => ({ wrapWithErrorHandler: (fn: unknown) => fn }))
vi.mock('@/module/utils/ErrorTrace', () => ({ recordFailureTraceStep: vi.fn() }))
vi.mock('@/module/utils/OutboundRequest', () => ({
  assertOutboundRequestUrlTarget: (url: string) => new URL(url),
  executeSafeAxiosRequest: state.redirect
}))
vi.mock('@/platform/resolveParsedPost/index', () => ({}))
vi.mock('@/platform/douyin', async () => ({ getDouyinID: (await import('../src/platform/douyin/getID')).getDouyinID, fetchDouyinOneWork: state.fetchDouyinOneWork }))
vi.mock('@/platform/douyin/oneWork', () => ({ fetchDouyinOneWork: state.fetchDouyinOneWork }))
vi.mock('@/platform/douyin/comments', () => ({}))
vi.mock('@/platform/douyin/danmaku', () => ({}))
vi.mock('@/module/utils/LongTaskCompletionNotify', () => ({}))
vi.mock('@/platform/douyin/image', async importOriginal => ({
  ...await importOriginal<typeof import('../src/platform/douyin/image')>(),
  resolveDouyinImageForRender: state.heic
}))

const images = [{ type: 'image', file: 'poster' }] as ImageElement[]
const sendPage = async (e: Message, poster: ImageElement[]) => e.reply(poster)
const message = (msg: string, isGroup = true, userId = 'alice') => ({
  msg, isGroup, userId, contact: { peer: 'room', subPeer: 'topic' }, sender: { userId }, reply: vi.fn().mockResolvedValue(undefined)
} as unknown as Message)

// Karin 1.15.5 awaits the hook, then reads a boolean set by next(), before running the command chain.
async function dispatch (event: Message, route: (event: Message) => unknown, hooks: HookCallback<Message>[] = [handlePaginatedEpisodeSelection]) {
  for (const hook of hooks) {
    let forwarded = false
    await hook(event, () => { forwarded = true })
    if (!forwarded) return
  }
  return route(event)
}

const mixResponse = (numbers: Array<number | undefined>, total_episode?: number): MixAweme => ({
  status_code: 0,
  cursor: 0,
  has_more: 0,
  aweme_list: numbers.map((current_episode, i): MixAwemeItem => ({
    aweme_id: String(100 + i),
    desc: '标题' + i + ' #无关话题',
    mix_info: { mix_name: '示例选集', statis: { current_episode, total_episode } },
    author: { nickname: '作者' },
    video: { duration: 1200 }
  }))
})

beforeEach(() => {
  vi.clearAllMocks()
  state.config.douyin.sendContent = ['video']
  state.config.douyin.nonVideo.sendContent = ['info']
  state.fetchMixAweme.mockResolvedValue({ data: mixResponse([1, 2]) })
  state.render.mockResolvedValue(images)
})

afterEach(() => {
  resetPaginatedEpisodeSelectionsForTest()
  vi.useRealTimers()
})

it('recognizes collection, share playlet, share mix and slides routes, including a short redirect', async () => {
  for (const pathname of ['/collection/42', '/share/playlet/detail/42', '/share/mix/detail/42']) {
    expect(parseDouyinLongLink('https://www.douyin.com' + pathname + '?modal_id=10')).toEqual({ type: 'mix_work', mix_id: '42' })
  }
  const slideUrl = 'https://www.douyin.com/slides/42'
  expect(await getDouyinID(message(''), slideUrl)).toMatchObject({ type: 'one_work', aweme_id: '42', typeHint: 'slides' })
  state.redirect.mockResolvedValueOnce({ finalUrl: 'https://www.iesdouyin.com/share/playlet/detail/42/' })
  expect(await getDouyinID(message(''), 'https://v.douyin.com/a/')).toEqual({ type: 'mix_work', mix_id: '42' })
})

it('assigns collection numbers by position for missing or repeated IDs and preserves unique playlet numbers', () => {
  for (const numbers of [[5, undefined, 7], [5, 5, 7], [5, 0, 7]]) {
    const mix = normalizeDouyinMix({ ...mixResponse(numbers), incomplete: true })!
    expect(mix.data).toMatchObject({ kind: 'collection', total_episode: 3, updated_to_episode: 3, isTruncated: true })
    expect(mix.episodes.map(item => [item.episode, item.aweme_id])).toEqual([[3, '102'], [2, '101'], [1, '100']])
    expect(mix.episodes[0].title).toBe('标题2')
  }
  const playlet = normalizeDouyinMix(mixResponse([3, 3, 2, undefined], 8))!
  expect(playlet.data).toMatchObject({ kind: 'playlet', total_episode: 8 })
  expect(playlet.episodes.map(item => [item.episode, item.aweme_id])).toEqual([[4, '103'], [3, '100'], [2, '102'], [1, '101']])
})

it('sends just the first poster in info only and diagnostic mode and skips fetching when neither output is enabled', async () => {
  const input = { type: 'mix_work', mix_id: '42' } as const
  const info = message('')
  await new DouYin(info, input).DouyinHandler(input)
  expect(state.fetchMixAweme).toHaveBeenCalledExactlyOnceWith({ mix_id: '42', number: 200, typeMode: 'strict' })
  expect(state.render).toHaveBeenCalledWith(info, 'douyin/mix', expect.objectContaining({ posterPage: 1 }), { multiPage: false })
  expect(info.reply).toHaveBeenCalledExactlyOnceWith(images)
  expect(hasActiveEpisodeSelection(info)).toBe(false)

  const diagnostic = Object.assign(message(''), { __kkkDiagnosticOptions: { sendContent: [], nonVideoSendContent: ['media'] } })
  await new DouYin(diagnostic, input).DouyinHandler(input)
  expect(diagnostic.reply).toHaveBeenCalledExactlyOnceWith(images)
  expect(hasActiveEpisodeSelection(diagnostic)).toBe(false)

  state.config.douyin.nonVideo.sendContent = ['comment']
  await new DouYin(message(''), input).DouyinHandler(input)
  expect(state.fetchMixAweme).toHaveBeenCalledTimes(2)
})

it('stops starting HEIC conversions after a shared 4 s page budget and still assigns native thumbnails', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  state.heic.mockReturnValue(new Promise(() => {}))
  const jpg = 'https://example.com/native.jpg'
  const heic = 'https://example.com/cover.heic'
  const data = mixResponse(Array.from({ length: 18 }, (_, index) => index + 1))
  data.aweme_list[17].video!.cover = { url_list: [heic, jpg] }
  data.aweme_list[16].video!.cover = { url_list: [heic] }
  data.aweme_list[15].video!.cover = { url_list: [heic] }
  data.aweme_list[14].video!.cover = { url_list: [jpg] }
  data.aweme_list[0].video!.cover = { url_list: [jpg] }
  const pending = buildDouyinMixPosterPage(normalizeDouyinMix(data)!, 1)
  await vi.advanceTimersByTimeAsync(4000)
  const poster = await pending
  expect(state.heic).toHaveBeenCalledExactlyOnceWith([heic])
  expect(poster.episodes.slice(0, 4).map(episode => episode.cover)).toEqual([jpg, '', '', jpg])
  expect(poster.episodes.at(-1)!.cover).toBe('')
})

it('uses the poster episode mapping to dispatch the selected work with the original danmaku option', async () => {
  state.config.douyin.sendContent = []
  state.config.douyin.nonVideo.sendContent = ['media']
  state.fetchMixAweme.mockResolvedValue({ data: mixResponse([9, 9, 4]) })
  const input = { type: 'mix_work', mix_id: '42' } as const
  const source = message('')
  await new DouYin(source, input, { forceBurnDanmaku: true }).DouyinHandler(input)
  expect(hasActiveEpisodeSelection(source)).toBe(true)
  const handler = vi.spyOn(DouYin.prototype, 'DouyinHandler').mockResolvedValueOnce(undefined)
  try {
    const selected = message('第2集')
    const route = vi.fn()
    await dispatch(selected, route)
    expect(selected.reply).toHaveBeenCalledExactlyOnceWith('收到请求，第2集\n标题1\n正在解析中')
    expect(handler).toHaveBeenCalledExactlyOnceWith({ type: 'one_work', aweme_id: '101' })
    expect(handler.mock.contexts[0]).toMatchObject({ e: selected, forceBurnDanmaku: true })
    expect(hasActiveEpisodeSelection(source)).toBe(false)
    expect(route).not.toHaveBeenCalled()
  } finally {
    handler.mockRestore()
  }
})

it.each(['https://www.douyin.com/video/16', '#总结 新请求'])('closes an in-progress page before routing %s exactly once', async input => {
  const pending = Promise.withResolvers<ImageElement[]>()
  const source = message('')
  const renderPage = vi.fn().mockResolvedValueOnce(images).mockReturnValueOnce(pending.promise)
  const onSelect = vi.fn()
  await startPaginatedEpisodeSelection(source, { pageCount: 2, episodes: [2, 20], sendPage, renderPage, onSelect })
  const route = vi.fn((e: Message) => expect(hasActiveEpisodeSelection(e)).toBe(false))
  const flip = message('下一页')
  const flipping = dispatch(flip, route)
  expect(renderPage).toHaveBeenCalledWith(2)
  await dispatch(message('第2页'), route)
  expect(renderPage).toHaveBeenCalledTimes(2)
  const nextRequest = message(input)
  await dispatch(nextRequest, route)
  expect(route).toHaveBeenCalledExactlyOnceWith(nextRequest)
  expect(hasActiveEpisodeSelection(source)).toBe(false)
  pending.resolve(images)
  await flipping
  expect(flip.reply).not.toHaveBeenCalled()
})

it('passes ordinary chat through, handles exact episode numbers and limits explicit invalid replies', async () => {
  const source = message('')
  const options = { pageCount: 2, episodes: [2, 20], sendPage, renderPage: vi.fn().mockResolvedValue(images), onSelect: vi.fn() }
  await startPaginatedEpisodeSelection(source, options)
  const route = vi.fn()
  const ordinary = message('今天天气不错，晚上看 Netflix.com')
  await dispatch(ordinary, route)
  expect(route).toHaveBeenCalledExactlyOnceWith(ordinary)
  const otherUser = message('第20集', true, 'bob')
  await dispatch(otherUser, route)
  expect(options.onSelect).not.toHaveBeenCalled()
  const selected = message('我想看第二十集谢谢')
  await dispatch(selected, route)
  expect(options.onSelect).toHaveBeenCalledExactlyOnceWith(20, selected)
  expect(hasActiveEpisodeSelection(source)).toBe(false)

  await startPaginatedEpisodeSelection(source, options)
  for (const input of ['第999集', '99', '第9页', 'page:0', '上一頁']) {
    const invalid = message(input)
    await dispatch(invalid, route)
    expect(invalid.reply).toHaveBeenCalledOnce()
  }
  expect(hasActiveEpisodeSelection(source)).toBe(false)
  expect(route).toHaveBeenCalledTimes(2)
  expect(parseEpisodePosterPageAction('第十二页')).toBe(12)
  expect(parseEpisodePosterPageAction('page:12')).toBe(12)
  expect(parseEpisodePosterPageAction('12')).toBeNull()
})

it('keeps a maximum of three rendered pages and cancels synchronously', async () => {
  const source = message('')
  const renderPage = vi.fn().mockResolvedValue(images)
  await startPaginatedEpisodeSelection(source, { pageCount: 4, episodes: [1], sendPage, renderPage, onSelect: vi.fn() })
  const route = vi.fn()
  for (const input of ['下一頁', '下页', 'page:4', '第2页', '第1页']) {
    await dispatch(message(input), route)
  }
  expect(renderPage.mock.calls).toEqual([[1], [2], [3], [4], [1]])
  const cancel = message('取消')
  await dispatch(cancel, route)
  expect(cancel.reply).toHaveBeenCalledExactlyOnceWith('已取消选集', { reply: true })
  expect(hasActiveEpisodeSelection(source)).toBe(false)
  expect(route).not.toHaveBeenCalled()
})

it('does not extend the deadline when paging and quotes and mentions on group timeout only', async () => {
  vi.useFakeTimers()
  const source = message('')
  const dm = message('', false, 'bob')
  const options = { pageCount: 2, episodes: [1], sendPage, renderPage: vi.fn().mockResolvedValue(images), onSelect: vi.fn() }
  await startPaginatedEpisodeSelection(source, options)
  await startPaginatedEpisodeSelection(dm, options)
  await vi.advanceTimersByTimeAsync(119_000)
  await dispatch(message('下一页'), vi.fn())
  await vi.advanceTimersByTimeAsync(1_000)
  expect(hasActiveEpisodeSelection(source)).toBe(false)
  expect(hasActiveEpisodeSelection(dm)).toBe(false)
  expect(source.reply).toHaveBeenLastCalledWith([
    { type: 'at', userId: 'alice' }, { type: 'text', text: '选集已超时，请重新发送链接' }
  ], { reply: true })
  expect(dm.reply).toHaveBeenLastCalledWith('选集已超时，请重新发送链接', { reply: false })
})

it('rejects collection summarization before querying a single work', async () => {
  await expect(resolveDouyinParsedPost('https://www.douyin.com/collection/42')).rejects.toThrow('请先发送链接选择具体单集')
  expect(state.fetchDouyinOneWork).not.toHaveBeenCalled()
})

it('renders the registered douyin/mix component through the real server render', async () => {
  const outputDir = await mkdtemp(path.join(tmpdir(), 'kkk-douyin-mix-'))
  try {
    await writeFile(path.join(outputDir, 'main.css'), 'body {}')
    const data = await buildDouyinMixPosterPage(normalizeDouyinMix(mixResponse([1, 2], 2))!, 1)
    const result = await reactServerRender({
      request: { templateType: 'douyin', templateName: 'mix', data },
      resourcePaths: { cssDir: outputDir, imageDir: outputDir },
      outputDir
    })
    expect(result.success, result.error).toBe(true)
    const html = await readFile(result.htmlPath, 'utf-8')
    expect(html).toContain('示例选集')
    expect(html).toContain('120')
  } finally {
    await rm(outputDir, { recursive: true, force: true })
  }
})
