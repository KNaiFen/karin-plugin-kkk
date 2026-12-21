import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import express from 'node-karin/express'
import YAML from 'node-karin/yaml'
import { expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ workspace: '', defaults: '' }))

vi.mock('node-karin', async importOriginal => ({
  ...await importOriginal<typeof import('node-karin')>(),
  watch: vi.fn()
}))

vi.mock('node-karin/root', () => ({
  get karinPathBase () { return state.workspace }
}))

vi.mock('@/root', () => ({
  Root: {
    pluginName: 'karin-plugin-kkk',
    get pluginPath () { return state.defaults }
  }
}))

vi.mock('../src/module/db', () => ({
  getDouyinDB: vi.fn(async () => ({})),
  getBilibiliDB: vi.fn(async () => ({}))
}))

it('migrates old YAML on disk and round trips complete GET payloads through PUT', async () => {
  state.workspace = mkdtempSync(path.join(tmpdir(), 'kkk-retired-config-'))
  state.defaults = fileURLToPath(new URL('..', import.meta.url))
  const userDir = path.join(state.workspace, 'karin-plugin-kkk', 'config')
  const fixtures = {
    app: {
      retired: { APIServer: true, APIServerPort: 4567, APIServerMount: false, qrLoginAddrType: 'external', qrLoginExternalAddr: 'old.example.test' },
      keep: { priority: 612, videoTool: false }
    },
    douyin: {
      retired: { tip: true, subCommentDepth: 3, realCommentCount: false, textMode: false },
      keep: {
        subCommentLimit: 8, sendContent: ['video'], videoInfoMode: 'text', displayContent: [],
        longTitleFullText: true, longTitleFullTextThreshold: 37, sendGraphicBgm: false
      }
    },
    bilibili: { retired: { tip: true }, keep: { realCommentCount: true } },
    kuaishou: { retired: { tip: true }, keep: { switch: false } },
    xiaohongshu: { retired: { tip: true }, keep: { switch: false } }
  }
  const app = express()
  const server = createServer(app)

  try {
    mkdirSync(userDir, { recursive: true })
    cpSync(path.join(state.defaults, 'config/default_config'), userDir, { recursive: true })
    for (const [name, { retired, keep }] of Object.entries(fixtures)) {
      const file = path.join(userDir, name + '.yaml')
      const doc = YAML.parseDocument(readFileSync(file, 'utf8'))
      if (name === 'douyin') doc.delete('nonVideo')
      for (const [key, value] of Object.entries({ ...retired, ...keep })) doc.set(key, value)
      writeFileSync(file, doc.toString())
    }

    const { getConfigModule, updateConfigModule } = await import('../src/module/server/api/config')
    app.use(express.json())
    app.get('/config/:module', getConfigModule)
    app.put('/config/:module', updateConfigModule)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('未分配 HTTP 测试端口')

    for (const [name, { retired, keep }] of Object.entries(fixtures)) {
      const url = 'http://127.0.0.1:' + address.port + '/config/' + name
      const get = await fetch(url)
      expect(get.status).toBe(200)
      const { data } = await get.json()
      const migrated = YAML.parse(readFileSync(path.join(userDir, name + '.yaml'), 'utf8'))
      for (const key of Object.keys(retired)) {
        expect(data).not.toHaveProperty(key)
        expect(migrated).not.toHaveProperty(key)
      }
      expect(data).toMatchObject(keep)
      if (name === 'douyin') {
        const nonVideo = {
          sendContent: ['info', 'media'], infoMode: 'image', displayContent: ['cover', 'title', 'author', 'stats'],
          longTitleFullText: false, longTitleFullTextThreshold: 25
        }
        expect(data.nonVideo).toEqual(nonVideo)
        expect(migrated).toMatchObject({ ...keep, nonVideo })
      }

      const put = await fetch(url, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data)
      })
      expect(put.status, await put.text()).toBe(200)
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
    rmSync(state.workspace, { recursive: true, force: true })
  }
})
