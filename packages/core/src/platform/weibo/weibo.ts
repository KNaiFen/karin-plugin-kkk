import type { Message } from 'node-karin'

import {
  Base,
  createPlainVideoTitleContext,
  downloadVideo,
  type PlainVideoTitleContext } from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { Config } from '@/module/utils/Config'

import { dispatchExternalPostImages, dispatchExternalPostInfo } from '../externalPostDispatch'
import { buildParsedPostVideoDownloadEntries } from '../parsedPostAdapters'
import { prepareParsedPostForCardRender } from '../parsedPostAssets'
import { buildWeiboCredentialHeaders } from './api'
import type { WeiboIdData } from './types'

const defaultPlainTitleContext = (): PlainVideoTitleContext => createPlainVideoTitleContext(
  Config.weibo.plainTitleReply !== false && (typeof Config.weibo.plainTitleReply === 'boolean' ? Config.weibo.plainTitleReply : Config.weibo.plainTitleReply?.switch !== false),
  '微博',
  typeof Config.weibo.plainTitleReply === 'object' && Array.isArray(Config.weibo.plainTitleReply.types)
    ? Config.weibo.plainTitleReply.types
    : ['text', 'image', 'video']
)

export class Weibo extends Base {
  e: Message
  data: WeiboIdData
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, data: WeiboIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.data = data
    this.plainVideoTitle = options?.plainVideoTitle ?? defaultPlainTitleContext()
  }

  async WeiboHandler (): Promise<boolean | undefined> {
    Config.app.parseTip && await this.e.reply('检测到微博链接，开始解析')

    const { parsedPost } = await resolveParsedPostWithCache({
      platform: 'weibo',
      url: this.data.url
    })
    const post = await prepareParsedPostForCardRender(parsedPost)
    const sendContent = Config.weibo?.sendContent ?? ['info', 'image', 'video']
    const infoCardSent = await dispatchExternalPostInfo(this.e, post, this.plainVideoTitle, sendContent, Config.weibo?.renderCard)
    await dispatchExternalPostImages(this.e, post, sendContent, infoCardSent)

    if (sendContent.includes('video') && post.primaryVideo?.url) {
      const entry = buildParsedPostVideoDownloadEntries(post)[0]
      if (!entry) return true
      return await downloadVideo(
        this.e,
        {
          ...entry.options,
          headers: {
            ...buildWeiboCredentialHeaders(entry.options.video_url, post.url),
            ...(entry.options.headers ?? {})
          }
        },
        {
          message_id: this.e.messageId
        }
      )
    }

    return true
  }
}
