import karin, { hooks, logger, type Message } from 'node-karin'

import {
  Common,
  createPlainVideoTitleContext,
  downloadVideo,
  initLongTaskCompletionNotify,
  normalizePlainTitleReplyConfig,
  notifyLongTaskCompletionIfNeeded,
  resolveDetailedSummaryParseContext,
  resolveSummaryParseContext,
  resolveTranscriptOriginalContext,
  runDetailedSummaryParse,
  runSummaryParse,
  runTranscriptOriginal,
  shouldTriggerDetailedSummaryParse,
  shouldTriggerSummaryParse,
  shouldTriggerTranscriptOriginal
} from '@/module'
import { getStatisticsDB } from '@/module/db'
import { extractSummaryTrigger, SUMMARY_COMMAND_PREFIX } from '@/module/summaryParse/link'
import { logSummaryMessage } from '@/module/summaryParse/progress'
import type { SummaryParsePlatform } from '@/module/summaryParse/types'
import { Config } from '@/module/utils/Config'
import { handlePaginatedEpisodeSelection, hasActiveEpisodeSelection } from '@/module/utils/EpisodeSelection'
import { wrapWithErrorHandler } from '@/module/utils/ErrorHandler'
import { recordFailureTraceStep } from '@/module/utils/ErrorTrace'
import { guestCookieManager } from '@/module/utils/GuestCookieManager'
import { Bilibili, getBilibiliID } from '@/platform/bilibili'
import { DouYin, getDouyinID } from '@/platform/douyin'
import { MAX_DOUYIN_SHARE_MESSAGE_LENGTH, resolveDouyinShareCommandAuto, resolveDouyinShareCommandExplicit } from '@/platform/douyin/shareCommand'
import { parseDouyinPlayUrl } from '@/platform/douyin/workType'
import { getGithubID, Github } from '@/platform/github'
import { getHeyboxID, Heybox } from '@/platform/heybox'
import { fetchKuaishouData, getKuaishouID, Kuaishou } from '@/platform/kuaishou'
import { getTiebaID, Tieba } from '@/platform/tieba'
import { getTikTokID, TikTok } from '@/platform/tiktok'
import { getWechatID, Wechat } from '@/platform/wechat'
import { getWeiboID, Weibo } from '@/platform/weibo'
import { getXID, X } from '@/platform/x'
import { getXiaohongshuID, Xiaohongshu } from '@/platform/xiaohongshu'
import { getZhihuID, Zhihu } from '@/platform/zhihu'

import {
  DOUYIN_MESSAGE_URL_REGEX,
  extractBilibiliMessageUrl,
  extractDouyinMessageUrl,
  extractGithubMessageUrl,
  extractHeyBoxMessageUrl,
  extractKuaishouMessageUrl,
  extractTiebaMessageUrl,
  extractTikTokMessageUrl,
  extractWechatMessageUrl,
  extractWeiboMessageUrl,
  extractXiaohongshuMessageUrl,
  extractXMessageUrl,
  extractZhihuMessageUrl,
  GITHUB_MESSAGE_URL_REGEX,
  HEYBOX_MESSAGE_URL_REGEX,
  shouldReplyPlainVideoTitle,
  TIEBA_MESSAGE_URL_REGEX,
  TIKTOK_MESSAGE_URL_REGEX,
  WEIBO_MESSAGE_URL_REGEX,
  XIAOHONGSHU_MESSAGE_URL_REGEX,
  ZHIHU_MESSAGE_URL_REGEX
} from './linkExtractors'

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const summaryCommandPrefixPattern = escapeRegex(SUMMARY_COMMAND_PREFIX)

const normalizeKeywords = (keywords: string[] | undefined): string[] => {
  const seen = new Set<string>()
  const normalized = (keywords ?? [])
    .map(item => item.trim())
    .filter(Boolean)
    .filter(item => {
      if (seen.has(item)) return false
      seen.add(item)
      return true
    })

  return normalized.sort((left, right) => right.length - left.length)
}

const getSummaryParseKeywords = (): string[] => {
  return normalizeKeywords(Config.app.summaryParse?.keywords).map(escapeRegex)
}

