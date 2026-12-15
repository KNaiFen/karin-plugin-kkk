import { Readable } from 'node:stream'

import jpeg from 'jpeg-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { douyinHeicBytes, douyinHeicDataUrl } from './fixtures/douyin-heic'

const runtime = vi.hoisted(() => ({ request: vi.fn(), warn: vi.fn() }))

vi.mock('node-karin', () => ({ logger: { warn: runtime.warn } }))
vi.mock('@/module/utils/Config', () => ({ Config: { request: {} } }))
vi.mock('@/module/utils/OutboundRequest', async importOriginal => ({
  ...await importOriginal<typeof import('@/module/utils/OutboundRequest')>(),
  executeSafeAxiosRequest: runtime.request
}))

import { normalizeDouyinArticleContent, resolveDouyinArticleForRender } from '@/platform/douyin/articleContent'
import { isHeicImageUrl, pickChromiumImageUrl, processDouyinImageUrl, resolveDouyinImageForRender } from '@/platform/douyin/image'
import { resolveDouyinLongTextWorkData } from '@/platform/douyin/longTextCard'
import { getWorkCoverUrl, getWorkTypeInfo } from '@/platform/douyin/workType'

const jpg = 'https://image.example.test/avatar.jpg'
const heic = 'https://image.example.test/avatar.HEIF'
const opaque = 'https://image.example.test/artwork'
const jpegData = /^data:image\/jpeg;base64,/

const respond = (contentType: string, body = douyinHeicBytes, length = body.length) =>
  ({ response: { status: 200, headers: { 'content-type': contentType, 'content-length': length }, data: Readable.from([body]) } })

beforeEach(() => {
  runtime.request.mockReset()
  runtime.warn.mockClear()
})

describe('抖音 HEIC 图片', () => {
  it.each([
    heic,
    'https://image.example.test/opaque?IMAGE_FORMAT=heic',
    'https://image.example.test/opaque?content_type=image%2Fheif',
    'https://image.example.test/opaque?mime_type=image%2Fheic%3Bsome%3Dvalue',
    douyinHeicDataUrl.slice(0, 23)
  ])('识别 HEIC 和 HEIF 标记：%.50s', url => {
    expect(isHeicImageUrl(url)).toBe(true)
  })

  it('混合候选优先原生图片，静态判断不发 HTTP 请求', async () => {
    expect(pickChromiumImageUrl(heic, jpg, 'https://image.example.test/2.webp')).toBe(jpg)
    expect(pickChromiumImageUrl(heic)).toBeUndefined()
    await expect(resolveDouyinImageForRender([heic, jpg])).resolves.toBe(jpg)
    expect(runtime.request).not.toHaveBeenCalled()
  })

  it.each(['image/heic; charset=binary', 'application/octet-stream'])('通过 %s 或魔数识别不透明地址并真实解码', async contentType => {
    runtime.request.mockResolvedValueOnce(respond(contentType))
    const output = await processDouyinImageUrl(opaque)
    expect(output).toMatch(jpegData)
    expect(jpeg.decode(Buffer.from(output!.replace(jpegData, ''), 'base64'))).toMatchObject({ width: 16, height: 16 })
    expect(runtime.request).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ url: opaque, proxy: false }), {
      maxBytes: 10 * 1024 * 1024
    })
  })

  it('纯 HEIC 从 data URL 本地解码，分别输出 Chromium 和 OneBot 格式', async () => {
    const rendered = await processDouyinImageUrl(douyinHeicDataUrl)
    const onebot = await processDouyinImageUrl(douyinHeicDataUrl, { output: 'onebot' })
    expect(rendered).toMatch(jpegData)
    expect(onebot).toBe(rendered!.replace(jpegData, 'base64://'))
    expect(runtime.request).not.toHaveBeenCalled()
  })

  it('体积超限与解码失败的候选跳过，最多尝试三个', async () => {
    runtime.request.mockResolvedValueOnce(respond('image/heic', Buffer.alloc(0), 10 * 1024 * 1024 + 1))
      .mockResolvedValueOnce(respond('image/heic', Buffer.from('broken')))
      .mockResolvedValueOnce(respond('image/heic'))
    await expect(resolveDouyinImageForRender([heic, heic + '?v=2', heic + '?v=3', heic + '?v=4'])).resolves.toMatch(jpegData)
    expect(runtime.request).toHaveBeenCalledTimes(3)
    expect(runtime.warn).toHaveBeenCalledTimes(2)
  })

  it('长文卡与作品封面使用转换结果，文章正文保留键并跳过坏图', async () => {
    const work = {
      aweme_type: 68, images: [{ url_list: [douyinHeicDataUrl] }],
      desc: '长文标题', author: { avatar_thumb: { url_list: [douyinHeicDataUrl] } }
    }
    await expect(getWorkCoverUrl(getWorkTypeInfo(work), work)).resolves.toMatch(jpegData)
    const longText = await resolveDouyinLongTextWorkData(work, { createTime: '昨天' })
    expect(longText.image_url).toMatch(jpegData)
    expect(longText.author.avatar).toMatch(jpegData)

    const key = 'https://image.example.test/original.heic'
    const badUrl = 'https://image.example.test/bad.heic'
    const article = normalizeDouyinArticleContent({ desc: '正文' })
    const rendered = await resolveDouyinArticleForRender({
      ...article,
      markdownOrText: `正文 ![正常](${key}) ![坏图](${badUrl} width=10)`,
      images: [
        { high_image_url: douyinHeicDataUrl, origin_image_url: douyinHeicDataUrl, markdown_url: key, ai_high_image_url: '' },
        { high_image_url: 'data:image/heic;base64,YmFk', origin_image_url: '', markdown_url: badUrl, ai_high_image_url: '' }
      ]
    })
    expect(rendered.images).toEqual([expect.objectContaining({ markdown_url: key, high_image_url: expect.stringMatching(jpegData) })])
    expect(rendered.coverUrl).toBe(rendered.images[0].high_image_url)
    expect(rendered.markdownOrText).toContain(key)
    expect(rendered.markdownOrText).not.toContain(badUrl)
  })
})
