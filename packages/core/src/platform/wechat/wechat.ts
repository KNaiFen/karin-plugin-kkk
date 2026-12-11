import { logger, type Message } from 'node-karin'

import {
  Base,
  createPlainVideoTitleContext,
  type PlainVideoTitleContext } from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { Config } from '@/module/utils/Config'

import { dispatchExternalPostImages, dispatchExternalPostInfo } from '../externalPostDispatch'
import type { WechatIdData } from './getID'

export class Wechat extends Base {
  e: Message
  data: WechatIdData
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, data: WechatIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.data = data
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, '微信公众号')
  }

  async WechatHandler (data = this.data): Promise<boolean> {
    Config.app.parseTip && await this.e.reply('检测到微信公众号链接，开始解析')

    const { parsedPost: post } = await resolveParsedPostWithCache({
      platform: 'wechat',
      url: data.url
    })
    const sendContent = Config.wechat?.sendContent ?? ['info', 'image']
    const infoCardSent = await dispatchExternalPostInfo(this.e, post, this.plainVideoTitle, sendContent, Config.wechat?.renderCard)
    await dispatchExternalPostImages(this.e, post, sendContent, infoCardSent)

    logger.info(`[Wechat] 文章解析完成：${post.title}`)
    return true
  }
}