const getDetailedSummaryParseKeywords = (): string[] => {
  return normalizeKeywords(Config.app.detailedSummaryParse?.keywords).map(escapeRegex)
}

const getTranscriptOriginalKeywords = (): string[] => {
  return normalizeKeywords(Config.app.transcriptOriginal?.keywords).map(escapeRegex)
}

const getSummaryWorkflowKeywords = (): string[] => {
  return normalizeKeywords([
    ...(Config.app.summaryParse?.keywords ?? []),
    ...(Config.app.detailedSummaryParse?.keywords ?? []),
    ...(Config.app.transcriptOriginal?.keywords ?? [])
  ]).map(escapeRegex)
}

const buildNonSummaryCommandRegex = (pattern: RegExp): RegExp => {
  const keywords = getSummaryWorkflowKeywords()
  if (keywords.length === 0) return pattern

  const flags = pattern.flags.replace(/g/g, '')
  return new RegExp(`^(?!${summaryCommandPrefixPattern}(?:${keywords.join('|')})(?:\\s|$))[\\s\\S]*(?:${pattern.source})`, flags)
}

const platformLinkPatterns = {
  douyin: DOUYIN_MESSAGE_URL_REGEX,
  tiktok: TIKTOK_MESSAGE_URL_REGEX,
  bilibili: /(bilibili\.com|b23\.tv|t\.bilibili\.com|bili2233\.cn|\bBV[1-9a-zA-Z]{10}\b|\bav\d+\b)/i,
  kuaishou: /(快手.*快手|v\.kuaishou\.com|kuaishou\.com)/,
  xiaohongshu: XIAOHONGSHU_MESSAGE_URL_REGEX,
  heybox: HEYBOX_MESSAGE_URL_REGEX,
  github: GITHUB_MESSAGE_URL_REGEX,
  x: /(?:(?:www\.)?(?:x|twitter)\.com)/i,
  zhihu: ZHIHU_MESSAGE_URL_REGEX,
  tieba: TIEBA_MESSAGE_URL_REGEX,
  wechat: /mp\.weixin\.qq\.com/i,
  weibo: WEIBO_MESSAGE_URL_REGEX
}
const reg = Object.fromEntries(Object.entries(platformLinkPatterns).map(([platform, pattern]) =>
  [platform, buildNonSummaryCommandRegex(pattern)]
)) as typeof platformLinkPatterns

const summaryShareMessages = new WeakMap<Message, string>()

hooks.message(handlePaginatedEpisodeSelection, { priority: 50 })
hooks.message(async (e, next) => {
  const message = e.msg
  if (!Config.douyin.switch || !Config.douyin.shareCommandParse ||
      !message.trim() || message.length > MAX_DOUYIN_SHARE_MESSAGE_LENGTH ||
      hasActiveEpisodeSelection(e) || message.startsWith('#测试') || /^#kkk/i.test(message) ||
      Object.values(platformLinkPatterns).some(pattern => pattern.test(message))) return next()

  const target = await resolveDouyinShareCommandAuto(message)
  if (target) {
    e.msg += '\n' + target.canonicalUrl
    const trigger = extractSummaryTrigger(message, [
      ...Config.app.summaryParse?.keywords ?? [],
      ...Config.app.detailedSummaryParse?.keywords ?? [],
      ...Config.app.transcriptOriginal?.keywords ?? []
    ])
    if (trigger) summaryShareMessages.set(e, SUMMARY_COMMAND_PREFIX + trigger.keyword + '\n' + target.canonicalUrl)
  }
  next()
}, { priority: 100 })

const withShareCommandSummaryMessage = (handler: typeof handleSummaryParse): typeof handleSummaryParse =>
  (e, next) => {
    if (e) {
      const message = summaryShareMessages.get(e)
      if (message) {
        e.msg = message
        summaryShareMessages.delete(e)
      }
    }
    return handler(e, next)
  }

const buildSummaryParseCommandRegex = (): RegExp => {
  const keywords = getSummaryParseKeywords()

  if (keywords.length === 0) {
    return /(?!)/
  }

  return new RegExp(`^${summaryCommandPrefixPattern}(?:${keywords.join('|')})(?:\\s|$)`)
}

