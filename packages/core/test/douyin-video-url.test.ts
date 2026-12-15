import { describe, expect, it } from 'vitest'

import { getDouyinPlayableVideoUrl, getDouyinShareableVideoUrl, isDouyinWrappedVideoUrl, parseDouyinPlayUrl, resolveDouyinPlayableVideoUrls } from '../src/platform/douyin/workType'

describe('Douyin video url helpers', () => {
  it.each(['http://aweme.snssdk.com/aweme/v1/play', 'https://aweme.snssdk.com/aweme/v1/playwm/'])('extracts the allowed playback URL from a chat message: %s', endpoint => {
    const url = parseDouyinPlayUrl(`请解析 https://example.test/video ${endpoint}?video_id=clip%2D1&ratio=720p 谢谢`)
    expect(url?.href).toBe(`${endpoint}?video_id=clip%2D1&ratio=720p`)
    expect(url?.searchParams.get('video_id')).toBe('clip-1')
  })

  it.each([
    'http://127.0.0.1:8080/#https://aweme.snssdk.com/aweme/v1/play',
    'https://aweme.snssdk.com.example.test/aweme/v1/play',
    'https://aweme.snssdk.com/aweme/v1/player'
  ])('rejects a URL outside the Douyin playback endpoint: %s', url => {
    expect(parseDouyinPlayUrl(url)).toBeNull()
  })

  it('prefers direct playable urls when downloading', () => {
    const video = {
      play_addr_h264: {
        uri: 'v2700fgi0000d9363svog65pv4qlt2ug',
        url_list: ['https://example.com/direct.mp4']
      },
      play_addr: {
        uri: 'fallback-uri',
        url_list: ['https://example.com/fallback.mp4']
      }
    }

    expect(getDouyinPlayableVideoUrl(video)).toBe('https://example.com/direct.mp4')
  })

  it('prefers wrapped douyin urls when a real media uri exists', () => {
    const video = {
      play_addr_h264: {
        uri: 'v2700fgi0000d9363svog65pv4qlt2ug',
        url_list: ['https://example.com/direct.mp4']
      }
    }

    expect(getDouyinShareableVideoUrl(video)).toBe(
      'https://aweme.snssdk.com/aweme/v1/play/?video_id=v2700fgi0000d9363svog65pv4qlt2ug&ratio=1080p&line=0'
    )
  })

  it('falls back to direct playable urls when the media uri is polluted by a cdn url', () => {
    const video = {
      play_addr_h264: {
        uri: 'https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/test-video',
        url_list: ['https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/test-video?is_ssr=1&temp=1']
      }
    }

    expect(getDouyinShareableVideoUrl(video)).toBe(
      'https://sf11-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/test-video?is_ssr=1&temp=1'
    )
  })

  it.each(['play', 'playwm'])('unwraps %s urls whose video_id is already an absolute cdn url', (endpoint) => {
    const directUrl = 'https://sf6-cdn-tos.douyinstatic.com/obj/tos-cn-ve-2774/oA1uoDVLXAUIrBiszAxMNjNQBCWmwvfELEYBi3'
    const wrappedUrl = `https://aweme.snssdk.com/aweme/v1/${endpoint}/?video_id=${directUrl}&ratio=720p&line=0`
    const video = {
      play_addr: {
        uri: directUrl,
        url_list: [wrappedUrl]
      },
      bit_rate: [{
        play_addr: {
          url_list: [wrappedUrl]
        }
      }]
    }

    expect(getDouyinPlayableVideoUrl(video as any)).toBe(directUrl)
    expect(getDouyinShareableVideoUrl(video as any)).toBe(directUrl)
  })

  it('keeps signed CDN urls ahead of both play and playwm wrappers', () => {
    const playUrl = 'https://aweme.snssdk.com/aweme/v1/play/?video_id=video-id'
    const playwmUrl = 'https://aweme.snssdk.com/aweme/v1/playwm/?video_id=video-id'
    const directUrl = 'https://example.com/video.mp4'
    const urls = resolveDouyinPlayableVideoUrls({
      play_addr: { url_list: [playUrl, playwmUrl, directUrl] }
    })

    expect(urls).toEqual([directUrl, playUrl, playwmUrl])
    expect(isDouyinWrappedVideoUrl(playUrl)).toBe(true)
    expect(isDouyinWrappedVideoUrl(playwmUrl)).toBe(true)
  })

  it('prefers a synthesized play wrapper when only playwm urls and a stable media uri are available', () => {
    const video = {
      play_addr: {
        uri: 'v1e00fgi0000d7f5g1fog65jfn7cv8c0',
        url_list: [
          'https://aweme.snssdk.com/aweme/v1/playwm/?line=0&logo_name=aweme_diversion_search&ratio=720p&video_id=v1e00fgi0000d7f5g1fog65jfn7cv8c0'
        ]
      }
    }

    expect(resolveDouyinPlayableVideoUrls(video as any)[0]).toBe(
      'https://aweme.snssdk.com/aweme/v1/play/?video_id=v1e00fgi0000d7f5g1fog65jfn7cv8c0&ratio=1080p&line=0'
    )
    expect(getDouyinPlayableVideoUrl(video as any)).toBe(
      'https://aweme.snssdk.com/aweme/v1/play/?video_id=v1e00fgi0000d7f5g1fog65jfn7cv8c0&ratio=1080p&line=0'
    )
  })
})
