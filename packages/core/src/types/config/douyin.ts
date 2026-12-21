import type { plainTitleReplyConfigCompat } from './plainTitleReply'

export type DouyinTextField = 'cover' | 'title' | 'author' | 'stats'
export type DouyinInfoMode = 'image' | 'text'
export type DouyinVideoQuality = 'adapt' | '540p' | '720p' | '1080p' | '2k' | '4k'
export type DouyinLiveQuality = 'auto' | 'FULL_HD1' | 'HD1' | 'SD1' | 'SD2'
export type DouyinPermission = 'all' | 'admin' | 'master' | 'group.owner' | 'group.admin'

export interface DouyinVideoConfig {
  /** 视频作品发送内容：视频信息、视频文件、评论列表 */
  sendContent: ('info' | 'video' | 'comment')[]
  /** 视频信息展示形式 */
  infoMode: DouyinInfoMode
  /** 文本模式显示字段 */
  textFields: DouyinTextField[]
  /** 标题超过阈值时发送完整文案 */
  longTitleFullText: boolean
  /** 触发长文案全文的 Unicode 字素数阈值 */
  longTitleThreshold: number
  /** 视频画质偏好 */
  quality: DouyinVideoQuality
  /** 自动画质体积上限（MB） */
  maxAutoSize: number
  /** 视频弹幕烧录设置 */
  danmaku: {
    burn: boolean
    area: 0.25 | 0.5 | 0.75 | 1
    fontSize: 'small' | 'medium' | 'large'
    opacity: number
    verticalMode: 'off' | 'standard' | 'force'
    codec: 'h264' | 'h265' | 'av1'
  }
}

export interface DouyinGalleryConfig {
  /** 图集/合辑发送内容：作品信息、原图与实况、背景音乐语音、评论列表 */
  sendContent: ('info' | 'images' | 'bgm' | 'comment')[]
  /** 展示形式：图片模式（信息卡 + 原图）或文本模式（图文混排） */
  infoMode: DouyinInfoMode
  /** 文本模式显示字段 */
  textFields: DouyinTextField[]
  /** 图片模式下文案超过阈值时发全文卡 */
  longTitleFullText: boolean
  /** 触发长文案全文的 Unicode 字素数阈值 */
  longTitleThreshold: number
  /** 合辑 Live 图 BGM 合并方式 */
  liveImageMergeMode: 'continuous' | 'independent'
}

export interface DouyinArticleConfig {
  /** 文章发送内容：文章正文、补发原图、评论列表 */
  sendContent: ('content' | 'images' | 'comment')[]
  /** 正文展示形式：图片模式（文章长图卡）或文本模式（图文混排） */
  infoMode: DouyinInfoMode
  /** 文本模式头部显示字段 */
  textFields: DouyinTextField[]
}

export interface DouyinLiveConfig {
  /** 直播间发送内容：直播间信息卡、录制直播片段 */
  sendContent: ('info' | 'record')[]
  /** 直播拉流清晰度 */
  quality: DouyinLiveQuality
  /** 直播片段录制时长（秒） */
  recordSeconds: number
}

export interface DouyinMixConfig {
  /** 合集/短剧解析方式：分页选集、仅发首张海报、关闭 */
  mode: 'select' | 'poster' | 'off'
}

export interface DouyinMusicConfig {
  /** 音乐链接发送内容：音乐信息卡、音乐语音 */
  sendContent: ('info' | 'audio')[]
}

export interface DouyinUserConfig {
  /** 是否开启用户主页作品列表解析 */
  enable: boolean
}

export interface DouyinTextForwardConfig {
  /** 图片数超过该值时自动合并转发，0 表示不按图片数触发 */
  maxImages: number
  /** 字数超过该值时自动合并转发，0 表示不按字数触发 */
  maxChars: number
}

export interface DouyinCommentConfig {
  /** 主评论解析数量 */
  limit: number
  /** 次级评论解析数量 */
  subLimit: number
  /** 是否收集评论区图片并以合并转发返回 */
  collectImages: boolean
}

