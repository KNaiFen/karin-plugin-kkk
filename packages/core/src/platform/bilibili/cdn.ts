import { createHash } from 'node:crypto'
import { type Readable } from 'node:stream'
import { finished } from 'node:stream/promises'

import type { AxiosRequestConfig } from 'node-karin/axios'

import { BASE_HEADERS } from '@/module/utils/Network/constants'
import { isDownloadHttpRefusal } from '@/module/utils/Network/helpers'
import { destroyUnusedResponseStream, executeSafeAxiosRequest } from '@/module/utils/OutboundRequest'

import { isBilibiliLowPriorityCdnUrl } from './cdnSelector'

type CdnRequestOptions = Pick<AxiosRequestConfig, 'httpAgent' | 'httpsAgent' | 'proxy' | 'headers'>
type CdnSample = { speed: number, totalBytes?: number, refusedStatus?: number }
export type BilibiliCdnCandidate = { url: string, sample?: CdnSample }

const CONNECTION_LIMIT = 4
const SAMPLE_BYTES = 32 * 1024
const SAMPLE_TIMEOUT = 3000
const SAMPLE_LIMIT = 3
const HEALTH_TTL = 120_000
const HEALTH_LIMIT = 128
const health = new Map<string, { measuredAt: number, speed: number }>()
const agentIds = new WeakMap<object, number>()
let nextAgentId = 0
let connections = 0
const waiting: Array<() => void> = []
const rangeHeaders = (headers: CdnRequestOptions['headers']): Record<string, string> => ({
  ...Object.fromEntries(Object.entries({ ...BASE_HEADERS, ...headers })
    .map(([key, value]) => [key.toLowerCase(), String(value)])),
  'accept-encoding': 'identity'
})

export const withBilibiliCdnConnection = async <T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> => {
  signal.throwIfAborted()
  if (connections >= CONNECTION_LIMIT) {
    await new Promise<void>((resolve, reject) => {
      const take = () => {
        signal.removeEventListener('abort', cancel)
        resolve()
      }
      const cancel = () => {
        waiting.splice(waiting.indexOf(take), 1)
        reject(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
      waiting.push(take)
    })
  } else {
    connections++
  }

  try {
    signal.throwIfAborted()
    return await run()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else connections--
  }
}

export const bilibiliCdnRefusal = (status: number): Error =>
  Object.assign(new Error(`B 站 CDN 拒绝下载: HTTP ${status}`), { response: { status } })

export const readBilibiliCdnRange = async (
  url: string, options: CdnRequestOptions, start: number, end: number, signal: AbortSignal, onChunk?: () => void
): Promise<{ data: Buffer, totalBytes: number } | undefined> => {
  const { response } = await executeSafeAxiosRequest<Readable>({
    ...options,
    url,
    proxy: options.proxy ?? false,
    headers: { ...rangeHeaders(options.headers), range: `bytes=${start}-${end}` },
    signal,
    responseType: 'stream',
    validateStatus: () => true
  })
  const stream = response.data
  try {
    if (isDownloadHttpRefusal(response.status)) throw bilibiliCdnRefusal(response.status)
    if (response.status !== 206) return

    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(String(response.headers['content-range']))
    const totalBytes = Number(range?.[3])
    const actualEnd = Math.min(end, totalBytes - 1)
    if (!Number.isSafeInteger(totalBytes) || totalBytes <= start || Number(range?.[1]) !== start || Number(range?.[2]) !== actualEnd) {
      throw new Error('B 站 CDN 响应的 Content-Range 与请求不匹配')
    }

    const expected = actualEnd - start + 1
    const data = Buffer.allocUnsafe(expected)
    let size = 0
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      onChunk?.()
      if (size + chunk.length > expected) throw new Error('B 站 CDN 分段长度超出请求范围')
      size += chunk.copy(data, size)
    }
    if (size !== expected) throw new Error('B 站 CDN 分段未收完整')
    return { data, totalBytes }
  } finally {
    if (!stream.readableEnded) {
      const closed = finished(stream).catch(() => {})
      destroyUnusedResponseStream(stream)
      await closed
    }
  }
}

const sampleCdn = async (url: string, options: CdnRequestOptions): Promise<CdnSample> => {
  const signal = AbortSignal.timeout(SAMPLE_TIMEOUT)
  try {
    const request = withBilibiliCdnConnection(signal, async () => {
      const start = performance.now()
      const sample = await readBilibiliCdnRange(url, options, 0, SAMPLE_BYTES - 1, signal)
      return sample
        ? { speed: sample.data.length / Math.max(1, performance.now() - start), totalBytes: sample.totalBytes }
        : { speed: 0 }
    })
    // DNS 校验也计入这轮测速。实际请求结束前仍占用连接配额。
    return await Promise.race([request, new Promise<CdnSample>(resolve => {
      signal.addEventListener('abort', () => resolve({ speed: 0 }), { once: true })
    })])
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    return { speed: 0, refusedStatus: status }
  }
}

const identifyAgent = (agent: unknown): number => {
  if (!agent || typeof agent !== 'object') return 0
  if (!agentIds.has(agent)) agentIds.set(agent, ++nextAgentId)
  return agentIds.get(agent)!
}

export const orderBilibiliCdnCandidates = async (
  urls: string[], options: CdnRequestOptions, throttled: boolean
): Promise<BilibiliCdnCandidate[]> => {
  const normal = urls.filter(url => !isBilibiliLowPriorityCdnUrl(url))
  const pcdn = urls.filter(isBilibiliLowPriorityCdnUrl)
  const candidates = [...normal, ...pcdn].map(url => ({ url }) as BilibiliCdnCandidate)
  if (throttled && candidates.length === 1) return candidates

  const route = createHash('sha256').update(JSON.stringify([
    Object.entries(rangeHeaders(options.headers)).sort(),
    options.proxy || false,
    identifyAgent(options.httpAgent),
    identifyAgent(options.httpsAgent)
  ])).digest('hex')
  const hostKey = (url: string) => URL.canParse(url) ? `${route}:${new URL(url).origin}` : `${route}:${url}`
  const scores = new Map<string, number>()
  let remaining = SAMPLE_LIMIT

  await Promise.all(candidates.slice(0, normal.length || candidates.length).map(async candidate => {
    const key = hostKey(candidate.url)
    const cached = health.get(key)
    if (cached && Date.now() - cached.measuredAt < HEALTH_TTL) {
      scores.set(candidate.url, cached.speed)
    } else if (remaining > 0) {
      remaining--
      const sample = await sampleCdn(candidate.url, options)
      candidate.sample = sample
      scores.set(candidate.url, sample.speed)
      health.delete(key)
      health.set(key, { measuredAt: Date.now(), speed: sample.speed })
      if (health.size > HEALTH_LIMIT) health.delete(health.keys().next().value!)
    }
  }))

  return candidates.sort((a, b) => Number(isBilibiliLowPriorityCdnUrl(a.url)) - Number(isBilibiliLowPriorityCdnUrl(b.url)) ||
    (scores.get(b.url) ?? 0) - (scores.get(a.url) ?? 0))
}