const buildDetailedSummaryParseCommandRegex = (): RegExp => {
  const keywords = getDetailedSummaryParseKeywords()

  if (keywords.length === 0) {
    return /(?!)/
  }

  return new RegExp(`^${summaryCommandPrefixPattern}(?:${keywords.join('|')})(?:\\s|$)`)
}

const buildTranscriptOriginalCommandRegex = (): RegExp => {
  const keywords = getTranscriptOriginalKeywords()

  if (keywords.length === 0) {
    return /(?!)/
  }

  return new RegExp(`^${summaryCommandPrefixPattern}(?:${keywords.join('|')})(?:\\s|$)`)
}

const plainTitleTypes = {
  bilibili: ['video', 'image', 'article', 'live', 'text'] as const,
  douyin: ['video', 'image', 'article', 'live'] as const,
  tiktok: ['video'] as const,
  xiaohongshu: ['video', 'image'] as const,
  heybox: ['video', 'image', 'text'] as const,
  github: ['text', 'image'] as const,
  x: ['video', 'image', 'text'] as const,
  zhihu: ['video', 'image', 'text'] as const,
  tieba: ['video', 'image', 'text'] as const,
  wechat: ['image', 'text'] as const,
  weibo: ['video', 'image', 'text'] as const
}

const defaultParsePriority = () => {
  const { videoTool, priority }: { videoTool: boolean, priority: unknown } = Config.app
  if (videoTool) return -Infinity

  const value = typeof priority === 'number' || (typeof priority === 'string' && priority.trim())
    ? Number(priority)
    : NaN
  return Number.isFinite(value) ? value : 800
}
const tiktokParsePriority = () => Config.tiktok.videoTool ? -Infinity : Config.tiktok.priority
const DETAILED_SUMMARY_PARSE_PRIORITY = -1000001
const TRANSCRIPT_ORIGINAL_PRIORITY = -1000002
const SUMMARY_PARSE_PRIORITY = -1000000
const summaryReplayMarkerPattern = /\[(?:summary|detailed-summary|transcript-original)-parse\]/

const shouldDeferToSummaryParse = (message: string): boolean => {
  const trimmed = message.trim()
  const hasReplayMarker = summaryReplayMarkerPattern.test(trimmed)
  if (!trimmed.startsWith(SUMMARY_COMMAND_PREFIX) && !hasReplayMarker) return false
  return Boolean(
    shouldTriggerSummaryParse(message) ||
    shouldTriggerDetailedSummaryParse(message) ||
    shouldTriggerTranscriptOriginal(message) ||
    hasReplayMarker
  )
}

const handleSummaryParse = wrapWithErrorHandler(async (e, next) => {
  const context = await resolveSummaryParseContext(e)
  if (!context) {
    return next?.()
  }

  const summaryResult = await runSummaryParse(e, context)

  if (Config.app.summaryParse.sendParsedContent) {
    for (const link of context.links) {
      await parsedLinkHandlers[link.platform](e, { url: link.url, disablePlainTitle: true })
    }
  }

  if (summaryResult?.taskId) {
    logSummaryMessage('任务完成', {
      taskId: summaryResult.taskId
    })
  }

  await notifyLongTaskCompletionIfNeeded(e)

  return true
}, {
  businessName: '解析总结'
})

const handleDetailedSummaryParse = wrapWithErrorHandler(async (e, next) => {
  const context = await resolveDetailedSummaryParseContext(e)
  if (!context) {
    return next?.()
  }

  const summaryResult = await runDetailedSummaryParse(e, context)

  if (Config.app.detailedSummaryParse.sendParsedContent) {
    for (const link of context.links) {
      await parsedLinkHandlers[link.platform](e, { url: link.url, disablePlainTitle: true })
    }
  }

  if (summaryResult?.taskId) {
    logSummaryMessage('任务完成', {
      taskId: summaryResult.taskId
    })
  }

  await notifyLongTaskCompletionIfNeeded(e)

  return true
}, {
  businessName: '详细解析总结'
})

