import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'node-karin/axios'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { downloadFile } from '@/module/utils/Base'
import { Network } from '@/module/utils/Network/Network'

const request = vi.hoisted(() => vi.fn())

vi.mock('node-karin/axios', async importOriginal => ({
  ...await importOriginal<typeof import('node-karin/axios')>(),
  default: {
    create: () => Object.assign(request, { interceptors: { response: { use: vi.fn() } } })
  }
}))

vi.mock('node-karin', () => ({
  default: {},
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: { request: {}, upload: {} }
}))
vi.mock('@/module/utils/Common', () => ({ Common: {} }))
vi.mock('@/module/utils/amagiClient', () => ({ amagiClient: {} }))
vi.mock('@/module/utils/FFmpeg', () => ({ compressVideo: vi.fn(), getMediaDuration: vi.fn() }))

let directory: string
let filepath: string

beforeEach(() => {
  vi.useFakeTimers()
  request.mockReset()
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kkk-downloader-stream-'))
  filepath = path.join(directory, 'video.mp4')
})

afterEach(() => {
  vi.useRealTimers()
  fs.rmSync(directory, { recursive: true, force: true })
})

const mockResponse = (data: Readable, bytes = 4096) => ({
  status: 200,
  headers: { 'content-length': String(bytes) },
  data
})

it('aborts a stalled response after receiving its first chunk and releases the shared download', async () => {
  const url = 'https://1.1.1.1/stalled.mp4'
  const firstChunk = Promise.withResolvers<void>()
  let delivered = false
  const body = new Readable({
    read () {
      if (delivered) return
      delivered = true
      this.push(Buffer.alloc(2048))
      firstChunk.resolve()
    }
  })
  request.mockResolvedValueOnce(mockResponse(body))
    .mockResolvedValueOnce(mockResponse(Readable.from([Buffer.alloc(4096)])))
  const opt = { filepath, maxRetries: 0 }

  const first = downloadFile(url, opt)
  const concurrent = downloadFile(url, opt)
  const failures = Promise.all([
    expect(first).rejects.toThrow('ABORT_ERR'),
    expect(concurrent).rejects.toThrow('ABORT_ERR')
  ])
  await firstChunk.promise
  expect(request).toHaveBeenCalledTimes(1)

  await vi.advanceTimersByTimeAsync(60_000)
  await failures
  expect(body.destroyed).toBe(true)

  await expect(downloadFile(url, opt)).resolves.toMatchObject({ filepath, totalBytes: 4096 })
  expect(request).toHaveBeenCalledTimes(2)
})

it.each([false, true])('keeps downloading while chunks arrive with throttling=%s', async enabled => {
  const reading = Promise.withResolvers<void>()
  const body = new Readable({ read: () => reading.resolve() })
  request.mockResolvedValueOnce(mockResponse(body, 8192))
  const download = new Network({
    url: 'https://1.1.1.1/steady.mp4',
    filepath,
    timeout: 300,
    maxRetries: 0,
    throttle: { enabled, maxSpeed: 10 * 1024 * 1024 }
  }).downloadStream(vi.fn())
  const complete = expect(download).resolves.toEqual({ filepath, totalBytes: 8192 })
  await reading.promise

  for (let i = 0; i < 4; i++) {
    await vi.advanceTimersByTimeAsync(150)
    body.push(Buffer.alloc(2048))
  }
  body.push(null)
  await complete
  expect(fs.statSync(filepath).size).toBe(8192)
})

it('destroys the body in an Axios 416 rejection without accepting a truncated partial file', async () => {
  const body = new Readable({
    read () {},
    destroy (_error, callback) {
      callback(new Error('rejected stream closed'))
    }
  })
  fs.writeFileSync(filepath, Buffer.alloc(512 * 1024))
  request.mockImplementationOnce(async (config: InternalAxiosRequestConfig) => {
    const response = { status: 416, statusText: '', headers: new AxiosHeaders(), config, data: body }
    if (config.validateStatus?.(416)) return response
    throw new AxiosError('Range Not Satisfiable', 'ERR_BAD_REQUEST', config, undefined, response)
  })

  await expect(new Network({
    url: 'https://1.1.1.1/range.mp4',
    filepath,
    maxRetries: 0
  }).downloadStream(vi.fn())).rejects.toThrow('HTTP 416')
  expect(body.destroyed).toBe(true)
})
