import type { Readable } from 'node:stream'

import type decode from 'heic-decode'
import { logger } from 'node-karin'

import { Config } from '@/module/utils/Config'
import { destroyUnusedResponseStream, executeSafeAxiosRequest } from '@/module/utils/OutboundRequest'
import { normalizeAxiosProxy } from '@/module/utils/RequestConfig'

const HEIC = /^(?:image\/)?hei[cf](?:-sequence)?(?:\s*;|$)/i
const NATIVE = /^(?:image\/)?(?:jpe?g|png|gif|webp|avif|bmp|svg\+xml)(?:\s*;|$)/i
const FORMAT_PARAMS = new Set(['fmt', 'format', 'image_format', 'file_format', 'type', 'image_type', 'mime', 'mime_type', 'content_type'])
const MAX_BYTES = 10 * 1024 * 1024
const MAX_PIXELS = 16_000_000
const MAX_ATTEMPTS = 3
const MAX_CONCURRENT = 2

type ImageCandidate = string | null | undefined
type ImageOptions = { output?: 'render' | 'onebot' }
type HeicImages = Awaited<ReturnType<typeof decode.all>> & {
  dispose: () => void
  [index: number]: { width: number, height: number, decode: Awaited<ReturnType<typeof decode.all>>[number]['decode'] }
}

let concurrent = 0
const waiting: Array<() => void> = []

const classifyImage = (value: string): 'heic' | 'native' | 'opaque' | 'invalid' => {
  if (value.startsWith('base64://')) return 'native'
  if (/^data:/i.test(value)) {
    const contentType = value.slice(5, value.indexOf(','))
    if (HEIC.test(contentType)) return 'heic'
    return NATIVE.test(contentType) && /;base64$/i.test(contentType) ? 'native' : 'invalid'
  }
  if (!URL.canParse(value)) return 'invalid'
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol)) return 'invalid'
  const formats = [...url.searchParams].filter(([key]) => FORMAT_PARAMS.has(key.toLowerCase())).map(([, value]) => value.trim())
  if (/\.hei[cf]$/i.test(url.pathname) || formats.some(format => HEIC.test(format))) return 'heic'
  if (/\.(?:jpe?g|png|gif|webp|avif|bmp|svg)$/i.test(url.pathname) || formats.some(format => NATIVE.test(format))) return 'native'
  if (/\.(?:mp4|webm|mov|m3u8)$/i.test(url.pathname) || formats.some(format => /^video\//i.test(format))) return 'invalid'
  return 'opaque'
}

export const isHeicImageUrl = (url: string): boolean => classifyImage(url) === 'heic'

export const pickChromiumImageUrl = (...candidates: ImageCandidate[]): string | undefined =>
  candidates.find(url => url && !url.startsWith('base64://') && ['native', 'opaque'].includes(classifyImage(url))) ?? undefined

export const getDouyinAvatarCandidates = (...avatars: Array<{
  url_list?: ImageCandidate[]
  urlList?: ImageCandidate[]
  url?: ImageCandidate
  uri?: string
} | null | undefined>): ImageCandidate[] => avatars.flatMap(avatar => {
  const candidates = [...avatar?.url_list ?? [], ...avatar?.urlList ?? [], avatar?.url].filter(Boolean)
  return candidates.length || !avatar?.uri ? candidates : [`https://p3-pc.douyinpic.com/aweme/1080x1080/${avatar.uri}`]
})

export const toDouyinOneBotImage = (url: string): string =>
  /^data:image\/[^,]+;base64,/i.test(url) ? `base64://${url.slice(url.indexOf(',') + 1)}` : url

const heicMagic = (data: Buffer): boolean => data.length >= 12 && data.toString('ascii', 4, 8) === 'ftyp' &&
  /^(?:hei[cx]|hev[cx]|mi[fs]1|msf1)$/.test(data.toString('ascii', 8, 12))

const readImage = async (url: string, knownHeic: boolean): Promise<Buffer | undefined> => {
  if (/^data:/i.test(url)) {
    if (!/^data:image\/[^,]+;base64,/i.test(url)) throw new Error('图片数据格式无效')
    const base64 = url.slice(url.indexOf(',') + 1)
    if (base64.length > Math.ceil(MAX_BYTES / 3) * 4) throw new Error('图片超过体积上限')
    const data = Buffer.from(base64, 'base64')
    if (data.length > MAX_BYTES) throw new Error('图片超过体积上限')
    return data
  }

  const { response } = await executeSafeAxiosRequest<Readable>({
    url,
    proxy: normalizeAxiosProxy(Config.request?.proxy),
    signal: AbortSignal.timeout(5000),
    headers: { Referer: 'https://www.douyin.com/' },
    responseType: 'stream',
    validateStatus: () => true
  }, { maxBytes: MAX_BYTES })
  const stream = response.data
  try {
    if (response.status !== 200) throw new Error(`图片请求返回 HTTP ${response.status}`)
    let heic = knownHeic || HEIC.test(String(response.headers['content-type']))
    if (heic && Number(response.headers['content-length']) > MAX_BYTES) throw new Error('图片超过体积上限')
    let size = 0
    const parts: Buffer[] = []
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > MAX_BYTES) throw new Error('图片超过体积上限')
      parts.push(chunk)
      if (!heic && size >= 12) {
        heic = heicMagic(parts.length === 1 ? chunk : Buffer.concat(parts, size))
        if (!heic) return
      }
    }
    return heic ? Buffer.concat(parts, size) : undefined
  } finally {
    destroyUnusedResponseStream(stream)
  }
}

export const resolveDouyinImageForRender = async (
  candidates: readonly ImageCandidate[], options: ImageOptions = {}
): Promise<string | undefined> => {
  const ordered = [...new Set(candidates.filter((url): url is string => Boolean(url)))]
    .map(url => ({ url, kind: classifyImage(url) }))
    .filter(({ url, kind }) => kind !== 'invalid' && (options.output === 'onebot' || !url.startsWith('base64://')))
  const ready = ordered.find(({ kind }) => kind === 'native')
  if (ready) return options.output === 'onebot' ? toDouyinOneBotImage(ready.url) : ready.url

  for (const { url, kind } of ordered.sort((a, b) => Number(a.kind === 'heic') - Number(b.kind === 'heic')).slice(0, MAX_ATTEMPTS)) {
    if (concurrent >= MAX_CONCURRENT) await new Promise<void>(resolve => waiting.push(resolve))
    else concurrent++
    try {
      const bytes = await readImage(url, kind === 'heic')
      if (!bytes) return url
      const [{ default: decodeHeic }, { default: jpeg }] = await Promise.all([import('heic-decode'), import('jpeg-js')])
      const images = await decodeHeic.all({ buffer: bytes }) as HeicImages
      try {
        const image = images[0]
        if (image.width * image.height > MAX_PIXELS) throw new Error('HEIC 图片超过像素上限')
        const decoded = await image.decode()
        const data = Buffer.from(jpeg.encode({ ...decoded, data: Buffer.from(decoded.data) }, 90).data).toString('base64')
        return options.output === 'onebot' ? `base64://${data}` : `data:image/jpeg;base64,${data}`
      } finally {
        images.dispose()
      }
    } catch (error) {
      logger.warn(`[抖音图片] 跳过不可用的图片：${error instanceof Error ? error.name : 'Error'}`)
    } finally {
      const next = waiting.shift()
      if (next) next()
      else concurrent--
    }
  }
}

export const processDouyinImageUrl = async (url: ImageCandidate, options?: ImageOptions): Promise<string | undefined> =>
  await resolveDouyinImageForRender([url], options)
