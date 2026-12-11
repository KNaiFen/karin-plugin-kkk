import { type Message } from 'node-karin'

import {
  Base,
  createPlainVideoTitleContext,
  type PlainVideoTitleContext } from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { Config } from '@/module/utils/Config'

import { dispatchExternalPostImages, dispatchExternalPostInfo } from '../externalPostDispatch'
import { prepareParsedPostForCardRender } from '../parsedPostAssets'
import type { GithubRepositoryIdData } from './types'

export class Github extends Base {
  e: Message
  data: GithubRepositoryIdData
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, data: GithubRepositoryIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.data = data
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, 'GitHub', ['text', 'image'])
  }

  async GithubHandler (): Promise<boolean | undefined> {
    Config.app.parseTip && await this.e.reply('检测到 GitHub 仓库链接，开始解析')

    const { parsedPost } = await resolveParsedPostWithCache({
      platform: 'github',
      url: this.data.url
    })
    const post = await prepareParsedPostForCardRender(parsedPost)
    const sendContent = Config.github?.sendContent ?? ['info', 'image']
    const infoCardSent = await dispatchExternalPostInfo(this.e, post, this.plainVideoTitle, sendContent, Config.github?.renderCard)
    await dispatchExternalPostImages(this.e, post, sendContent, infoCardSent)

    return true
  }
}
