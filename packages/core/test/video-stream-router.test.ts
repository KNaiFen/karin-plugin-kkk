import '../src/module/server/Register'

import { once } from 'node:events'
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'

import { app } from 'node-karin'
import type { Response } from 'node-karin/express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { Common } from '../src/module/utils'

const state = vi.hoisted(() => ({ pluginPath: '' }))

vi.mock('node-karin', async () => {
  const { default: express } = await import('node-karin/express')
  return {
    app: express(),
    createNotFoundResponse: (res: Response, message: string) => res.status(404).send(message),
    logger: { debug: vi.fn(), error: vi.fn() }
  }
})

vi.mock('../src/module/server/api', async () => {
  const { default: express } = await import('node-karin/express')
  return { apiRouter: express.Router() }
})

vi.mock('../src/module/utils', async () => {
  const { VideoPreviewStore } = await import('../src/module/utils/commonTools/videoPreviewState')
  const store = new VideoPreviewStore()
  return {
    Common: {
      getVideoPreview: store.get.bind(store),
      markVideoPreviewRemoved: store.markRemoved.bind(store),
      registerVideoPreview: store.register.bind(store)
    }
  }
})

vi.mock('../src/root', () => ({
  Root: { get pluginPath () { return state.pluginPath } }
}))

describe('video preview HTTP routes', () => {
  const bytes = Buffer.from(Array.from({ length: 100 }, (_, index) => index))
  const routes = ['/stream/[id]', '/video/[id]', '/video/[id]/events']
  let server: ReturnType<typeof app.listen> | undefined
  let baseUrl: string
  let filePath: string
  let token: string

  beforeAll(async () => {
    state.pluginPath = fs.mkdtempSync(path.join(os.tmpdir(), 'kkk-preview-'))
    filePath = path.join(state.pluginPath, 'demo.mp4')
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/kkk`
  })

  afterAll(async () => {
    if (server) {
      const closed = once(server, 'close')
      server.close()
      await closed
    }
    fs.rmSync(filePath, { force: true })
    fs.rmdirSync(state.pluginPath)
  })

  beforeEach(() => {
    fs.writeFileSync(filePath, bytes)
    token = Common.registerVideoPreview(filePath, true, 60_000).token
  })

  it.each([
    ['bytes=10-19', 10, 19, 10],
    ['bytes=90-', 90, 99, 10],
    ['bytes=-10', 90, 99, 10],
    ['bytes=90-999', 90, 99, 10],
    ['bytes=-999', 0, 99, 100]
  ])('serves a valid single range %s', async (range, start, end, contentLength) => {
    const res = await fetch(`${baseUrl}/stream/${token}`, { headers: { range } })

    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe(`bytes ${start}-${end}/100`)
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(res.headers.get('Content-Length')).toBe(String(contentLength))
    expect(res.headers.get('Content-Type')).toBe('video/mp4')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes.subarray(start, end + 1))
  })

  it.each([
    'bytes=abc-1',
    'bytes=1-abc',
    'bytes=-',
    'bytes=-0',
    'bytes=0-1,3-4',
    'bytes=100-',
    'bytes=20-10',
    'bytes=9007199254740992-',
    'items=0-1'
  ])('rejects an invalid or unsatisfiable range %s', async range => {
    const res = await fetch(`${baseUrl}/stream/${token}`, { headers: { range } })

    expect(res.status).toBe(416)
    expect(res.headers.get('Content-Range')).toBe('bytes */100')
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(await res.text()).toBe('Requested range not satisfiable')
  })

  it('rejects every range for an empty file', async () => {
    fs.writeFileSync(filePath, '')
    const res = await fetch(`${baseUrl}/stream/${token}`, { headers: { range: 'bytes=-1' } })

    expect(res.status).toBe(416)
    expect(res.headers.get('Content-Range')).toBe('bytes */0')
    expect(await res.text()).toBe('Requested range not satisfiable')
  })

  it('streams a full video through its token', async () => {
    const res = await fetch(`${baseUrl}/stream/${token}`)
    expect(res.status).toBe(200)
    expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes)
  })

  it.each(['demo.mp4', 'not-a-registered-token', 'missing-file'])('returns 404 from all routes for %s', async input => {
    let id = input
    if (input === 'missing-file') {
      fs.unlinkSync(filePath)
      id = token
    }
    for (const route of routes) {
      const res = await fetch(baseUrl + route.replace('[id]', id))
      expect(res.status).toBe(404)
      expect(await res.text()).not.toContain(state.pluginPath)
    }
  })

  it('renders only public fields and token URLs in the preview page', async () => {
    const res = await fetch(`${baseUrl}/video/${token}`)
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(html).toContain('demo.mp4')
    expect(html).toContain('download="demo.mp4"')
    expect(html).toContain(`/api/kkk/stream/${token}`)
    expect(html).toContain(`/api/kkk/video/${token}/events`)
    expect(html).not.toContain(filePath)
    expect(html).not.toContain(JSON.stringify(state.pluginPath).slice(1, -1))
    expect(html).not.toContain('"filePath"')
    expect(html).not.toContain('"resourcePaths"')
  })

  it('streams public status fields and closes the stream after the video is deleted', async () => {
    const res = await fetch(`${baseUrl}/video/${token}/events`)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('text/event-stream')
    const reader = res.body!.getReader()
    try {
      const initial = new TextDecoder().decode((await reader.read()).value)
      expect(initial).toContain('"filename":"demo.mp4"')
      expect(initial).toContain('"removed":false')
      expect(initial).not.toContain('"filePath"')
      expect(initial).not.toContain(JSON.stringify(state.pluginPath).slice(1, -1))

      fs.unlinkSync(filePath)
      const removed = new TextDecoder().decode((await reader.read()).value)
      expect(removed).toContain('"removed":true')
      expect((await reader.read()).done).toBe(true)
    } finally {
      await reader.cancel()
    }
  })
})
