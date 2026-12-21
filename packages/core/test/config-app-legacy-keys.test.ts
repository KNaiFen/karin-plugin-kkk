import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import express from 'node-karin/express'
import YAML from 'node-karin/yaml'
import { expect, it, vi } from 'vitest'

import { buildMigratedDouyinSections, LEGACY_DOUYIN_RETIRED_KEYS } from '../src/types/config/douyin'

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

it('migrates old YAML on disk (including legacy Douyin flat and nonVideo keys) and round trips GET payloads through PUT', async () => {
  state.workspace = mkdtempSync(path.join(tmpdir(), 'kkk-retired-config-'))
  state.defaults = fileURLToPath(new URL('..', import.meta.url))
  const userDir = path.join(state.workspace, 'karin-plugin-kkk', 'config')
  const fixtures = {
    app: {
      retired: { APIServer: true, APIServerPort: 4567, APIServerMount: false, qrLoginAddrType: 'external', qrLoginExternalAddr: 'old.example.test' },
      keep: { priority: 612, videoTool: false }
    },
    douyin: {
      retired: {
        tip: true,
        subCommentDepth: 3,
        realCommentCount: false,
        textMode: false,
        sendContent: ['video'],
        videoInfoMode: 'text',
        displayContent: [],
        longTitleFullText: true,
        longTitleFullTextThreshold: 37,
        videoQuality: '1080p',
        maxAutoVideoSize: 88,
        burnDanmaku: true,
        danmakuArea: 0.75,
        danmakuFontSize: 'large',
        danmakuOpacity: 60,
        verticalMode: 'standard',
        videoCodec: 'h264',
        sendGraphicBgm: false,
        liveImageMergeMode: 'independent',
        liveQuality: 'HD1',
        liveRecordSeconds: 25,
        numcomment: 9,
        subCommentLimit: 8,
        commentImageCollection: false,
        pushvideoQuality: '4k',
        nonVideo: {
          sendContent: ['info', 'media'],
          infoMode: 'text',
          displayContent: ['title', 'author'],
          longTitleFullText: true,
          longTitleFullTextThreshold: 33
        }
      },
      keep: { shareCommandParse: true }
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
      if (name === 'douyin') {
        for (const key of ['video', 'gallery', 'article', 'live', 'mix', 'music', 'user', 'comment']) {
          doc.delete(key)
        }
      }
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
        for (const legacyKey of LEGACY_DOUYIN_RETIRED_KEYS) {
          expect(migrated).not.toHaveProperty(legacyKey)
        }
        expect(data.video).toEqual({
          sendContent: ['video'],
          infoMode: 'text',
          textFields: [],
          longTitleFullText: true,
          longTitleThreshold: 37,
          quality: '1080p',
          maxAutoSize: 88,
          danmaku: {
            burn: true,
            area: 0.75,
            fontSize: 'large',
            opacity: 60,
            verticalMode: 'standard',
            codec: 'h264'
          }
        })
        expect(data.gallery).toEqual({
          sendContent: ['info', 'images'],
          infoMode: 'text',
          textFields: ['title', 'author'],
          longTitleFullText: true,
          longTitleThreshold: 33,
          liveImageMergeMode: 'independent'
        })
        expect(data.article).toEqual({
          sendContent: ['content', 'images'],
          infoMode: 'text',
          textFields: ['title', 'author']
        })
        expect(data.live).toEqual({
          sendContent: ['info'],
          quality: 'HD1',
          recordSeconds: 25
        })
        expect(data.mix).toEqual({ mode: 'select' })
        expect(data.music).toEqual({ sendContent: ['info', 'audio'] })
        expect(data.user).toEqual({ enable: true })
        expect(data.textForward).toEqual({ maxImages: 3, maxChars: 300 })
        expect(data.comment).toEqual({ limit: 9, subLimit: 8, collectImages: false })
        expect(migrated.video).toEqual(data.video)
        expect(migrated.gallery).toEqual(data.gallery)
        expect(migrated.article).toEqual(data.article)
        expect(migrated.live).toEqual(data.live)
        expect(migrated.comment).toEqual(data.comment)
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

it('preserves explicit empty nonVideo intent and pre-4.0.66 flat YAML migration', () => {
  const emptyNonVideo = buildMigratedDouyinSections({
    sendContent: ['video'],
    nonVideo: { sendContent: [], infoMode: 'image', displayContent: [] }
  })
  expect(emptyNonVideo.gallery?.sendContent).toEqual([])
  expect(emptyNonVideo.article?.sendContent).toEqual([])
  expect(emptyNonVideo.live?.sendContent).toEqual([])
  expect(emptyNonVideo.mix).toEqual({ mode: 'off' })
  expect(emptyNonVideo.music).toEqual({ sendContent: [] })
  expect(emptyNonVideo.user).toEqual({ enable: false })

  const pre4066 = buildMigratedDouyinSections({
    sendContent: ['video'],
    sendGraphicBgm: false,
    videoInfoMode: 'text'
  })
  expect(pre4066.video?.sendContent).toEqual(['video'])
  expect(pre4066.gallery?.sendContent).toEqual(['images'])
  expect(pre4066.article?.sendContent).toEqual(['content', 'images'])
})
