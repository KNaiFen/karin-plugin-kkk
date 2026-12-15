import type { Message } from 'node-karin'

import {
  Base,
  baseHeaders,
  createPlainVideoTitleContext,
  downloadVideo,
  type PlainVideoTitleContext } from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { Config } from '@/module/utils/Config'
import { replyAndRecordLongTaskCompletionAnchor } from '@/module/utils/LongTaskCompletionNotify'

import { dispatchExternalPostImages, dispatchExternalPostInfo } from '../externalPostDispatch'
import { buildParsedPostVideoDownloadEntries } from '../parsedPostAdapters'
import type { HeyboxConfig, HeyboxDetail, HeyboxIdData, HeyboxSendContent } from './types'

type ConfigWithHeybox = typeof Config & {
  heybox?: HeyboxConfig
  cookies: typeof Config.cookies & {
    heybox?: string
  }
}

const getHeyboxSendContent = (): HeyboxSendContent[] => {
  const config = Config as ConfigWithHeybox
  return Array.isArray(config.heybox?.sendContent)
    ? config.heybox.sendContent
    : ['info', 'image', 'video', 'comment']
}

const getHeyboxCookie = (): string => {
  const cookie = (Config as ConfigWithHeybox).cookies.heybox ?? ''
  if (!cookie.trim()) {
    throw new Error('我还没有小黑盒 Cookie，暂时无法解析；请先配置包含 x_xhh_tokenid 的 Config.cookies.heybox。')
  }
  if (!/(?:^|;\s*)x_xhh_tokenid=/.test(cookie)) {
    throw new Error('小黑盒 Cookie 缺少 x_xhh_tokenid，暂时无法解析。')
  }
  return cookie
}

const countText = (value: number): string => {
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`
  return String(value)
}

const buildCommentText = (detail: HeyboxDetail): string => {
  if (detail.comments.length === 0) return '这个小黑盒帖子没有评论 ~'
  const lines = [`小黑盒热评（${detail.comments.length}）`]
  const configuredLimit = Config.heybox?.numcomment
  const limit = Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 5
  for (const [index, comment] of detail.comments.slice(0, limit).entries()) {
    const text = comment.content
      .filter(part => part.type === 'text')
      .map(part => part.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    lines.push(`${index + 1}. ${comment.author.name}：${text || '[图片]'}（赞 ${countText(comment.stats.like)} / 回复 ${countText(comment.stats.reply)}）`)
  }
  return lines.join('\n')
}

export class Heybox extends Base {
  e: Message
  data: HeyboxIdData
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, data: HeyboxIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.data = data
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, '小黑盒')
  }

  async HeyboxHandler (data = this.data): Promise<boolean> {
    Config.app.parseTip && await this.e.reply('检测到小黑盒链接，开始解析')

    if (!data.link_id) {
      throw new Error('小黑盒帖子 ID 为空，无法解析')
    }

    const cookie = getHeyboxCookie()
    const { parsedPost: post } = await resolveParsedPostWithCache({
      platform: 'heybox',
      url: data.url ?? `https://www.xiaoheihe.cn/app/bbs/link/${data.link_id}`
    })
    const sendContent = getHeyboxSendContent()
    const infoCardSent = await dispatchExternalPostInfo(this.e, post, this.plainVideoTitle, sendContent, Config.heybox?.renderCard)
    await dispatchExternalPostImages(this.e, post, sendContent, infoCardSent)

    if (sendContent.includes('comment')) {
      await replyAndRecordLongTaskCompletionAnchor(this.e, buildCommentText(post.raw.detail as HeyboxDetail))
    }

    if (sendContent.includes('video') && post.primaryVideo?.url) {
      const entry = buildParsedPostVideoDownloadEntries(post)[0]
      if (!entry) return true
      return await downloadVideo(
        this.e,
        {
          ...entry.options,
          headers: {
            ...baseHeaders,
            Cookie: cookie,
            Referer: post.url,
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

export type { HeyboxSendContent }
