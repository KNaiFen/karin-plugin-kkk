import { logger, type Message } from 'node-karin'

import {
  Base,
  baseHeaders,
  buildConfiguredRequestOptions,
  createPlainVideoTitleContext,
  downloadVideo,
  type PlainVideoTitleContext } from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { Config } from '@/module/utils/Config'

import { dispatchExternalPostImages, dispatchExternalPostInfo } from '../externalPostDispatch'
import { buildParsedPostVideoDownloadEntries } from '../parsedPostAdapters'
import { prepareParsedPostForCardRender } from '../parsedPostAssets'
import { buildXNetworkOptions } from './request'
import type { XIdData } from './types'

export class X extends Base {
  e: Message
  data: XIdData
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, data: XIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.data = data
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, 'X')
  }

  async XHandler (): Promise<boolean | undefined> {
    Config.app.parseTip && await this.e.reply('检测到 X 链接，开始解析')

    const { parsedPost: post } = await resolveParsedPostWithCache({
      platform: 'x',
      url: this.data.url
    })
    const preparedPost = await prepareParsedPostForCardRender(post)
    const sendContent = Config.x?.sendContent ?? ['info', 'image', 'video']
    const infoCardSent = await dispatchExternalPostInfo(this.e, preparedPost, this.plainVideoTitle, sendContent, Config.x?.renderCard)
    await dispatchExternalPostImages(this.e, preparedPost, sendContent, infoCardSent)

    if (sendContent.includes('video')) {
      const entry = buildParsedPostVideoDownloadEntries(preparedPost)[0]
      if (!entry) return true

      logger.info(`[X] 开始下载视频：${entry.video.url}`)
      const requestOptions = buildConfiguredRequestOptions(Config.request)
      return await downloadVideo(
        this.e,
        {
          ...entry.options,
          headers: {
            ...baseHeaders,
            ...requestOptions.headers,
            ...(entry.options.headers ?? {}),
            Referer: preparedPost.url
          },
          networkOptions: buildXNetworkOptions()
        },
        {
          message_id: this.e.messageId
        }
      )
    }

    return true
  }
}