export const defaultDouyinVideo: DouyinVideoConfig = {
  sendContent: ['info', 'video', 'comment'],
  infoMode: 'image',
  textFields: ['cover', 'title', 'author', 'stats'],
  longTitleFullText: false,
  longTitleThreshold: 25,
  quality: '4k',
  maxAutoSize: 50,
  danmaku: {
    burn: false,
    area: 0.5,
    fontSize: 'medium',
    opacity: 70,
    verticalMode: 'off',
    codec: 'h265'
  }
}

export const defaultDouyinGallery: DouyinGalleryConfig = {
  sendContent: ['info', 'images'],
  infoMode: 'image',
  textFields: ['cover', 'title', 'author', 'stats'],
  longTitleFullText: false,
  longTitleThreshold: 25,
  liveImageMergeMode: 'continuous'
}

export const defaultDouyinArticle: DouyinArticleConfig = {
  sendContent: ['content', 'images'],
  infoMode: 'image',
  textFields: ['cover', 'title', 'author', 'stats']
}

export const defaultDouyinLive: DouyinLiveConfig = {
  sendContent: ['info'],
  quality: 'auto',
  recordSeconds: 10
}

export const defaultDouyinMix: DouyinMixConfig = {
  mode: 'select'
}

export const defaultDouyinMusic: DouyinMusicConfig = {
  sendContent: ['info', 'audio']
}

export const defaultDouyinUser: DouyinUserConfig = {
  enable: true
}

export const defaultDouyinTextForward: DouyinTextForwardConfig = {
  maxImages: 3,
  maxChars: 300
}

export const defaultDouyinComment: DouyinCommentConfig = {
  limit: 5,
  subLimit: 5,
  collectImages: true
}

/** 定义抖音解析工具的配置接口 */
export interface douyinConfig {
  /** 抖音解析开关，单独开关，受「总开关」影响 */
  switch: boolean

  /** 免签匿名解析抖音分享口令 */
  shareCommandParse: boolean

  /** 当消息只有链接时，解析成功后额外发送作者和标题文本 */
  plainTitleReply: plainTitleReplyConfigCompat

  /** 谁可以触发扫码登录，修改后需重启 */
  loginPerm: DouyinPermission

  /** 视频作品设置 */
  video: DouyinVideoConfig

  /** 图集 / 合辑设置 */
  gallery: DouyinGalleryConfig

  /** 文章设置 */
  article: DouyinArticleConfig

  /** 直播间设置 */
  live: DouyinLiveConfig

  /** 合集 / 短剧设置 */
  mix: DouyinMixConfig

  /** 音乐设置 */
  music: DouyinMusicConfig

  /** 用户主页设置 */
  user: DouyinUserConfig

  /** 文本混排防刷屏合并转发阈值（图集与文章文本模式共用） */
  textForward: DouyinTextForwardConfig

  /** 评论详情设置（视频、图集、文章共用） */
  comment: DouyinCommentConfig

  /** 抖音推送相关配置 */
  push: {
    /** 推送开关，开启后需重启；使用「#设置抖音推送 + 抖音号」配置推送列表 */
    switch: boolean
    /** 谁可以设置推送，修改后需重启 */
    permission: DouyinPermission
    /** 推送表达式 */
    cron: string
    /** 定时任务触发后的随机延迟上限（秒），0 表示关闭 */
    jitterSeconds: number
    /** 推送时是否一同解析该作品 */
    parsedynamic: boolean
    /** 分享链接二维码的类型，web为跳转到抖音网页，download为视频下载直链 */
    shareType: 'web' | 'download'
    /** 推送解析时视频画质偏好 */
    pushVideoQuality: DouyinVideoQuality
    /** 推送解析时自动画质体积上限（MB） */
    pushMaxAutoVideoSize: number
  }
}

