import fs from 'node:fs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'

import axios, { type AxiosRequestConfig } from 'node-karin/axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  dir: '',
  throttle: false,
  segmentOpenError: undefined as NodeJS.ErrnoException | undefined
}))

vi.mock('node-karin', () => ({
  default: {},
  logger: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  Message: class {}
}))
vi.mock('@/module/utils/Config', () => ({
  Config: {
    request: {},
    upload: { get downloadThrottle () { return state.throttle } }
  }
}))
vi.mock('@/module/utils/Common', () => ({
  Common: { get tempDri () { return { video: state.dir + sep, cache: { media: state.dir } } } }
}))
vi.mock('@/module/utils/amagiClient', () => ({ amagiClient: {} }))
vi.mock('@/module/utils/OutboundRequest', async importOriginal => ({
  ...await importOriginal<typeof import('@/module/utils/OutboundRequest')>(),
  // 用同一个 HTTP 请求实现访问回环夹具；生产出站策略保持不变。
  executeSafeAxiosRequest: async (config: AxiosRequestConfig, options?: { requester?: typeof axios.request }) => ({
    response: await (options?.requester ?? axios.request)({ ...config, maxRedirects: 0, validateStatus: () => true })
  })
}))
vi.mock('node:fs/promises', async importOriginal => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...real,
    open: async (...args: Parameters<typeof real.open>) => {
      if (state.segmentOpenError) throw state.segmentOpenError
      return await real.open(...args)
    }
  }
})

import { downloadFile } from '@/module/utils/Base'
import { orderBilibiliCdnCandidates } from '@/platform/bilibili/cdn'

const MB = 1024 * 1024
const content = Buffer.alloc(4 * MB + 137).map((_, offset) => (offset + (offset >>> 12) * 37) % 251)
const sampleRange = 'bytes=0-32767'
const releases: Array<() => Promise<void>> = []

