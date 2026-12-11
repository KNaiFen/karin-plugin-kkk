import { logger, type Message } from 'node-karin'

import {
  Base,
  baseHeaders,
  createPlainVideoTitleContext,
  downloadVideo,
  type PlainVideoTitleContext } from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { Config } from '@/module/utils/Config'

import { dispatchExternalPostImages, dispatchExternalPostInfo } from '../externalPostDispatch'
import { buildParsedPostVideoDownloadEntries } from '../parsedPostAdapters'
import type { ZhihuIdData } from './types'

type ZhihuCookieConfig = typeof Config.cookies & { zhihu?: string }

const getZhihuCookie = (): string => {
  return ((Config.cookies as ZhihuCookieConfig).zhihu ?? '').trim()
}

export class Zhihu extends Base {
  e: Message
  data: ZhihuIdData
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, data: ZhihuIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.data = data
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, '知乎')
    this.headers = {
      ...baseHeaders,
      Cookie: getZhihuCookie(),
      Referer: 'https://www.zhihu.com/'
    }
  }

  async ZhihuHandler (): Promise<boolean | undefined> {
    Config.app.parseTip && await this.e.reply('检测到知乎链接，开始解析')

    const { parsedPost: post } = await resolveParsedPostWithCache({
      platform: 'zhihu',
      url: this.data.url
    })
    const sendContent = Config.zhihu?.sendContent ?? ['info', 'image', 'video']
    const infoCardSent = await dispatchExternalPostInfo(this.e, post, this.plainVideoTitle, sendContent, Config.zhihu?.renderCard)
    await dispatchExternalPostImages(this.e, post, sendContent, infoCardSent)

    if (sendContent.includes('video')) {
      if ((post.raw.detail as { richContent?: { lensIds?: string[]; videos?: unknown[] } } | undefined)?.richContent?.lensIds?.length &&
        post.videos.length === 0) {
        await this.e.reply('检测到知乎内嵌视频，但暂未获取到可下载播放地址')
      }

      let sent = false
      for (const entry of buildParsedPostVideoDownloadEntries(post)) {
        logger.info(`[Zhihu] 开始下载内嵌视频：${entry.video.title || post.title}，备用地址 ${entry.video.backupUrls?.length ?? 0} 个`)
        sent = await downloadVideo(
          this.e,
          {
            ...entry.options,
            headers: {
              ...baseHeaders,
              Cookie: getZhihuCookie(),
              Referer: post.url,
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              ...(entry.options.headers ?? {})
            }
          },
          {
            message_id: this.e.messageId
          }
        ) || sent
      }
      return sent || undefined
    }

    return true
  }
}