export const LEGACY_DOUYIN_RETIRED_KEYS = [
  'subCommentDepth',
  'realCommentCount',
  'textMode',
  'tip',
  'sendContent',
  'videoInfoMode',
  'displayContent',
  'longTitleFullText',
  'longTitleFullTextThreshold',
  'videoQuality',
  'maxAutoVideoSize',
  'burnDanmaku',
  'danmakuArea',
  'danmakuFontSize',
  'danmakuOpacity',
  'verticalMode',
  'videoCodec',
  'nonVideo',
  'sendGraphicBgm',
  'liveImageMergeMode',
  'liveRecordSeconds',
  'liveQuality',
  'numcomment',
  'subCommentLimit',
  'commentImageCollection',
  'pushvideoQuality'
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const asStringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined

const filterAllowed = <T extends string>(items: string[], allowed: readonly T[]): T[] => {
  const allowedSet = new Set<string>(allowed)
  return [...new Set(items.filter((item): item is T => allowedSet.has(item)))]
}

const VALID_TEXT_FIELDS: readonly DouyinTextField[] = ['cover', 'title', 'author', 'stats']
const VALID_VIDEO_CONTENT = ['info', 'video', 'comment'] as const
const VALID_VIDEO_QUALITIES: readonly DouyinVideoQuality[] = ['adapt', '540p', '720p', '1080p', '2k', '4k']
const VALID_LIVE_QUALITIES: readonly DouyinLiveQuality[] = ['auto', 'FULL_HD1', 'HD1', 'SD1', 'SD2']
const VALID_DANMAKU_AREAS = new Set([0.25, 0.5, 0.75, 1])
const VALID_DANMAKU_FONTS = new Set(['small', 'medium', 'large'])
const VALID_VERTICAL_MODES = new Set(['off', 'standard', 'force'])
const VALID_VIDEO_CODECS = new Set(['h264', 'h265', 'av1'])

const pickInfoMode = (value: unknown, fallback: DouyinInfoMode = 'image'): DouyinInfoMode =>
  value === 'text' || value === 'image' ? value : fallback

const pickTextFields = (value: unknown, fallback: DouyinTextField[] = [...defaultDouyinVideo.textFields]): DouyinTextField[] => {
  const arr = asStringArray(value)
  return arr ? filterAllowed(arr, VALID_TEXT_FIELDS) : [...fallback]
}

const pickBoundedInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const num = Number(value)
  return Number.isFinite(num) && num >= min && num <= max ? Math.floor(num) : fallback
}

/**
 * 将历史版本（v4.0.65 及更早的平铺键、v4.0.66–4.0.67 的 nonVideo 键）迁移到新层级配置结构。
 * 仅补齐用户配置中尚未显式存在的新分区，避免覆盖已迁移后的用户修改。
 */