const handleTranscriptOriginal = wrapWithErrorHandler(async (e, next) => {
  const context = await resolveTranscriptOriginalContext(e)
  if (!context) {
    const url = extractGithubMessageUrl(e.msg)
    if (url && Config.github.switch) {
      return parseGithub(e, { url })
    }
    return next?.()
  }

  const transcriptResult = await runTranscriptOriginal(e, context)

  if (Config.app.transcriptOriginal.sendParsedContent) {
    for (const link of context.links) {
      await parsedLinkHandlers[link.platform](e, { url: link.url, disablePlainTitle: true })
    }
  }

  if (transcriptResult?.taskId) {
    logSummaryMessage('任务完成', {
      taskId: transcriptResult.taskId
    })
  }

  await notifyLongTaskCompletionIfNeeded(e)

  return true
}, {
  businessName: '转写原文'
})

type ParseOptions = { url?: string, disablePlainTitle?: boolean, forceBurnDanmaku?: boolean }

const parseDouyin = async (e: Message, options: ParseOptions = {}) => {
  if (!options.url && e.msg.startsWith('#测试')) {
    return false
  }

  // 判断是否为弹幕解析（通过 #弹幕解析 命令触发）
  const forceBurnDanmaku = options.forceBurnDanmaku ?? /^#?弹幕解析/.test(e.msg)

  const url = options.url ?? extractDouyinMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的抖音链接: ${e.msg}`)
    return false
  }
  recordFailureTraceStep('douyin.command.url-resolved', {
    url
  })
  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.douyin.plainTitleReply, [...plainTitleTypes.douyin])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '抖音', plainTitleConfig.types)
  recordFailureTraceStep('douyin.command.guest-cookie.ensure.start', {
    waitForStale: true
  })
  await guestCookieManager.ensureFreshCookie('douyin', { waitForStale: true })
  recordFailureTraceStep('douyin.command.guest-cookie.ensure.finish')
  const iddata = await getDouyinID(e, url)
  recordFailureTraceStep('douyin.command.iddata.ready', iddata)
  if (!iddata?.type) {
    throw new Error('无法获取抖音作品ID，链接可能已失效或不受支持')
  }
  initLongTaskCompletionNotify(e, '抖音视频解析')
  await new DouYin(e, iddata, { forceBurnDanmaku, plainVideoTitle }).DouyinHandler(iddata)
  
  // 记录解析统计
  const groupId = e.isGroup ? (e.contact?.peer || '') : ''
  const userId = e.userId || ''
  if (groupId && userId) {
    try {
      const statisticsDB = await getStatisticsDB()
      await statisticsDB.recordParse(groupId, userId, 'douyin')
    } catch (error) {
      logger.debug('[统计] 记录抖音解析统计失败:', error)
    }
  }

  await notifyLongTaskCompletionIfNeeded(e)
  
  return true
}

const parseBilibili = async (e: Message, options: ParseOptions = {}) => {
  const message = e.msg.replace(/\\/g, '')

  // 判断是否为弹幕解析（通过 #弹幕解析 命令触发）
  const forceBurnDanmaku = options.forceBurnDanmaku ?? /^#?弹幕解析/.test(message)

  const bvRegex = /^BV[1-9a-zA-Z]{10}$/
  const avRegex = /^av\d+$/i
  let url: string | null = null
  let plainTitleToken: string | null = null
  const urlMatch = options.url ?? extractBilibiliMessageUrl(message)
  const trimmedMessage = message.trim()

  if (urlMatch) {
    url = urlMatch
    plainTitleToken = urlMatch
  } else if (bvRegex.test(trimmedMessage)) {
    url = `https://www.bilibili.com/video/${trimmedMessage}`
    plainTitleToken = trimmedMessage
  } else if (avRegex.test(trimmedMessage)) {
    url = `https://www.bilibili.com/video/${trimmedMessage}`
    plainTitleToken = trimmedMessage
  }
  if (!url) {
    logger.warn(`未能在消息中找到有效的B站分享链接、BV号或AV号: ${message}`)
    return false
  }
  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.bilibili.plainTitleReply, [...plainTitleTypes.bilibili])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, message, plainTitleToken), 'B站', plainTitleConfig.types)
  const iddata = await getBilibiliID(url)
  if (!iddata?.type) {
    throw new Error('无法获取B站作品ID，链接可能已失效或不受支持')
  }
  initLongTaskCompletionNotify(e, 'B站视频解析')
  await new Bilibili(e, iddata, { forceBurnDanmaku, plainVideoTitle }).BilibiliHandler(iddata)
  
  // 记录解析统计
  const groupId = e.isGroup ? (e.contact?.peer || '') : ''
  const userId = e.userId || ''
  if (groupId && userId) {
    try {
      const statisticsDB = await getStatisticsDB()
      await statisticsDB.recordParse(groupId, userId, 'bilibili')
    } catch (error) {
      logger.debug('[统计] 记录B站解析统计失败:', error)
    }
  }

  await notifyLongTaskCompletionIfNeeded(e)
  
  return true
}