const localhost = async (serve: (req: IncomingMessage, res: ServerResponse) => void): Promise<string> => {
  const server = createServer(serve)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  releases.push(async () => {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('未分配回环端口')
  return `http://127.0.0.1:${address.port}`
}

const sendBytes = (req: IncomingMessage, res: ServerResponse) => {
  const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '')
  if (!match) {
    res.writeHead(200, { 'Content-Length': content.length }).end(content)
    return
  }
  const start = Number(match[1])
  const end = Math.min(Number(match[2]), content.length - 1)
  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${content.length}`,
    'Content-Length': end - start + 1
  }).end(content.subarray(start, end + 1))
}

const download = async (url: string, title = 'out.mp4', backupUrls?: string[]) =>
  await downloadFile(url, {
    title,
    backupUrls,
    maxRetries: 2,
    bilibiliCdn: true,
    cacheIdentity: { scope: 'media', key: title.replace('.mp4', '-media') }
  })

beforeEach(async () => {
  state.dir = await mkdtemp(join(tmpdir(), 'kkk-cdn-test-'))
  state.throttle = false
  state.segmentOpenError = undefined
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(releases.splice(0).map(release => release()))
  await rm(state.dir, { force: true, recursive: true })
})

describe('B 站 CDN 下载与共享缓存', () => {
  it('逐字节合并分段与短尾段，在原子发布前合并并发下载请求', async () => {
    let releaseTail!: () => void
    const untilTail = new Promise<void>(resolve => { releaseTail = resolve })
    const requests: string[] = []
    const url = await localhost((req, res) => {
      requests.push(req.headers.range ?? 'full')
      if (req.headers.range === 'bytes=4194304-4194440') {
        void untilTail.then(() => sendBytes(req, res))
      } else sendBytes(req, res)
    })
    const first = download(`${url}/source.mp4`)
    await vi.waitFor(() => expect(requests).toContain('bytes=4194304-4194440'))
    const concurrent = downloadFile(`${url}/mirror.mp4`, {
      title: 'other.mp4',
      bilibiliCdn: true,
      cacheIdentity: { scope: 'media', key: 'out-media' }
    })
    const before = await readdir(state.dir)
    releaseTail()
    const results = await Promise.all([first, concurrent])
    expect(before).toEqual([expect.stringMatching(/^out-media\.mp4\.part-/)])
    for (const result of results) expect((await readFile(result.filepath)).equals(content)).toBe(true)
    expect(requests[0]).toBe(sampleRange)
    expect(requests).toHaveLength(6)
    expect(await readdir(state.dir)).toEqual(['other.mp4', 'out-media.mp4', 'out.mp4'])
  })

  it.each(['bad-range', 'stall'])('分段 %s 后取消在途请求、关闭并清理文件，再降级为完整单连接', async (failure) => {
    const requests: string[] = []
    let canceled = false
    let partExistedAtFallback: boolean | undefined
    const url = await localhost((req, res) => {
      const range = req.headers.range ?? 'full'
      requests.push(range)
      if (range === 'full') {
        partExistedAtFallback = fs.readdirSync(state.dir).some(file => file.includes('.part-'))
        sendBytes(req, res)
      } else if (range === 'bytes=0-1048575') {
        if (failure === 'bad-range') {
          res.writeHead(206, { 'Content-Range': `bytes 1-1048575/${content.length}` }).end('incorrect range')
        } else {
          res.writeHead(206, { 'Content-Range': `bytes 0-1048575/${content.length}` }).write(content.subarray(0, 100))
          res.on('close', () => { canceled = !res.writableEnded })
        }
      } else sendBytes(req, res)
    })
    const result = await download(`${url}/failure.mp4`)
    if (failure === 'stall') await vi.waitFor(() => expect(canceled).toBe(true))
    expect(partExistedAtFallback).toBe(false)
    expect(requests.filter(range => range === 'full')).toHaveLength(1)
    expect((await readFile(result.filepath)).equals(content)).toBe(true)
  }, 16_000)

  it.each([403, 412, 429])('HTTP %i 拒绝只访问一次，然后外层换线', async status => {
    const requests: string[] = []
    const url = await localhost((req, res) => {
      requests.push(req.url ?? '')
      if (req.url === '/refused.mp4') res.writeHead(status).end()
      else sendBytes(req, res)
    })
    const result = await download(`${url}/refused.mp4`, 'out.mp4', [`${url}/mirror.mp4`])
    expect(requests.filter(path => path === '/refused.mp4')).toHaveLength(1)
    expect((await readFile(result.filepath)).equals(content)).toBe(true)
  })

  it('已关闭分段时，单连接收到 HTTP 429 也直接换线', async () => {
    const requests: string[] = []
    const url = await localhost((req, res) => {
      requests.push(req.url ?? '')
      if (!req.headers.range && req.url === '/limited.mp4') res.writeHead(429).end()
      else sendBytes(req, res)
    })
    const primary = `${url}/limited.mp4`
    await orderBilibiliCdnCandidates([primary], { proxy: false }, false)
    state.throttle = true
    requests.length = 0
    const result = await download(primary, 'out.mp4', [`${url}/mirror.mp4`])
    expect(requests).toEqual(['/limited.mp4', '/mirror.mp4'])
    expect((await readFile(result.filepath)).equals(content)).toBe(true)
  })

  it.each([['ENOSPC', false], ['EACCES', true]] as const)('%s 原样终止，不重试、降级或换线', async (code, throttled) => {
    state.throttle = throttled
    const error = Object.assign(new Error(code), { code })
    if (throttled) vi.spyOn(fs, 'createWriteStream').mockImplementationOnce(() => { throw error })
    else state.segmentOpenError = error
    const requests: string[] = []
    const url = await localhost((req, res) => {
      requests.push(`${req.url}:${req.headers.range ?? 'full'}`)
      sendBytes(req, res)
    })
    const primary = `${url}/primary.mp4`
    await orderBilibiliCdnCandidates([primary], { proxy: false }, false)
    requests.length = 0
    const promise = download(primary, 'out.mp4', [`${url}/mirror.mp4`])
    await expect(promise).rejects.toBe(error)
    expect(requests).toEqual([`/primary.mp4:${throttled ? 'full' : 'bytes=0-0'}`])
    expect(await readdir(state.dir)).toEqual([])
  })

  it('测速和分段共享全局四个连接配额', async () => {
    let open = 0
    let max = 0
    const server = async () => await localhost((req, res) => {
      max = Math.max(max, ++open)
      res.on('finish', () => open--)
      setTimeout(() => sendBytes(req, res), 35)
    })
    const a = await server()
    const b = await server()
    const files = await Promise.all([download(`${a}/first.mp4`, 'a.mp4'), download(`${b}/second.mp4`, 'b.mp4')])
    expect(max).toBe(4)
    for (const file of files) expect((await readFile(file.filepath)).equals(content)).toBe(true)
  })

  it('开启限速时只请求单连接，不做分段', async () => {
    state.throttle = true
    const ranges: Array<string | undefined> = []
    const url = await localhost((req, res) => {
      ranges.push(req.headers.range)
      sendBytes(req, res)
    })
    const result = await download(`${url}/file.mp4`)
    expect(ranges).toEqual([undefined])
    expect((await readFile(result.filepath)).equals(content)).toBe(true)
  })

  it('按代理路线和有效请求头隔离测速缓存', async () => {
    const direct: string[] = []
    const proxied: string[] = []
    const host = await localhost((req, res) => {
      direct.push(req.url ?? '')
      sendBytes(req, res)
    })
    const proxy = new URL(await localhost((req, res) => {
      proxied.push(req.url ?? '')
      sendBytes(req, res)
    }))
    const route = { host: proxy.hostname, port: Number(proxy.port), protocol: 'http' }
    const target = `${host}/video.mp4`
    await orderBilibiliCdnCandidates([target], { proxy: false, headers: { Cookie: 'a' } }, false)
    await orderBilibiliCdnCandidates([target], { proxy: false, headers: { cookie: 'a' } }, false)
    await orderBilibiliCdnCandidates([target], { proxy: route, headers: { Cookie: 'a' } }, false)
    await orderBilibiliCdnCandidates([target], { proxy: route, headers: { Cookie: 'a' } }, false)
    await orderBilibiliCdnCandidates([target], { proxy: false, headers: { Cookie: 'b' } }, false)
    expect(direct).toEqual(['/video.mp4', '/video.mp4'])
    expect(proxied).toEqual([target])
  })
})