export const buildMigratedDouyinSections = (
  raw: Record<string, unknown>
): Partial<Pick<douyinConfig, 'video' | 'gallery' | 'article' | 'live' | 'mix' | 'music' | 'user' | 'comment'>> => {
  const hasAnyLegacyKey = LEGACY_DOUYIN_RETIRED_KEYS.some(key => Object.hasOwn(raw, key))
  if (!hasAnyLegacyKey) return {}

  const migrated: Partial<Pick<douyinConfig, 'video' | 'gallery' | 'article' | 'live' | 'mix' | 'music' | 'user' | 'comment'>> = {}
  const legacySendContent = asStringArray(raw.sendContent)
  const legacyNonVideo = isRecord(raw.nonVideo) ? raw.nonVideo : undefined
  const legacyNonVideoSend = legacyNonVideo ? asStringArray(legacyNonVideo.sendContent) : undefined

  if (!isRecord(raw.video) && (
    legacySendContent !== undefined ||
    Object.hasOwn(raw, 'videoInfoMode') ||
    Object.hasOwn(raw, 'displayContent') ||
    Object.hasOwn(raw, 'longTitleFullText') ||
    Object.hasOwn(raw, 'longTitleFullTextThreshold') ||
    Object.hasOwn(raw, 'videoQuality') ||
    Object.hasOwn(raw, 'maxAutoVideoSize') ||
    Object.hasOwn(raw, 'burnDanmaku') ||
    Object.hasOwn(raw, 'danmakuArea') ||
    Object.hasOwn(raw, 'danmakuFontSize') ||
    Object.hasOwn(raw, 'danmakuOpacity') ||
    Object.hasOwn(raw, 'verticalMode') ||
    Object.hasOwn(raw, 'videoCodec')
  )) {
    const area = Number(raw.danmakuArea)
    migrated.video = {
      sendContent: legacySendContent
        ? filterAllowed(legacySendContent, VALID_VIDEO_CONTENT)
        : [...defaultDouyinVideo.sendContent],
      infoMode: pickInfoMode(raw.videoInfoMode, defaultDouyinVideo.infoMode),
      textFields: pickTextFields(raw.displayContent, defaultDouyinVideo.textFields),
      longTitleFullText: typeof raw.longTitleFullText === 'boolean' ? raw.longTitleFullText : defaultDouyinVideo.longTitleFullText,
      longTitleThreshold: pickBoundedInt(raw.longTitleFullTextThreshold, 1, 10000, defaultDouyinVideo.longTitleThreshold),
      quality: VALID_VIDEO_QUALITIES.includes(raw.videoQuality as DouyinVideoQuality)
        ? raw.videoQuality as DouyinVideoQuality
        : defaultDouyinVideo.quality,
      maxAutoSize: pickBoundedInt(raw.maxAutoVideoSize, 1, 20000, defaultDouyinVideo.maxAutoSize),
      danmaku: {
        burn: typeof raw.burnDanmaku === 'boolean' ? raw.burnDanmaku : defaultDouyinVideo.danmaku.burn,
        area: VALID_DANMAKU_AREAS.has(area) ? area as 0.25 | 0.5 | 0.75 | 1 : defaultDouyinVideo.danmaku.area,
        fontSize: VALID_DANMAKU_FONTS.has(String(raw.danmakuFontSize))
          ? raw.danmakuFontSize as 'small' | 'medium' | 'large'
          : defaultDouyinVideo.danmaku.fontSize,
        opacity: pickBoundedInt(raw.danmakuOpacity, 0, 100, defaultDouyinVideo.danmaku.opacity),
        verticalMode: VALID_VERTICAL_MODES.has(String(raw.verticalMode))
          ? raw.verticalMode as 'off' | 'standard' | 'force'
          : defaultDouyinVideo.danmaku.verticalMode,
        codec: VALID_VIDEO_CODECS.has(String(raw.videoCodec))
          ? raw.videoCodec as 'h264' | 'h265' | 'av1'
          : defaultDouyinVideo.danmaku.codec
      }
    }
  }

  if (!isRecord(raw.gallery) && (
    legacyNonVideo !== undefined ||
    legacySendContent !== undefined ||
    Object.hasOwn(raw, 'sendGraphicBgm') ||
    Object.hasOwn(raw, 'liveImageMergeMode')
  )) {
    const gallerySendContent: DouyinGalleryConfig['sendContent'] = []
    if (legacyNonVideoSend !== undefined) {
      if (legacyNonVideoSend.includes('info')) gallerySendContent.push('info')
      if (legacyNonVideoSend.includes('media')) {
        gallerySendContent.push('images')
        if (raw.sendGraphicBgm !== false) gallerySendContent.push('bgm')
      }
      if (legacyNonVideoSend.includes('comment')) gallerySendContent.push('comment')
    } else if (legacySendContent !== undefined) {
      if (legacySendContent.includes('info')) gallerySendContent.push('info')
      gallerySendContent.push('images')
      if (raw.sendGraphicBgm !== false) gallerySendContent.push('bgm')
      if (legacySendContent.includes('comment')) gallerySendContent.push('comment')
    } else {
      gallerySendContent.push('info', 'images')
      if (raw.sendGraphicBgm === true) gallerySendContent.push('bgm')
    }

    migrated.gallery = {
      sendContent: gallerySendContent,
      infoMode: pickInfoMode(legacyNonVideo?.infoMode, defaultDouyinGallery.infoMode),
      textFields: pickTextFields(legacyNonVideo?.displayContent, defaultDouyinGallery.textFields),
      longTitleFullText: typeof legacyNonVideo?.longTitleFullText === 'boolean'
        ? legacyNonVideo.longTitleFullText
        : defaultDouyinGallery.longTitleFullText,
      longTitleThreshold: pickBoundedInt(
        legacyNonVideo?.longTitleFullTextThreshold,
        1,
        10000,
        defaultDouyinGallery.longTitleThreshold
      ),
      liveImageMergeMode: raw.liveImageMergeMode === 'independent' || raw.liveImageMergeMode === 'continuous'
        ? raw.liveImageMergeMode
        : defaultDouyinGallery.liveImageMergeMode
    }
  }

  if (!isRecord(raw.article) && (legacyNonVideo !== undefined || legacySendContent !== undefined)) {
    const articleSendContent: DouyinArticleConfig['sendContent'] = []
    if (legacyNonVideoSend !== undefined) {
      if (legacyNonVideoSend.includes('info')) articleSendContent.push('content')
      if (legacyNonVideoSend.includes('media')) articleSendContent.push('images')
      if (legacyNonVideoSend.includes('comment')) articleSendContent.push('comment')
    } else {
      articleSendContent.push('content', 'images')
      if (legacySendContent?.includes('comment')) articleSendContent.push('comment')
    }

    migrated.article = {
      sendContent: articleSendContent,
      infoMode: pickInfoMode(legacyNonVideo?.infoMode, defaultDouyinArticle.infoMode),
      textFields: pickTextFields(legacyNonVideo?.displayContent, defaultDouyinArticle.textFields)
    }
  }

  if (!isRecord(raw.live) && (
    legacyNonVideo !== undefined ||
    Object.hasOwn(raw, 'liveQuality') ||
    Object.hasOwn(raw, 'liveRecordSeconds')
  )) {
    const liveSendContent: DouyinLiveConfig['sendContent'] = []
    if (legacyNonVideoSend !== undefined) {
      if (legacyNonVideoSend.includes('info')) liveSendContent.push('info')
      // 仅当旧配置只开了 media 而关闭了 info 时，保留录制意图；默认不因图集原图误开直播录屏
      if (!legacyNonVideoSend.includes('info') && legacyNonVideoSend.includes('media')) liveSendContent.push('record')
    } else {
      liveSendContent.push('info')
    }

    migrated.live = {
      sendContent: liveSendContent,
      quality: VALID_LIVE_QUALITIES.includes(raw.liveQuality as DouyinLiveQuality)
        ? raw.liveQuality as DouyinLiveQuality
        : defaultDouyinLive.quality,
      recordSeconds: pickBoundedInt(raw.liveRecordSeconds, 1, 120, defaultDouyinLive.recordSeconds)
    }
  }

  if (!isRecord(raw.mix) && legacyNonVideoSend !== undefined) {
    migrated.mix = {
      mode: legacyNonVideoSend.includes('media')
        ? 'select'
        : legacyNonVideoSend.includes('info')
          ? 'poster'
          : 'off'
    }
  }

  if (!isRecord(raw.music) && legacyNonVideoSend !== undefined) {
    const musicSendContent: DouyinMusicConfig['sendContent'] = []
    if (legacyNonVideoSend.includes('info')) musicSendContent.push('info')
    if (legacyNonVideoSend.includes('media')) musicSendContent.push('audio')
    migrated.music = { sendContent: musicSendContent }
  }

  if (!isRecord(raw.user) && legacyNonVideoSend !== undefined) {
    migrated.user = { enable: legacyNonVideoSend.includes('info') }
  }

  if (!isRecord(raw.comment) && (
    Object.hasOwn(raw, 'numcomment') ||
    Object.hasOwn(raw, 'subCommentLimit') ||
    Object.hasOwn(raw, 'commentImageCollection')
  )) {
    const limit = Number(raw.numcomment)
    migrated.comment = {
      limit: Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : defaultDouyinComment.limit,
      subLimit: pickBoundedInt(raw.subCommentLimit, 1, 20, defaultDouyinComment.subLimit),
      collectImages: typeof raw.commentImageCollection === 'boolean'
        ? raw.commentImageCollection
        : defaultDouyinComment.collectImages
    }
  }

  return migrated
}