const parseTikTok = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractTikTokMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的 TikTok 链接: ${e.msg}`)
    return false
  }

  await guestCookieManager.ensureFreshCookie('tiktok', { waitForStale: true })
  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.tiktok.plainTitleReply, [...plainTitleTypes.tiktok])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), 'TikTok', plainTitleConfig.types)
  const iddata = await getTikTokID(e, url)
  initLongTaskCompletionNotify(e, 'TikTok视频解析')
  await new TikTok(e, iddata, { plainVideoTitle }).TikTokHandler()
  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseKuaishou = async (e: Message, options: ParseOptions = {}) => {
  const kuaishouUrl = options.url ?? extractKuaishouMessageUrl(e.msg)
  if (!kuaishouUrl) {
    logger.warn(`未能在消息中找到有效的快手链接: ${e.msg}`)
    return false
  }
  const iddata = await getKuaishouID(kuaishouUrl)
  if (!iddata?.type) {
    throw new Error('无法获取快手作品ID，链接可能已失效或不受支持')
  }
  const WorkData = await fetchKuaishouData(iddata.type, iddata)
  initLongTaskCompletionNotify(e, '快手视频解析')
  await new Kuaishou(e, iddata).KuaishouHandler(WorkData, kuaishouUrl)
  
  // 记录解析统计
  const groupId = e.isGroup ? (e.contact?.peer || '') : ''
  const userId = e.userId || ''
  if (groupId && userId) {
    try {
      const statisticsDB = await getStatisticsDB()
      await statisticsDB.recordParse(groupId, userId, 'kuaishou')
    } catch (error) {
      logger.debug('[统计] 记录快手解析统计失败:', error)
    }
  }
  await notifyLongTaskCompletionIfNeeded(e)
}

const parseXiaohongshu = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractXiaohongshuMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效链接: ${e.msg}`)
    return false
  }
  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.xiaohongshu.plainTitleReply, [...plainTitleTypes.xiaohongshu])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '小红书', plainTitleConfig.types)
  await guestCookieManager.ensureFreshCookie('xiaohongshu', { waitForStale: true })
  const iddata = await getXiaohongshuID(url)
  initLongTaskCompletionNotify(e, '小红书视频解析')
  await new Xiaohongshu(e, iddata, { plainVideoTitle }).XiaohongshuHandler(iddata)
  
  // 记录解析统计
  const groupId = e.isGroup ? (e.contact?.peer || '') : ''
  const userId = e.userId || ''
  if (groupId && userId) {
    try {
      const statisticsDB = await getStatisticsDB()
      await statisticsDB.recordParse(groupId, userId, 'xiaohongshu')
    } catch (error) {
      logger.debug('[统计] 记录小红书解析统计失败:', error)
    }
  }

  await notifyLongTaskCompletionIfNeeded(e)
  
  return true
}

