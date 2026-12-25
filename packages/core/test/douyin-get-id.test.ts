import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { extractDouyinLiveRoomId, getDouyinID, normalizeDouyinShortUrl, parseDouyinLongLink } from '../src/platform/douyin/getID'

const proxy = vi.hoisted(() => ({ switch: true, host: '127.0.0.1', port: 0, protocol: 'http' }))

vi.mock('@/module/utils/Config', () => ({
  Config: { request: { 'User-Agent': 'Test', proxy, timeout: 2000 } }
}))

vi.mock('node:dns/promises', () => ({
  default: { lookup: vi.fn(async () => [{ address: '1.1.1.1', family: 4 }]) }
}))

describe('Douyin link id helpers', () => {
  it('extracts live room id from direct live.douyin.com links', () => {
    expect(extractDouyinLiveRoomId('https://live.douyin.com/642667023283')).toBe('642667023283')
    expect(extractDouyinLiveRoomId('https://live.douyin.com/642667023283/')).toBe('642667023283')
    expect(extractDouyinLiveRoomId('https://live.douyin.com/642667023283?foo=bar')).toBe('642667023283')
  })

  it('parses direct live.douyin.com links as live room detail', () => {
    expect(parseDouyinLongLink('https://live.douyin.com/717267717594')).toEqual({
      type: 'live_room_detail',
      room_id: '717267717594'
    })
  })

  it('normalizes Douyin short links with glued share-code suffixes', () => {
    expect(normalizeDouyinShortUrl('https://v.douyin.com/NKQXSvMH7Eo/:1pm')).toBe('https://v.douyin.com/NKQXSvMH7Eo/')
    expect(normalizeDouyinShortUrl('https://v.douyin.com/QwtkPy9WwVY/y@G.Vy:5pm')).toBe('https://v.douyin.com/QwtkPy9WwVY/')
    expect(normalizeDouyinShortUrl('https://v.douyin.com/bQhUzzdqhFc:1pm')).toBe('https://v.douyin.com/bQhUzzdqhFc/')
    expect(normalizeDouyinShortUrl('http://v.douyin.com/share/')).toBe('http://v.douyin.com/share/')
    expect(normalizeDouyinShortUrl('https://v.douyin.com/Wdv0YPvpaYg')).toBe('https://v.douyin.com/Wdv0YPvpaYg')
    expect(normalizeDouyinShortUrl('https://www.douyin.com/video/123')).toBe('https://www.douyin.com/video/123')
  })

  it('parses webcast reflow live links with room id and sec uid', () => {
    expect(parseDouyinLongLink('https://webcast.amemv.com/douyin/webcast/reflow/7644877342036544302?sec_user_id=MS4wLjABAAAAnWAF5QzclZOdkMFbCm2_mFDrTsHjtKvhPW_Rlxz1UrCfEjqW1RnSap9f9yhyKTG7')).toEqual({
      type: 'live_room_detail',
      room_id: '7644877342036544302',
      sec_uid: 'MS4wLjABAAAAnWAF5QzclZOdkMFbCm2_mFDrTsHjtKvhPW_Rlxz1UrCfEjqW1RnSap9f9yhyKTG7',
      source: 'webcast_reflow'
    })
  })
})

describe('Douyin short links over HTTP', () => {
  const shortUrl = 'http://v.douyin.com/share/'
  const middleUrl = 'http://v.douyin.com/middle/'
  const requests: string[] = []
  let redirectTo: string
  let viaMiddle: boolean
  const server = createServer((req, res) => {
    const url = req.url ?? ''
    requests.push(url)
    if (url === shortUrl) {
      res.writeHead(302, {
        Location: viaMiddle ? '/middle/' : redirectTo,
        'Set-Cookie': ['ttwid=from-short; Path=/', 's_v_web_id=from-short; Path=/']
      }).end()
    } else if (url === middleUrl) {
      res.writeHead(302, { Location: redirectTo, 'Set-Cookie': 'ttwid=from-middle; Path=/' }).end()
    } else {
      res.writeHead(200, { 'Set-Cookie': 'landing=from-final; Path=/' }).end('ok')
    }
  })
  const event = {} as Parameters<typeof getDouyinID>[0]

  beforeAll(async () => {
    server.listen(0, proxy.host)
    await once(server, 'listening')
    proxy.port = (server.address() as AddressInfo).port
  })

  afterAll(async () => {
    const closed = once(server, 'close')
    server.close()
    await closed
  })

  beforeEach(() => {
    requests.length = 0
    viaMiddle = false
  })

  it('follows a 302 to a webcast live landing page and keeps the cookies', async () => {
    redirectTo = 'http://webcast.amemv.com/douyin/webcast/reflow/42?sec_user_id=author'
    await expect(getDouyinID(event, shortUrl, false)).resolves.toMatchObject({
      type: 'live_room_detail', room_id: '42', sec_uid: 'author', source: 'webcast_reflow',
      transientCookieHeader: 'ttwid=from-short; s_v_web_id=from-short; landing=from-final'
    })
    expect(requests).toEqual([shortUrl, redirectTo])
  })

  it('keeps cookies across all hops when the final Douyin page is a work', async () => {
    viaMiddle = true
    redirectTo = 'http://www.douyin.com/video/123'
    await expect(getDouyinID(event, shortUrl, false)).resolves.toMatchObject({
      type: 'one_work', aweme_id: '123', resolvedUrl: redirectTo,
      transientCookieHeader: 'ttwid=from-middle; s_v_web_id=from-short; landing=from-final'
    })
    expect(requests).toEqual([shortUrl, middleUrl, redirectTo])
  })

  it('normalizes glued short-link suffixes before requesting the Douyin redirect', async () => {
    redirectTo = 'http://www.douyin.com/note/7723107205554478079'
    await expect(getDouyinID(event, `${shortUrl}:1pm`, false)).resolves.toMatchObject({
      type: 'one_work',
      aweme_id: '7723107205554478079',
      resolvedUrl: redirectTo,
      typeHint: 'note'
    })
    expect(requests).toEqual([shortUrl, redirectTo])
  })

  it('blocks an initial URL outside the Douyin allowlist before issuing a request', async () => {
    await expect(getDouyinID(event, 'http://example.test/share/', false)).rejects.toThrow('白名单')
    expect(requests).toEqual([])
  })

  it.each(['http://127.0.0.1/video/123', 'http://example.test/video/123'])('does not request a disallowed redirect target: %s', async target => {
    redirectTo = target
    await expect(getDouyinID(event, shortUrl, false)).rejects.toThrow('白名单')
    expect(requests).toEqual([shortUrl])
  })
})