const parseHeybox = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractHeyBoxMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的小黑盒链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.heybox.plainTitleReply, [...plainTitleTypes.heybox])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '小黑盒', plainTitleConfig.types)
  await guestCookieManager.ensureFreshCookie('heybox', { waitForStale: true })
  const iddata = await getHeyboxID(url)
  initLongTaskCompletionNotify(e, '小黑盒解析')
  await new Heybox(e, iddata, { plainVideoTitle }).HeyboxHandler(iddata)

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseX = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractXMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的 X 链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.x.plainTitleReply, [...plainTitleTypes.x])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), 'X', plainTitleConfig.types)
  const iddata = await getXID(url)
  initLongTaskCompletionNotify(e, 'X 解析')
  await new X(e, iddata, { plainVideoTitle }).XHandler()

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseGithub = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractGithubMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的 GitHub 仓库链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.github.plainTitleReply, [...plainTitleTypes.github])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), 'GitHub', plainTitleConfig.types)
  const iddata = await getGithubID(url)
  initLongTaskCompletionNotify(e, 'GitHub 解析')
  await new Github(e, iddata, { plainVideoTitle }).GithubHandler()

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseZhihu = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractZhihuMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的知乎链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.zhihu.plainTitleReply, [...plainTitleTypes.zhihu])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '知乎', plainTitleConfig.types)
  await guestCookieManager.ensureFreshCookie('zhihu', { waitForStale: true })
  const iddata = await getZhihuID(url)
  initLongTaskCompletionNotify(e, '知乎解析')
  await new Zhihu(e, iddata, { plainVideoTitle }).ZhihuHandler()

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseTieba = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractTiebaMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的贴吧链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.tieba.plainTitleReply, [...plainTitleTypes.tieba])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '贴吧', plainTitleConfig.types)
  const iddata = await getTiebaID(url)
  initLongTaskCompletionNotify(e, '贴吧解析')
  await new Tieba(e, iddata, { plainVideoTitle }).TiebaHandler(iddata)

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseWechat = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractWechatMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的微信公众号链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.wechat.plainTitleReply, [...plainTitleTypes.wechat])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '微信公众号', plainTitleConfig.types)
  const iddata = await getWechatID(url)
  initLongTaskCompletionNotify(e, '微信公众号解析')
  await new Wechat(e, iddata, { plainVideoTitle }).WechatHandler(iddata)

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parseWeibo = async (e: Message, options: ParseOptions = {}) => {
  const url = options.url ?? extractWeiboMessageUrl(e.msg)
  if (!url) {
    logger.warn(`未能在消息中找到有效的微博链接: ${e.msg}`)
    return false
  }

  const plainTitleConfig = normalizePlainTitleReplyConfig(Config.weibo.plainTitleReply, [...plainTitleTypes.weibo])
  const plainVideoTitle = createPlainVideoTitleContext(shouldReplyPlainVideoTitle(!options.disablePlainTitle && plainTitleConfig.switch, e.msg, url), '微博', plainTitleConfig.types)
  await guestCookieManager.ensureFreshCookie('weibo', { waitForStale: true })
  const iddata = await getWeiboID(url)
  initLongTaskCompletionNotify(e, '微博解析')
  await new Weibo(e, iddata, { plainVideoTitle }).WeiboHandler()

  await notifyLongTaskCompletionIfNeeded(e)
  return true
}

const parsedLinkHandlers = {
  douyin: parseDouyin,
  tiktok: parseTikTok,
  bilibili: parseBilibili,
  kuaishou: parseKuaishou,
  xiaohongshu: parseXiaohongshu,
  heybox: parseHeybox,
  github: parseGithub,
  x: parseX,
  zhihu: parseZhihu,
  tieba: parseTieba,
  wechat: parseWechat,
  weibo: parseWeibo
} satisfies Record<SummaryParsePlatform, (e: Message, options?: ParseOptions) => Promise<boolean | undefined>>

const platformBusinessNames: Record<SummaryParsePlatform, string> = {
  douyin: '抖音视频解析',
  tiktok: 'TikTok视频解析',
  bilibili: 'B站视频解析',
  kuaishou: '快手视频解析',
  xiaohongshu: '小红书视频解析',
  heybox: '小黑盒解析',
  github: 'GitHub 解析',
  x: 'X 解析',
  zhihu: '知乎解析',
  tieba: '贴吧解析',
  wechat: '微信公众号解析',
  weibo: '微博解析'
}

const readQuotedMessage = wrapWithErrorHandler(e => Common.getReplyMessage(e), {
  businessName: '引用解析',
  showProgress: false
})

const handlePrefix = async (e: Message) => {
  const originalMsg = e.msg
  const quotedMessage = await readQuotedMessage(e)
  if (quotedMessage === undefined) return
  e.msg = /^#?弹幕解析/.test(originalMsg) ? '#弹幕解析 ' + quotedMessage : quotedMessage

  const cdnUrl = parseDouyinPlayUrl(e.msg)
  if (cdnUrl) {
    return await wrapWithErrorHandler(async event => {
      logger.debug('检测到抖音 CDN 下载链接，直接下载视频')
      const now = Date.now()
      const videoId = cdnUrl.searchParams.get('video_id') ?? now.toString()
      await downloadVideo(event, {
        video_url: cdnUrl.href,
        title: {
          timestampTitle: `tmp_${now}.mp4`,
          originTitle: `抖音视频_${videoId}.mp4`
        }
      })
      return true
    }, { businessName: '引用解析' })(e)
  }

  for (const platform of Object.keys(parsedLinkHandlers) as SummaryParsePlatform[]) {
    if (reg[platform].test(e.msg)) {
      const parse = wrapWithErrorHandler(event => parsedLinkHandlers[platform](event), { businessName: platformBusinessNames[platform] })
      return parse(e)
    }
  }
  if (Config.douyin.switch && Config.douyin.shareCommandParse) {
    const result = await resolveDouyinShareCommandExplicit(quotedMessage)
    switch (result.status) {
      case 'resolved':
        return wrapWithErrorHandler(event => parseDouyin(event, { url: result.target.canonicalUrl }), {
          businessName: platformBusinessNames.douyin
        })(e)
      case 'not_found':
        await e.reply('抖音口令未匹配或已失效，请重新分享后再解析', { reply: true })
        return true
      case 'request_failed':
        await e.reply('抖音口令接口请求失败，请稍后重试', { reply: true })
        return true
      case 'not_recognized':
        await e.reply('引用消息中未识别到抖音分享口令', { reply: true })
        return true
    }
  }
}

const registerPlatformCommand = (platform: SummaryParsePlatform, name: string, priority = defaultParsePriority()) => {
  const parse = wrapWithErrorHandler(e => parsedLinkHandlers[platform](e), { businessName: platformBusinessNames[platform] })
  return karin.command(reg[platform], (e, next) => {
    if (!Config[platform].switch) return next?.()
    if (shouldDeferToSummaryParse(e.msg)) return next?.()
    return parse(e)
  }, { name: 'kkk-视频功能-' + name, priority })
}

export const douyinAPP = registerPlatformCommand('douyin', '抖音')
export const tiktokAPP = registerPlatformCommand('tiktok', 'TikTok', tiktokParsePriority())
export const bilibiliAPP = registerPlatformCommand('bilibili', 'B站')
export const kuaishouAPP = registerPlatformCommand('kuaishou', '快手')
export const xiaohongshuAPP = registerPlatformCommand('xiaohongshu', '小红书')
export const heyboxAPP = registerPlatformCommand('heybox', '小黑盒')
export const githubAPP = registerPlatformCommand('github', 'GitHub')
export const xAPP = registerPlatformCommand('x', 'X')
export const zhihuAPP = registerPlatformCommand('zhihu', '知乎')
export const tiebaAPP = registerPlatformCommand('tieba', '贴吧')
export const wechatAPP = registerPlatformCommand('wechat', '微信公众号')
export const weiboAPP = registerPlatformCommand('weibo', '微博')

export const prefix = karin.command(buildNonSummaryCommandRegex(/^#?(解析|kkk解析|弹幕解析)/), handlePrefix, {
  name: 'kkk-视频功能-引用解析'
})

export const detailedSummaryParseAPP = karin.command(buildDetailedSummaryParseCommandRegex(), withShareCommandSummaryMessage(handleDetailedSummaryParse), {
  name: 'kkk-视频功能-详细解析总结',
  priority: DETAILED_SUMMARY_PARSE_PRIORITY
})

export const transcriptOriginalAPP = karin.command(buildTranscriptOriginalCommandRegex(), withShareCommandSummaryMessage(handleTranscriptOriginal), {
  name: 'kkk-视频功能-转写原文',
  priority: TRANSCRIPT_ORIGINAL_PRIORITY
})

export const summaryParseAPP = karin.command(buildSummaryParseCommandRegex(), withShareCommandSummaryMessage(handleSummaryParse), {
  name: 'kkk-视频功能-解析总结',
  priority: SUMMARY_PARSE_PRIORITY
})
