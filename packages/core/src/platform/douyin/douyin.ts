import fs from 'node:fs'

import type { DyEmojiList, DyUserInfo, DyVideoWork } from '@ikenxuan/amagi'
import type { DouyinMusicInfoProps, UserVideoListData } from '@kkk/template-contracts'
import { format } from 'date-fns'
import karin, { type Elements, type ImageElement, Message } from 'node-karin'
import { common, logger, mkdirSync, segment } from 'node-karin'

import {
  Base,
  baseHeaders,
  buildGoogleMotionPhoto,
  Common,
  Count,
  createPlainVideoTitleContext,
  type DouyinWorkResult,
  downloadFile,
  downloadVideo,
  fileInfo,
  type LiveImageMergeOptions,
  loopVideoWithTransition,
  Networks,
  type PlainVideoTitleContext,
  processImageUrl,
  recordFailureTraceStep,
  Render,
  replyPlainVideoTitle,
  replyRenderedImages,
  uploadFile } from '@/module/utils'
import { runWithoutGuestCookieRecovery } from '@/module/utils/amagiClient'
import { Config } from '@/module/utils/Config'
import { EmojiReactionManager, getEmojiId } from '@/module/utils/EmojiReaction'
import { startPaginatedEpisodeSelection } from '@/module/utils/EpisodeSelection'
import { wrapWithErrorHandler } from '@/module/utils/ErrorHandler'
import {
  replyAndRecordLongTaskCompletionAnchor,
  sendForwardAndRecordLongTaskCompletionAnchor
} from '@/module/utils/LongTaskCompletionNotify'
import { type DouyinNormalizedArticleContent, normalizeDouyinArticleContent, resolveDouyinArticleForRender } from '@/platform/douyin/articleContent'
import { douyinComments } from '@/platform/douyin/comments'
import { burnDouyinDanmaku, type DouyinDanmakuElem } from '@/platform/douyin/danmaku'
import { resolveDouyinDownloadUrlCandidates } from '@/platform/douyin/downloadUrls'
import { buildDouyinGraphicReplyPlan, type DouyinGraphicBaseImage, type DouyinGraphicLiveItem, type DouyinGraphicReplyPlan, resolveDouyinMusicUrl } from '@/platform/douyin/graphicReply'
import { getDouyinAvatarCandidates, resolveDouyinImageForRender, toDouyinOneBotImage } from '@/platform/douyin/image'
import {
  buildDouyinLiveInfoHeaders,
  buildDouyinLiveRecordHeaders,
  fetchDouyinLiveDataFromReflow,
  fetchDouyinLiveReflowInfo,
  fetchDouyinLiveWebEnterInfo,
  getDouyinLiveContainer,
  getDouyinLiveItem,
  isDouyinLiveStatusActive,
  normalizeDouyinLiveQuality,
  normalizeDouyinLiveRecordSeconds,
  recordDouyinLiveStream,
  selectDouyinLiveStream
} from '@/platform/douyin/liveRecorder'
import {
  resolveDouyinLongTextWorkData,
  resolveDouyinWorkDisplayText,
  shouldUseDouyinLongTextCard
} from '@/platform/douyin/longTextCard'
import { buildDouyinMixPosterPage, DOUYIN_MIX_MAX_EPISODES, DOUYIN_MIX_PAGE_SIZE, normalizeDouyinMix } from '@/platform/douyin/mix'
import { fetchDouyinOneWork } from '@/platform/douyin/oneWork'
import {
  collectDouyinArticleOriginalImages,
  deliverDouyinMixedTextReply,
  type DouyinForwardMeta,
  type DouyinMixedBodyBlock,
  parseDouyinArticleMarkdownBlocks,
  resolveArticleInlineImageCandidates
} from '@/platform/douyin/textReply'
import { getDouyinShareableVideoUrl, getWorkCoverCandidates, getWorkCoverUrl, getWorkTypeInfo, isDouyinHevcSource, isDouyinVideoWorkType, normalizeDouyinVideoUri } from '@/platform/douyin/workType'
import { exactImageIdentity } from '@/platform/imageDedupe'
import type { ParsedPost } from '@/platform/parsedPost'
import { buildParsedPostTextModeReply } from '@/platform/parsedPostAdapters'
import { resolveDouyinParsedPostFromWorkData } from '@/platform/resolveParsedPost'
import { DouyinDataTypes, DouyinIdData } from '@/types'
import {
  defaultDouyinArticle,
  defaultDouyinComment,
  defaultDouyinGallery,
  defaultDouyinLive,
  defaultDouyinMix,
  defaultDouyinMusic,
  defaultDouyinTextForward,
  defaultDouyinUser,
  defaultDouyinVideo,
  type DouyinArticleConfig,
  type DouyinGalleryConfig,
  type DouyinLiveConfig,
  type DouyinMixConfig,
  type DouyinMusicConfig,
  type DouyinTextField,
  type DouyinTextForwardConfig,
  type DouyinVideoConfig
} from '@/types/config/douyin'

type DouyinDiagnosticReplyOptions = {
  parseTip?: boolean
  videoSendContent?: DouyinVideoConfig['sendContent']
  gallerySendContent?: DouyinGalleryConfig['sendContent']
  articleSendContent?: DouyinArticleConfig['sendContent']
  liveSendContent?: DouyinLiveConfig['sendContent']
  mixMode?: DouyinMixConfig['mode']
  musicSendContent?: DouyinMusicConfig['sendContent']
}

const douyinCdnNetworkOptions = { proxy: false as const }

const readCoverColorHsv = (value: unknown): DouyinMusicInfoProps['data']['cover_color_hsv'] => {
  if (value === null || typeof value !== 'object') return
  const { h, s, v } = value as Record<string, unknown>
  if (typeof h === 'number' && h >= 0 && h <= 360 &&
      typeof s === 'number' && s >= 0 && s <= 1 &&
      typeof v === 'number' && v >= 0 && v <= 1) return { h, s, v }
}

const nonnegativeMusicNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined

const buildDouyinMediaCacheIdentity = (key: string) => ({
  scope: 'media' as const,
  key
})

const buildDouyinWorkMediaBaseKey = (awemeId: string, suffix: string) => {
  return `douyin:one_work:${String(awemeId ?? '').trim()}:${suffix}`
}

const buildDouyinWorkImageMediaBaseKey = (awemeId: string, index: number) => {
  return buildDouyinWorkMediaBaseKey(awemeId, `image:${index}`)
}

export type dyVideo = {
  FPS: number
  HDR_bit: string
  HDR_type: string
  bit_rate: number
  format: string
  gear_name: string
  is_bytevc1: number
  is_h265: number
  play_addr: {
    data_size: number
    file_cs: string
    file_hash: string
    height: number
    uri: string
    url_key: string
    url_list: string[]
    width: number
  }
  quality_type: number
  video_extra: string
}
export class DouYin extends Base {
  e: Message
  type: DouyinDataTypes[keyof DouyinDataTypes]
  is_slides: boolean
  /** 强制烧录弹幕（用于 #弹幕解析 命令） */
  forceBurnDanmaku: boolean
  plainVideoTitle: PlainVideoTitleContext
  /** 标记是否已处理 live 图（用于判断是否需要发送音频） */
  hasProcessedLiveImage: boolean
  get botadapter (): string {
    return this.e.bot?.adapter?.name
  }

  constructor (e: Message, iddata: DouyinIdData, options?: { forceBurnDanmaku?: boolean, plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.type = iddata?.type
    this.is_slides = false
    this.forceBurnDanmaku = options?.forceBurnDanmaku ?? false
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, '抖音')
    this.hasProcessedLiveImage = false
    this.headers = {
      ...this.headers,
      Referer: 'https://www.douyin.com',
      Cookie: Config.cookies?.douyin ?? ''
    }
  }

  private sanitizeGraphicTitle (value: unknown, fallback = 'douyin_graphic') {
    const normalized = String(value ?? '').trim() || fallback
    return normalized.substring(0, 50).replace(/[\\/:*?"<>|\r\n]/g, ' ')
  }

  private async resolveDownloadCandidates (videoLike: any, logContext: string) {
    return await resolveDouyinDownloadUrlCandidates(videoLike, {
      headers: this.headers as Record<string, string>,
      networkOptions: douyinCdnNetworkOptions,
      logContext
    })
  }

  private getForwardIdentity () {
    return {
      id: String(Config.app.fakeForward ? this.e.sender.userId : this.e.bot.account.selfId),
      name: String(Config.app.fakeForward ? this.e.sender.nick : this.e.bot.account.name)
    }
  }

  private async sendMixedForward (nodes: Array<Elements[]>, meta: DouyinForwardMeta) {
    const identity = this.getForwardIdentity()
    const forward = common.makeForward(nodes, identity.id, identity.name)
    await sendForwardAndRecordLongTaskCompletionAnchor(this.e, forward, meta)
  }

  private async resolveBaseImageElements (baseImages: readonly DouyinGraphicBaseImage[], title: string): Promise<ImageElement[]> {
    const imageElements: ImageElement[] = []

    for (const item of baseImages) {
      const imageUrl = await resolveDouyinImageForRender([item.url, ...item.backupUrls ?? []], { output: 'onebot' })
      if (!imageUrl) continue
      imageElements.push(segment.image(imageUrl.startsWith('base64://') ? imageUrl : await processImageUrl(imageUrl, title, item.index)))

      if (Config.app.removeCache === false) {
        mkdirSync(`${Common.tempDri.images}${title}`)
        const converted = imageUrl.startsWith('base64://')
        const path = `${Common.tempDri.images}${title}/${item.index + 1}.${converted ? 'jpg' : 'png'}`
        const bytes = converted
          ? Buffer.from(imageUrl.slice('base64://'.length), 'base64')
          : Buffer.from(await new Networks({ url: imageUrl, type: 'arraybuffer' }).getData())
        await fs.promises.writeFile(path, bytes)
      }
    }

    return imageElements
  }

  private async sendGraphicBaseImages (plan: DouyinGraphicReplyPlan, title: string) {
    if (!plan.baseImages.length) return 0

    const imageElements = await this.resolveBaseImageElements(plan.baseImages, title)

    if (!imageElements.length) return 0
    if (imageElements.length === 1) {
      await replyAndRecordLongTaskCompletionAnchor(this.e, imageElements[0])
      return imageElements.length
    }

    const identity = this.getForwardIdentity()
    const forward = common.makeForward(imageElements, identity.id, identity.name)
    await sendForwardAndRecordLongTaskCompletionAnchor(this.e, forward, {
      source: '图片合集',
      summary: `查看${forward.length}张图片消息`,
      prompt: plan.isArticleLike ? '抖音文章原图' : '抖音图集解析结果',
      news: [{ text: plan.isArticleLike ? '点击查看文章原图' : '点击查看解析结果' }]
    })
    return imageElements.length
  }

  private async sendGraphicBgm (awemeId: string, title: string, bgmUrl: string, bgmBackupUrls: string[] = []) {
    if (!bgmUrl) return

    if (Config.app.removeCache === false) {
      try {
        await downloadFile(bgmUrl, {
          title,
          filepath: Common.tempDri.images + `${title}.mp3`,
          headers: this.headers,
          backupUrls: bgmBackupUrls,
          cacheIdentity: buildDouyinMediaCacheIdentity(buildDouyinWorkMediaBaseKey(awemeId, 'music:0'))
        })
      } catch (error) {
        logger.warn(`[Douyin] 预留图文 BGM 缓存失败: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    const audioFile = await downloadFile(bgmUrl, {
      title: `Douyin_BGM_${Date.now()}.mp3`,
      headers: this.headers,
      backupUrls: bgmBackupUrls,
      cacheIdentity: buildDouyinMediaCacheIdentity(buildDouyinWorkMediaBaseKey(awemeId, 'music:0'))
    })
    if (!audioFile.filepath) return

    const audioBase64 = `base64://${fs.readFileSync(audioFile.filepath).toString('base64')}`
    await this.e.reply(segment.record(audioBase64, false))
    await Common.removeFile(audioFile.filepath, true)
  }

  private async sendGraphicDerivedArtifacts (
    awemeId: string,
    title: string,
    liveItems: DouyinGraphicLiveItem[],
    bgmUrl: string,
    bgmBackupUrls: string[] = [],
    mergeMode: DouyinGalleryConfig['liveImageMergeMode'] = defaultDouyinGallery.liveImageMergeMode
  ) {
    if (!liveItems.length) return

    const temp: fileInfo[] = []
    const derivedElements: Elements[] = []
    let hasGeneratedLivePhoto = false
    let liveimgbgm: fileInfo | null = null
    let bgmContext: LiveImageMergeOptions['context'] | null = null
    const livePhotoMode = Config.app.livePhotoMode ?? 'video_and_livephoto'
    const shouldGenerateVideo = livePhotoMode === 'video_and_livephoto' || livePhotoMode === 'video_only'
    const shouldGenerateLivePhoto = livePhotoMode === 'video_and_livephoto' || livePhotoMode === 'livephoto_only'

    try {
      if (bgmUrl) {
        liveimgbgm = await downloadFile(
          bgmUrl,
          {
            title: `Douyin_tmp_A_${Date.now()}.mp3`,
            headers: this.headers,
            backupUrls: bgmBackupUrls,
            cacheIdentity: buildDouyinMediaCacheIdentity(buildDouyinWorkMediaBaseKey(awemeId, 'music:0'))
          }
        )
        if (liveimgbgm.filepath) {
          temp.push(liveimgbgm)
        }
      }

      for (const item of liveItems) {
        const liveImageCandidates = await this.resolveDownloadCandidates(
          item.video,
          `作品 ${awemeId} live 图 ${item.index + 1}`
        )
        const liveimg = await downloadFile(
          liveImageCandidates.videoUrl,
          {
            title: `Douyin_tmp_V_${Date.now()}.mp4`,
            headers: this.headers,
            backupUrls: liveImageCandidates.backupUrls,
            cacheIdentity: buildDouyinMediaCacheIdentity(`${buildDouyinWorkImageMediaBaseKey(awemeId, item.index)}:live-video`)
          }
        )

        if (!liveimg.filepath) continue

        try {
          const outputPath = Common.tempDri.video + `Douyin_Result_${Date.now()}.mp4`
          const loopCount = item.clipType === 4 ? 1 : 3
          let staticImgPath = ''

          const imageUrl = await resolveDouyinImageForRender([item.imageUrl, ...item.backupUrls ?? []], { output: 'onebot' })
          const imageName = `Douyin_static_${Date.now()}_${item.index}.jpg`
          if (imageUrl?.startsWith('base64://')) {
            staticImgPath = Common.tempDri.images + imageName
            await fs.promises.writeFile(staticImgPath, Buffer.from(imageUrl.slice('base64://'.length), 'base64'))
          } else if (imageUrl) {
            const staticImg = await downloadFile(imageUrl, {
              title: imageName,
              headers: this.headers,
              filepath: Common.tempDri.images + imageName,
              cacheIdentity: buildDouyinMediaCacheIdentity(`${buildDouyinWorkImageMediaBaseKey(awemeId, item.index)}:static-image`)
            })
            staticImgPath = staticImg.filepath ?? ''
          }
          if (staticImgPath) temp.push({ filepath: staticImgPath, totalBytes: 0 })

          if (shouldGenerateVideo) {
            const transitionEnabled = loopCount > 1 && Boolean(staticImgPath)
            const safeStaticPath = staticImgPath || liveimg.filepath
            const result = await loopVideoWithTransition({
              inputPath: liveimg.filepath,
              outputPath,
              loopCount,
              staticImagePath: safeStaticPath,
              transitionEnabled,
              bgmPath: liveimgbgm?.filepath,
              mergeMode,
              context: bgmContext ?? undefined
            })
            const success = result.success
            if (mergeMode === 'continuous' && result.context) {
              bgmContext = result.context
            }

            if (success) {
              const filePath = Common.tempDri.video + `tmp_${Date.now()}.mp4`
              fs.renameSync(outputPath, filePath)
              logger.debug(`视频文件重命名完成: ${outputPath.split('/').pop()} -> ${filePath.split('/').pop()}`)
              temp.push({ filepath: filePath, totalBytes: 0 })
              const videoPath = Config.upload.videoSendMode === 'base64'
                ? `base64://${(fs.readFileSync(filePath)).toString('base64')}`
                : `file://${filePath}`
              derivedElements.push(segment.video(videoPath))
            }
          }

          if (shouldGenerateLivePhoto && item.clipType === 5 && staticImgPath) {
            const motionPhotoCoverPath = Common.tempDri.images + `MVIMG_${format(new Date(), 'yyyyMMdd_HHmmss_SSS')}_${item.index}.jpg`
            const motionPhotoCreated = await buildGoogleMotionPhoto({
              imagePath: staticImgPath,
              videoPath: liveimg.filepath,
              outputPath: motionPhotoCoverPath
            })
            if (motionPhotoCreated) {
              temp.push({ filepath: motionPhotoCoverPath, totalBytes: 0 })
              const motionPhotoCover = Config.upload.imageSendMode === 'base64'
                ? `base64://${(fs.readFileSync(motionPhotoCoverPath)).toString('base64')}`
                : `file://${motionPhotoCoverPath}`
              derivedElements.push(segment.image(motionPhotoCover))
              hasGeneratedLivePhoto = true
            }
          }
        } finally {
          logger.debug('正在尝试删除缓存文件')
          await Common.removeFile(liveimg.filepath, true)
        }
      }

      if (hasGeneratedLivePhoto && Config.app.livePhotoTip !== false) {
        const tipImg = await Render(this.e, 'other/live-photo-tip', {
          title: '实况照片已生成',
          description: '保存原图到相册即可识别为实况图'
        })
        derivedElements.push(...tipImg)
      }

      if (!derivedElements.length) return

      this.hasProcessedLiveImage = true
      if (derivedElements.length === 1) {
        await replyAndRecordLongTaskCompletionAnchor(this.e, derivedElements[0])
        return
      }

      const forward = common.makeForward(
        derivedElements,
        Config.app.fakeForward ? this.e.sender.userId : this.e.bot.account.selfId,
        Config.app.fakeForward ? this.e.sender.nick : this.e.bot.account.name
      )
      await sendForwardAndRecordLongTaskCompletionAnchor(this.e, forward, {
        source: '图文派生产物',
        summary: `查看${forward.length}条附加媒体消息`,
        prompt: '抖音图文派生产物',
        news: [{ text: '点击查看附加媒体' }]
      })
    } finally {
      for (const item of temp) {
        await Common.removeFile(item.filepath, true)
      }
    }
  }

  private formatDouyinWorkCreateTime (value: unknown) {
    const timestampSeconds = Number(value)
    if (!Number.isFinite(timestampSeconds) || timestampSeconds <= 0) {
      return format(new Date(0), 'yyyy-MM-dd HH:mm')
    }

    return format(new Date(timestampSeconds * 1000), 'yyyy-MM-dd HH:mm')
  }

  private buildNormalizedArticleContent (
    aweme: Record<string, any>,
    parsedPost?: { title?: unknown, summary?: unknown }
  ) {
    return normalizeDouyinArticleContent(aweme, {
      title: typeof parsedPost?.title === 'string' ? parsedPost.title : '',
      summary: typeof parsedPost?.summary === 'string' ? parsedPost.summary : ''
    })
  }

  private buildTextModeHeaderText (
    fields: readonly DouyinTextField[],
    info: { title?: string; author?: string; statsText?: string; readTime?: number; titleIcon?: string }
  ): string {
    const parts: string[] = []
    const icon = info.titleIcon ?? '📺'

    for (const field of fields) {
      if (field === 'title' && info.title?.trim()) {
        parts.push(`${icon} 标题: ${info.title.trim()}`)
      } else if (field === 'author' && info.author?.trim()) {
        parts.push(`👤 作者: ${info.author.trim()}`)
      } else if (field === 'stats') {
        const statLines: string[] = []
        if (info.statsText?.trim()) statLines.push(info.statsText.trim())
        if (info.readTime && info.readTime > 0) statLines.push(`⏱ 预计阅读: ${info.readTime} 分钟`)
        if (statLines.length > 0) parts.push(statLines.join('\n'))
      }
    }

    return parts.join('\n\n')
  }

  private async resolveOneBotImageSegment (
    candidates: readonly (string | undefined | null)[],
    title: string,
    index?: number
  ): Promise<ImageElement | undefined> {
    const resolved = await resolveDouyinImageForRender(candidates, { output: 'onebot' })
    if (!resolved) return undefined
    const finalUrl = resolved.startsWith('base64://')
      ? resolved
      : await processImageUrl(resolved, title, index)
    return segment.image(finalUrl)
  }

  private async sendDouyinVideoInfoCard (awemeDetail: Record<string, any>, isVideo: boolean) {
    const userProfile = await this.fetchOptionalUserProfile(
      awemeDetail.author?.sec_uid,
      '作者账号资料'
    )

    const videoInfoImg = await Render(this.e, 'douyin/videoInfo',
      {
        desc: awemeDetail.desc,
        statistics: awemeDetail.statistics,
        aweme_id: awemeDetail.aweme_id,
        author: {
          name: awemeDetail.author.nickname,
          avatar: await resolveDouyinImageForRender(getDouyinAvatarCandidates(awemeDetail.author.avatar_thumb)) ?? '',
          short_id: awemeDetail.author.unique_id === '' ? awemeDetail.author.short_id : awemeDetail.author.unique_id
        },
        user_profile: userProfile ? {
          ip_location: userProfile.ip_location,
          follower_count: userProfile.follower_count,
          total_favorited: userProfile.total_favorited,
          aweme_count: userProfile.aweme_count,
          gender: userProfile.gender ?? 0,
          user_age: userProfile.user_age ?? 0
        } : undefined,
        image_url: await getWorkCoverUrl(getWorkTypeInfo(awemeDetail), awemeDetail),
        cover_size: isVideo
          ? (awemeDetail.video?.cover_original_scale ? {
            width: awemeDetail.video.cover_original_scale.width,
            height: awemeDetail.video.cover_original_scale.height
          } : undefined)
          : (awemeDetail.images?.[0] ? {
            width: awemeDetail.images[0].width,
            height: awemeDetail.images[0].height
          } : undefined),
        create_time: awemeDetail.create_time,
        music: awemeDetail.music ? {
          author: awemeDetail.music.author,
          title: awemeDetail.music.title,
          cover: await resolveDouyinImageForRender(getDouyinAvatarCandidates(
            awemeDetail.music.cover_hd, awemeDetail.music.cover_large
          )) ?? ''
        } : undefined,
        video: isVideo ? {
          duration: awemeDetail.video.duration,
          width: awemeDetail.video.width,
          height: awemeDetail.video.height,
          ratio: awemeDetail.video.ratio
        } : undefined
      }
    )
    await replyRenderedImages(this.e, videoInfoImg)
  }

  private async replyDouyinArticleTextMode (
    aweme: Record<string, any>,
    parsedPost: ParsedPost,
    article: DouyinNormalizedArticleContent,
    articleCfg: DouyinArticleConfig,
    textForward: DouyinTextForwardConfig
  ) {
    const statsText = formatVideoStats(
      Number(aweme.statistics?.digg_count ?? 0),
      Number(aweme.statistics?.share_count ?? 0),
      Number(aweme.statistics?.collect_count ?? 0),
      Number(aweme.statistics?.comment_count ?? 0),
      Number(aweme.statistics?.recommend_count ?? 0)
    )
    const safeTitle = this.sanitizeGraphicTitle(article.title, 'douyin_article')
    const markdownBlocks = parseDouyinArticleMarkdownBlocks(article.markdownOrText)
    const bodyBlocks: DouyinMixedBodyBlock[] = []
    const sentImageKeys = new Set<string>()
    let imageIndex = 0

    for (const block of markdownBlocks) {
      if (block.type === 'text') {
        bodyBlocks.push(block)
        continue
      }

      const candidates = resolveArticleInlineImageCandidates(block.markdownUrl, article.images)
      const imageSegment = await this.resolveOneBotImageSegment(candidates, safeTitle, imageIndex++)
      if (imageSegment) {
        for (const url of candidates) {
          const key = exactImageIdentity(url)
          if (key) sentImageKeys.add(key)
        }
        bodyBlocks.push({ type: 'image', element: imageSegment })
      } else {
        const label = block.alt && block.alt !== '图片描述' ? `[图片: ${block.alt}]` : '[图片加载失败]'
        bodyBlocks.push({ type: 'text', text: label })
      }
    }

    const coverKey = exactImageIdentity(article.coverUrl)
    const shouldIncludeCover = articleCfg.textFields.includes('cover') &&
      Boolean(article.coverUrl) &&
      (!coverKey || !sentImageKeys.has(coverKey))

    let headerImage: ImageElement | undefined
    if (shouldIncludeCover) {
      headerImage = await this.resolveOneBotImageSegment(
        [article.coverUrl, article.images[0]?.origin_image_url],
        safeTitle,
        imageIndex++
      )
      if (headerImage && coverKey) {
        sentImageKeys.add(coverKey)
      }
    }

    // 补全 fe_data 中存在但正文 Markdown 未引用的其余配图
    for (const image of article.images) {
      const candidates = [image.high_image_url, image.origin_image_url, image.ai_high_image_url, image.markdown_url].filter(Boolean)
      const keys = candidates.map(url => exactImageIdentity(url)).filter(Boolean)
      if (keys.length === 0 || keys.some(key => sentImageKeys.has(key))) continue
      const extraSegment = await this.resolveOneBotImageSegment(candidates, safeTitle, imageIndex++)
      if (!extraSegment) continue
      keys.forEach(key => sentImageKeys.add(key))
      bodyBlocks.push({ type: 'image', element: extraSegment })
    }

    const headerText = this.buildTextModeHeaderText(articleCfg.textFields, {
      title: article.title,
      author: parsedPost.author?.name ?? aweme.author?.nickname ?? '',
      statsText,
      readTime: article.readTime,
      titleIcon: '📰'
    })

    await deliverDouyinMixedTextReply({
      headerImage,
      headerText,
      bodyBlocks,
      thresholds: textForward,
      source: '抖音文章',
      prompt: article.title || '抖音文章解析结果',
      newsText: article.title || '点击查看文章全文',
      sendDirect: async elements => await replyAndRecordLongTaskCompletionAnchor(this.e, elements),
      sendForward: async (nodes, meta) => await this.sendMixedForward(nodes, meta)
    })
  }

  private async replyDouyinArticlePrimary (
    aweme: Record<string, any>,
    parsedPost: ParsedPost,
    articleCfg: DouyinArticleConfig,
    textForward: DouyinTextForwardConfig
  ): Promise<number> {
    const article = this.buildNormalizedArticleContent(aweme, parsedPost)
    const originalImages = collectDouyinArticleOriginalImages(article)
    const safeTitle = this.sanitizeGraphicTitle(article.title, aweme.aweme_id ? `douyin_article_${aweme.aweme_id}` : 'douyin_article')
    const sendContent = articleCfg.sendContent.includes('content')
    const sendImages = articleCfg.sendContent.includes('images')

    if (sendContent && articleCfg.infoMode === 'text') {
      await this.replyDouyinArticleTextMode(aweme, parsedPost, article, articleCfg, textForward)
      return Math.max(originalImages.length, article.images.length)
    }

    if (sendContent) {
      const author = aweme.author ?? {}
      const renderArticle = await resolveDouyinArticleForRender(article)
      const articleCard = await Render(this.e, 'douyin/article-work', {
        title: article.title,
        markdown: renderArticle.markdownOrText,
        images: renderArticle.images,
        cover_url: renderArticle.coverUrl || undefined,
        read_time: article.readTime,
        dianzan: Count(Number(aweme.statistics?.digg_count ?? 0)),
        pinglun: Count(Number(aweme.statistics?.comment_count ?? 0)),
        shouchang: Count(Number(aweme.statistics?.collect_count ?? 0)),
        share: Count(Number(aweme.statistics?.share_count ?? 0)),
        create_time: this.formatDouyinWorkCreateTime(aweme.create_time),
        avater_url: await resolveDouyinImageForRender(getDouyinAvatarCandidates(author.avatar_thumb)) ?? '',
        username: author.nickname ?? '',
        抖音号: author.unique_id === '' ? (author.short_id ?? '') : (author.unique_id ?? author.short_id ?? ''),
        获赞: Count(Number(author.total_favorited ?? 0)),
        关注: Count(Number(author.following_count ?? 0)),
        粉丝: Count(Number(author.follower_count ?? 0)),
        share_url: aweme.share_url ?? '',
        useDarkTheme: false
      })
      await replyRenderedImages(this.e, articleCard)
    }

    if (sendImages && originalImages.length > 0) {
      await this.sendGraphicBaseImages({
        title: article.title,
        isArticleLike: true,
        isLiveGraphic: false,
        baseImages: originalImages,
        liveItems: [],
        bgmUrl: '',
        bgmBackupUrls: []
      }, safeTitle)
    }

    return Math.max(originalImages.length, article.images.length)
  }

  private async replyDouyinGalleryWork (
    awemeDetail: Record<string, any>,
    parsedPost: ParsedPost,
    awemeId: string,
    galleryCfg: DouyinGalleryConfig,
    textForward: DouyinTextForwardConfig
  ): Promise<number> {
    const graphicPlan = buildDouyinGraphicReplyPlan(awemeDetail, parsedPost)
    const gTitle = this.sanitizeGraphicTitle(
      graphicPlan.title,
      awemeDetail.aweme_id ? `douyin_${awemeDetail.aweme_id}` : 'douyin_graphic'
    )
    const sendInfo = galleryCfg.sendContent.includes('info')
    const sendImages = galleryCfg.sendContent.includes('images')
    const sendBgm = galleryCfg.sendContent.includes('bgm')
    const longTitleText = resolveDouyinWorkDisplayText(awemeDetail, parsedPost.title)
    const shouldSendLongTitle = galleryCfg.longTitleFullText && shouldUseDouyinLongTextCard(
      awemeDetail,
      longTitleText,
      galleryCfg.longTitleThreshold
    )

    if (galleryCfg.infoMode === 'text') {
      const stats = awemeDetail.statistics ?? {}
      const statsText = formatVideoStats(
        Number(stats.digg_count ?? 0),
        Number(stats.share_count ?? 0),
        Number(stats.collect_count ?? 0),
        Number(stats.comment_count ?? 0),
        Number(stats.recommend_count ?? 0)
      )

      if (sendImages && (sendInfo || shouldSendLongTitle)) {
        const imageElements = await this.resolveBaseImageElements(graphicPlan.baseImages, gTitle)
        const textFields = sendInfo ? galleryCfg.textFields.filter(field => field !== 'cover') : []
        let headerText = this.buildTextModeHeaderText(textFields, {
          title: longTitleText || parsedPost.title,
          author: parsedPost.author?.name ?? awemeDetail.author?.nickname ?? '',
          statsText
        })
        if (shouldSendLongTitle && !textFields.includes('title') && longTitleText.trim()) {
          headerText = headerText ? `${longTitleText.trim()}\n\n${headerText}` : longTitleText.trim()
        }

        await deliverDouyinMixedTextReply({
          headerText,
          bodyBlocks: imageElements.map(element => ({ type: 'image', element })),
          thresholds: textForward,
          source: '抖音图集',
          prompt: graphicPlan.title || '抖音图集解析结果',
          newsText: graphicPlan.title || '点击查看图文内容',
          sendDirect: async elements => await replyAndRecordLongTaskCompletionAnchor(this.e, elements),
          sendForward: async (nodes, meta) => await this.sendMixedForward(nodes, meta)
        })
      } else if (sendImages) {
        await this.sendGraphicBaseImages(graphicPlan, gTitle)
      } else if (shouldSendLongTitle) {
        await deliverDouyinMixedTextReply({
          headerText: longTitleText,
          bodyBlocks: [],
          thresholds: textForward,
          source: '抖音图文',
          prompt: graphicPlan.title || '抖音图文全文',
          newsText: graphicPlan.title || '点击查看全文',
          sendDirect: async elements => await replyAndRecordLongTaskCompletionAnchor(this.e, elements),
          sendForward: async (nodes, meta) => await this.sendMixedForward(nodes, meta)
        })
      } else if (sendInfo && galleryCfg.textFields.length > 0) {
        const headerImage = galleryCfg.textFields.includes('cover')
          ? await this.resolveOneBotImageSegment(getWorkCoverCandidates(getWorkTypeInfo(awemeDetail), awemeDetail), gTitle)
          : undefined
        const headerText = this.buildTextModeHeaderText(galleryCfg.textFields, {
          title: longTitleText || parsedPost.title,
          author: parsedPost.author?.name ?? awemeDetail.author?.nickname ?? '',
          statsText
        })

        await deliverDouyinMixedTextReply({
          headerImage,
          headerText,
          bodyBlocks: [],
          thresholds: textForward,
          source: '抖音图集',
          prompt: graphicPlan.title || '抖音图集解析结果',
          newsText: graphicPlan.title || '点击查看图文信息',
          sendDirect: async elements => await replyAndRecordLongTaskCompletionAnchor(this.e, elements),
          sendForward: async (nodes, meta) => await this.sendMixedForward(nodes, meta)
        })
      }
    } else {
      if (shouldSendLongTitle) {
        const longTextCard = await Render(this.e, 'douyin/long-text-work', await resolveDouyinLongTextWorkData(
          awemeDetail,
          {
            title: longTitleText,
            createTime: this.formatDouyinWorkCreateTime(awemeDetail.create_time),
            shareUrl: awemeDetail.share_url
          }
        ))
        await replyRenderedImages(this.e, longTextCard)
      } else if (sendInfo) {
        await this.sendDouyinVideoInfoCard(awemeDetail, false)
      }

      if (sendImages) {
        await this.sendGraphicBaseImages(graphicPlan, gTitle)
      }
    }

    if (sendImages) {
      await this.sendGraphicDerivedArtifacts(
        awemeId,
        gTitle,
        graphicPlan.liveItems,
        graphicPlan.bgmUrl,
        graphicPlan.bgmBackupUrls,
        galleryCfg.liveImageMergeMode
      )
    }

    if (sendBgm) {
      await this.sendGraphicBgm(
        awemeId,
        gTitle,
        graphicPlan.bgmUrl || resolveDouyinMusicUrl(awemeDetail.music),
        graphicPlan.bgmBackupUrls
      )
    }

    return graphicPlan.baseImages.length
  }

  private async fetchOptionalUserProfile (secUid: unknown, label: string): Promise<DyUserInfo['user'] | undefined> {
    const normalizedSecUid = typeof secUid === 'string' ? secUid.trim() : ''
    if (!normalizedSecUid) return undefined

    try {
      const profile = await runWithoutGuestCookieRecovery(() => this.amagi.douyin.fetcher.fetchUserProfile({
        sec_uid: normalizedSecUid,
        typeMode: 'strict'
      }))
      const user = profile.success ? profile.data?.user : undefined
      if (!user) logger.warn(`[Douyin] ${label}未返回账号资料，已降级继续`)
      return user
    } catch (error) {
      logger.warn(`[Douyin] 获取${label}失败，已降级继续：${error instanceof Error ? error.message : String(error)}`)
      return undefined
    }
  }

  private getDiagnosticReplyOptions () {
    return (this.e as Message & { __kkkDiagnosticOptions?: DouyinDiagnosticReplyOptions }).__kkkDiagnosticOptions
  }

  private shouldSendParseTip () {
    const diagnosticParseTip = this.getDiagnosticReplyOptions()?.parseTip
    return typeof diagnosticParseTip === 'boolean' ? diagnosticParseTip : Config.app.parseTip
  }

  private getResolvedConfig () {
    const config = Config.douyin
    const diagnostic = this.getDiagnosticReplyOptions()
    return {
      video: {
        ...defaultDouyinVideo,
        ...config.video,
        danmaku: { ...defaultDouyinVideo.danmaku, ...config.video?.danmaku },
        ...(diagnostic?.videoSendContent ? { sendContent: diagnostic.videoSendContent } : {})
      },
      gallery: {
        ...defaultDouyinGallery,
        ...config.gallery,
        ...(diagnostic?.gallerySendContent ? { sendContent: diagnostic.gallerySendContent } : {})
      },
      article: {
        ...defaultDouyinArticle,
        ...config.article,
        ...(diagnostic?.articleSendContent ? { sendContent: diagnostic.articleSendContent } : {})
      },
      live: {
        ...defaultDouyinLive,
        ...config.live,
        ...(diagnostic?.liveSendContent ? { sendContent: diagnostic.liveSendContent } : {})
      },
      mix: {
        ...defaultDouyinMix,
        ...config.mix,
        ...(diagnostic?.mixMode ? { mode: diagnostic.mixMode } : {})
      },
      music: {
        ...defaultDouyinMusic,
        ...config.music,
        ...(diagnostic?.musicSendContent ? { sendContent: diagnostic.musicSendContent } : {})
      },
      user: {
        ...defaultDouyinUser,
        ...config.user
      },
      textForward: {
        ...defaultDouyinTextForward,
        ...config.textForward
      },
      comment: {
        ...defaultDouyinComment,
        ...config.comment
      }
    }
  }

  async DouyinHandler (data: DouyinIdData) {
    if (!this.type) {
      throw new Error('无法获取抖音作品ID，链接可能已失效或不受支持')
    }
    const cfg = this.getResolvedConfig()
    if (this.type === 'mix_work' && cfg.mix.mode === 'off') return
    if (this.type === 'user_dynamic' && !cfg.user.enable) return true
    if (this.type === 'music_work' && cfg.music.sendContent.length === 0) return true
    if (this.type === 'live_room_detail' && cfg.live.sendContent.length === 0) return true
    this.shouldSendParseTip() && this.e.reply('检测到抖音链接，开始解析')
    recordFailureTraceStep('douyin.handler.start', {
      type: this.type,
      awemeId: data.aweme_id,
      roomId: data.room_id,
      forceBurnDanmaku: this.forceBurnDanmaku
    })
    switch (this.type) {
      case 'mix_work': {
        const result = await this.amagi.douyin.fetcher.fetchMixAweme({
          mix_id: data.mix_id, number: DOUYIN_MIX_MAX_EPISODES, typeMode: 'strict'
        })
        const mix = normalizeDouyinMix(result.data)
        if (!mix) {
          await this.e.reply('未找到可解析的合集或短剧剧集，可能已下架或设为私密')
          return
        }
        const renderPage = async (page: number) =>
          Render(this.e, 'douyin/mix', await buildDouyinMixPosterPage(mix, page), { multiPage: false })
        if (cfg.mix.mode === 'poster' || this.getDiagnosticReplyOptions()) {
          await replyRenderedImages(this.e, await renderPage(1))
          return
        }

        await startPaginatedEpisodeSelection(this.e, {
          episodes: mix.episodes.map(item => item.episode),
          pageCount: Math.ceil(mix.episodes.length / DOUYIN_MIX_PAGE_SIZE),
          renderPage,
          sendPage: replyRenderedImages,
          onSelect: async (episode, event) => {
            const target = mix.episodes.find(item => item.episode === episode)!
            const title = mix.data.kind === 'playlet' ? mix.data.mix_name : target.title || mix.data.mix_name
            await event.reply('收到请求，第' + episode + '集\n' + title + '\n正在解析中')
            const work = { type: 'one_work', aweme_id: target.aweme_id } as const
            await wrapWithErrorHandler(selectedEvent =>
              new DouYin(selectedEvent, work, { forceBurnDanmaku: this.forceBurnDanmaku }).DouyinHandler(work),
            { businessName: '抖音合集选集', showProgress: false })(event)
          }
        })
        break
      }

      case 'one_work': {
        recordFailureTraceStep('douyin.work.fetch.start', {
          awemeId: data.aweme_id
        })
        const oneWorkResult = await fetchDouyinOneWork(data)
        const VideoData: DouyinWorkResult = oneWorkResult.workData
        recordFailureTraceStep('douyin.work.fetch.success', {
          awemeId: data.aweme_id,
          awemeType: VideoData.data.aweme_detail?.aweme_type,
          isSlides: VideoData.data.aweme_detail?.is_slides,
          source: oneWorkResult.source,
          subtype: oneWorkResult.htmlWork.subtype
        })

        if (VideoData.data.aweme_detail === null) {
          recordFailureTraceStep('douyin.work.detail.empty', {
            awemeId: data.aweme_id
          })
          throw new Error('获取作品详情失败，可能是因为该作品已被删除或设置为私密。')
        }
        recordFailureTraceStep('douyin.work.parsed-post.start', {
          awemeId: VideoData.data.aweme_detail.aweme_id
        })
        const parsedPost = await resolveDouyinParsedPostFromWorkData(
          VideoData.data.aweme_detail.share_url || `https://www.douyin.com/video/${VideoData.data.aweme_detail.aweme_id}`,
          VideoData,
          data
        )
        recordFailureTraceStep('douyin.work.parsed-post.success', {
          awemeId: VideoData.data.aweme_detail.aweme_id,
          title: parsedPost.title,
          subtype: parsedPost.subtype
        })
        // 根据 API 返回的数据判断作品类型，而不是依赖 URL
        const awemeDetail = VideoData.data.aweme_detail as Record<string, any>
        const aweme_type = VideoData.data.aweme_detail.aweme_type
        const isArticle = aweme_type === 163
        const isVideo = isDouyinVideoWorkType(aweme_type)
        const shouldSendComments = isArticle
          ? cfg.article.sendContent.includes('comment')
          : isVideo
            ? cfg.video.sendContent.includes('comment')
            : cfg.gallery.sendContent.includes('comment')
        const plainTitleType = isArticle ? 'article' : isVideo ? 'video' : 'image'
        await replyPlainVideoTitle(
          this.e,
          this.plainVideoTitle,
          parsedPost.title,
          parsedPost.author?.name,
          plainTitleType
        )

        const CommentsData = shouldSendComments
          ? await this.amagi.douyin.fetcher.fetchWorkComments({
            aweme_id: data.aweme_id,
            number: cfg.comment.limit,
            typeMode: 'strict'
          })
          : null
        this.is_slides = VideoData.data.aweme_detail.is_slides === true
        let g_video_url = ''
        let g_video_backup_urls: string[] = []
        let g_title
        let imagenum = 0
        if (isArticle) {
          imagenum = await this.replyDouyinArticlePrimary(awemeDetail, parsedPost, cfg.article, cfg.textForward)
        } else if (!isVideo) {
          imagenum = await this.replyDouyinGalleryWork(awemeDetail, parsedPost, data.aweme_id, cfg.gallery, cfg.textForward)
        }

        /** 视频 */
        let FPS: number | undefined
        const sendvideofile = true
        type VideoType = DyVideoWork['aweme_detail']['video']
        let video: VideoType | null = null
        let selectedVideo: dyVideo | undefined
        let videoSource: string[] = []
        if (isVideo) {
          // 视频地址特殊判断：play_addr_h264、play_addr、
          video = VideoData.data.aweme_detail.video as VideoType
          const bitrates = video.bit_rate?.filter(item => item?.play_addr?.url_list?.length || item?.play_addr?.uri) ?? []

          logger.debug(`开始排除不符合条件的视频分辨率；\n
              共拥有${logger.yellow(bitrates.length)}个视频源\n
              视频ID：${logger.green(VideoData.data.aweme_detail.aweme_id)}\n
              分享链接：${logger.green(VideoData.data.aweme_detail.share_url)}
              `)
          selectedVideo = douyinProcessVideos(
            bitrates,
            cfg.video.quality,
            cfg.video.maxAutoSize
          )[0]
          FPS = selectedVideo?.FPS
          const selectedAddress = selectedVideo?.play_addr
          const h264Address = video.play_addr_h264
          const matchesSelected = (address?: { uri?: string, url_list?: string[] }) => Boolean(selectedAddress && address && (
            (selectedAddress.uri && selectedAddress.uri === address.uri) ||
            address.url_list?.some(url => selectedAddress.url_list?.includes(url))
          ))
          const source = selectedVideo
            ? {
              bit_rate: [selectedVideo],
              play_addr: matchesSelected(video.play_addr) ? video.play_addr : undefined,
              play_addr_h264: !isDouyinHevcSource(selectedVideo) && matchesSelected(h264Address) ? h264Address : undefined
            }
            : h264Address?.uri || h264Address?.url_list?.length ? { play_addr_h264: h264Address } : { play_addr: video.play_addr }
          const downloadCandidates = await this.resolveDownloadCandidates(
            source,
            `作品 ${data.aweme_id} 主视频`
          )
          g_video_url = downloadCandidates.videoUrl
          g_video_backup_urls = downloadCandidates.backupUrls
          videoSource = [
            selectedVideo?.gear_name ?? 'default',
            selectedVideo ? (isDouyinHevcSource(selectedVideo) ? 'hevc' : 'h264') : 'auto',
            String(selectedVideo?.bit_rate ?? 0),
            String(selectedAddress?.data_size ?? 0),
            selectedAddress?.file_hash || normalizeDouyinVideoUri(selectedAddress?.uri ?? source.play_addr_h264?.uri ?? source.play_addr?.uri)
          ]
          const title = (VideoData.data.aweme_detail.preview_title || parsedPost.title).substring(0, 80).replace(/[\\/:*?"<>|\r\n]/g, ' ') // video title
          g_title = title
        }
        const selectedVideoAddr = selectedVideo?.play_addr
        const videoIdentity = buildDouyinMediaCacheIdentity(buildDouyinWorkMediaBaseKey(data.aweme_id, `video:${videoSource.join(':')}`))
        const mp4size = selectedVideoAddr?.data_size === undefined ? '' : (selectedVideoAddr.data_size / (1024 * 1024)).toFixed(2)

        if (isVideo) {
          const longTitleText = resolveDouyinWorkDisplayText(awemeDetail, parsedPost.title)
          const shouldSendLongTitleFullText = cfg.video.longTitleFullText &&
            shouldUseDouyinLongTextCard(
              awemeDetail,
              longTitleText,
              cfg.video.longTitleThreshold
            )

          if (shouldSendLongTitleFullText) {
            if (cfg.video.infoMode === 'text') {
              await this.e.reply(longTitleText)
            } else {
              const longTextCard = await Render(this.e, 'douyin/long-text-work', await resolveDouyinLongTextWorkData(
                awemeDetail,
                {
                  title: longTitleText,
                  createTime: this.formatDouyinWorkCreateTime(awemeDetail.create_time),
                  shareUrl: awemeDetail.share_url
                }
              ))
              await replyRenderedImages(this.e, longTextCard)
            }
          } else if (cfg.video.sendContent.includes('info')) {
            if (cfg.video.infoMode === 'text') {
              const cover = cfg.video.textFields.includes('cover')
                ? await resolveDouyinImageForRender(getWorkCoverCandidates(getWorkTypeInfo(awemeDetail), awemeDetail), { output: 'onebot' })
                : undefined
              const coverUrl = cover && !cover.startsWith('base64://') ? await processImageUrl(cover, VideoData.data.aweme_detail.desc) : cover
              const { digg_count, share_count, collect_count, comment_count, recommend_count } = VideoData.data.aweme_detail.statistics
              const replyContent = buildParsedPostTextModeReply(parsedPost, cfg.video.textFields, {
                coverUrl,
                statsText: formatVideoStats(digg_count, share_count, collect_count, comment_count, recommend_count)
              })

              if (replyContent.length > 0) {
                await this.e.reply(replyContent)
              }
            } else {
              await this.sendDouyinVideoInfoCard(awemeDetail, true)
            }
          }
        }

        const sendCommentContent = async () => {
          if (!shouldSendComments) return
          if (!CommentsData) {
            throw new Error('评论配置已启用，但未获取到评论数据。')
          }
          const EmojiData = await this.amagi.douyin.fetcher.fetchEmojiList({ typeMode: 'strict' })
          const list = Emoji(EmojiData.data)
          const douyinCommentsRes = await douyinComments(CommentsData, list)
          if (!douyinCommentsRes.CommentsData.length) {
            await this.e.reply('这个作品没有评论 ~')
          } else {
            const suggest: string[] = []
            if (VideoData.data.aweme_detail?.suggest_words?.suggest_words) {
              for (const item of VideoData.data.aweme_detail.suggest_words.suggest_words) {
                if (item.words && item.scene === 'comment_top_rec') {
                  for (const v of item.words) {
                    v.word && suggest.push(v.word)
                  }
                }
              }
            }
            const aweme = VideoData.data.aweme_detail
            const img = await Render(this.e, 'douyin/comment',
              {
                Type: isArticle ? '文章' : isVideo ? '视频' : this.is_slides ? '合辑' : '图集',
                CommentsData: douyinCommentsRes.CommentsData,
                CommentLength: douyinCommentsRes.CommentsData.length ?? 0,
                share_url: isVideo
                  ? getDouyinShareableVideoUrl(aweme.video)
                  : `https://www.douyin.com/${isArticle ? 'article' : 'note'}/${aweme.aweme_id}`,
                VideoSize: mp4size,
                VideoFPS: FPS,
                ImageLength: imagenum,
                Region: aweme.region,
                suggestWrod: suggest,
                Resolution: selectedVideoAddr ? `${selectedVideoAddr.width} x ${selectedVideoAddr.height}` : null,
                maxDepth: 6,
                Author: aweme.author.nickname,
                AuthorAvatar: await resolveDouyinImageForRender(getDouyinAvatarCandidates(aweme.author.avatar_thumb)) ?? '',
                Statistics: {
                  digg_count: aweme.statistics.digg_count,
                  comment_count: aweme.statistics.comment_count,
                  share_count: aweme.statistics.share_count,
                  collect_count: aweme.statistics.collect_count
                },
                CreateTime: aweme.create_time
              }
            )
            const messageElements = []
            if (cfg.comment.collectImages && douyinCommentsRes.image_url.length > 0) {
              for (const [index, v] of douyinCommentsRes.image_url.entries()) {
                const url = toDouyinOneBotImage(v)
                const imageUrl = url.startsWith('base64://') ? url : await processImageUrl(url, VideoData.data.aweme_detail.desc, index)
                messageElements.push(segment.image(imageUrl))
              }
              const identity = this.getForwardIdentity()
              const res = common.makeForward(messageElements, identity.id, identity.name)
              await sendForwardAndRecordLongTaskCompletionAnchor(this.e, res, {
                source: '评论图片收集',
                summary: `查看${messageElements.length}张图片`,
                prompt: '抖音评论解析结果',
                news: [{ text: '点击查看解析结果' }]
              })
            }
            await replyRenderedImages(this.e, img)
          }
        }

        /** 发送视频 */
        if (sendvideofile && isVideo && cfg.video.sendContent.includes('video')) {
          // 获取弹幕数据（如果开启弹幕烧录）
          let danmakuList: DouyinDanmakuElem[] = []
          if ((this.forceBurnDanmaku || cfg.video.danmaku.burn) && video) {
            try {
              const duration = video.duration // 视频时长（毫秒）
              logger.debug(`[抖音] 视频时长: ${duration}ms, 开始获取弹幕数据`)
              const danmakuData = await this.amagi.douyin.fetcher.fetchDanmakuList({
                aweme_id: data.aweme_id,
                duration,
                typeMode: 'strict'
              })
              if (danmakuData.data?.danmaku_list) {
                danmakuList = danmakuData.data.danmaku_list
                logger.debug(`[抖音] 获取到 ${danmakuList.length} 条弹幕`)
              }
            } catch (err) {
              logger.warn('[抖音] 获取弹幕失败，将不烧录弹幕', err)
            }
          }

          // 如果需要烧录弹幕，先下载视频再烧录
          if ((this.forceBurnDanmaku || cfg.video.danmaku.burn) && danmakuList.length > 0) {
            const videoFile = await downloadFile(g_video_url, {
              title: `Douyin_V_tmp_${Date.now()}.mp4`,
              headers: { ...baseHeaders, Referer: 'https://www.douyin.com' },
              backupUrls: g_video_backup_urls,
              networkOptions: douyinCdnNetworkOptions,
              cacheIdentity: videoIdentity
            })
            if (videoFile.filepath) {
              const resultPath = Common.tempDri.video + `Douyin_Result_${Date.now()}.mp4`
              logger.mark(`[抖音] 开始烧录 ${danmakuList.length} 条弹幕...`)
              const success = await burnDouyinDanmaku(videoFile.filepath, danmakuList, resultPath, {
                danmakuArea: cfg.video.danmaku.area,
                verticalMode: cfg.video.danmaku.verticalMode,
                videoCodec: cfg.video.danmaku.codec,
                encodePreset: Config.upload.compressPreset,
                customEncodeArgs: Config.upload.compressCustomArgs,
                danmakuFontSize: cfg.video.danmaku.fontSize,
                danmakuOpacity: cfg.video.danmaku.opacity
              })
              if (success) {
                const filePath = Common.tempDri.video + `${Config.app.removeCache ? 'tmp_' + Date.now() : g_title}.mp4`
                fs.renameSync(resultPath, filePath)
                await Common.removeFile(videoFile.filepath, true)
                const stats = fs.statSync(filePath)
                const fileSizeInMB = Number((stats.size / (1024 * 1024)).toFixed(2))
                await uploadFile(this.e, { filepath: filePath, totalBytes: fileSizeInMB, originTitle: g_title || '' }, '', {
                  forceH264: true,
                  sourceIsByteVC1: cfg.video.danmaku.codec === 'h265'
                })
              } else {
                await Common.removeFile(videoFile.filepath, true)
              }
            }
          } else {
            // 不烧录弹幕，直接下载发送
            await downloadVideo(
              this.e,
              {
                video_url: g_video_url,
                backupUrls: g_video_backup_urls,
                knownFileSizeBytes: selectedVideoAddr?.data_size,
                title: {
                  timestampTitle: `tmp_${Date.now()}.mp4`,
                  originTitle: `${g_title}.mp4`
                },
                headers: {
                  ...baseHeaders,
                  Referer: 'https://www.douyin.com'
                },
                networkOptions: douyinCdnNetworkOptions,
                cacheIdentity: videoIdentity
              },
              {
                message_id: this.e.messageId,
                forceH264: true,
                sourceIsByteVC1: isDouyinHevcSource(selectedVideo)
              }
            )
          }
        }
        await sendCommentContent()
        return true
      }

      case 'user_dynamic': {
        const rawData = await this.amagi.douyin.fetcher.fetchUserVideoList({
          sec_uid: data.sec_uid,
          typeMode: 'strict'
        })
        const userProfileData = await this.amagi.douyin.fetcher.fetchUserProfile({
          sec_uid: data.sec_uid,
          typeMode: 'strict'
        })

        const user = userProfileData.data.user

        // 转换视频列表数据
        const displayVideos: UserVideoListData['videos'] = await Promise.all(rawData.data.aweme_list.slice(0, 16).map(async (aweme, index) => {
          const isVideo = isDouyinVideoWorkType(aweme.aweme_type) || aweme.media_type === 0

          return {
            aweme_id: aweme.aweme_id,
            is_top: aweme.is_top === 1,
            title: aweme.desc || aweme.item_title || '无标题',
            cover: await getWorkCoverUrl(getWorkTypeInfo(aweme), aweme),
            duration: aweme.video?.duration || 0,
            create_time: aweme.create_time,
            statistics: {
              like_count: aweme.statistics.digg_count,
              comment_count: aweme.statistics.comment_count,
              share_count: aweme.statistics.share_count,
              collect_count: aweme.statistics.collect_count
            },
            is_video: isVideo,
            index: index + 1,
            music: aweme.music
              ? {
                title: aweme.music.title || '',
                author: aweme.music.author || ''
              }
              : undefined
          }
        }))

        const timeoutSeconds = 120

        // 渲染视频列表页面
        const img = await Render(this.e, 'douyin/user_profile', {
          user: {
            head_image: await resolveDouyinImageForRender(user.cover_and_head_image_info.profile_cover_list[0]?.cover_url?.url_list ?? []) ?? null,
            nickname: user.nickname,
            short_id: user.unique_id === '' ? user.short_id : user.unique_id,
            avatar: await resolveDouyinImageForRender(getDouyinAvatarCandidates(user.avatar_larger, user.avatar_thumb)) ?? '',
            signature: user.signature,
            follower_count: user.follower_count,
            following_count: user.following_count,
            total_favorited: user.total_favorited,
            verified: !!user.custom_verify || !!user.enterprise_verify_reason,
            ip_location: user.ip_location
          },
          videos: displayVideos,
          timeoutSeconds
        })

        await replyRenderedImages(this.e, img)

        if (this.getDiagnosticReplyOptions()) return true
        logger.debug(`等待用户选择视频，开始计时，${timeoutSeconds}秒后终止等待...`)
        const context = await karin.ctx(this.e, { 
          throwOnTimeout: false, 
          time: timeoutSeconds
        })
        if (!context) {
          await this.e.reply(`${timeoutSeconds} 秒内没收到作品序号，已取消后续操作`)
          return true
        }
        if (context) {
          const num = parseInt(context.msg.trim())
          if (!isNaN(num) && num >= 1 && num <= displayVideos.length) {
            const emojiManager = new EmojiReactionManager(context)
            let processingTimer: NodeJS.Timeout | null = null
            let successTimer: NodeJS.Timeout | null = null

            await emojiManager.add('EYES')
            processingTimer = setTimeout(() => {
              emojiManager.add('PROCESSING').catch(() => { })
            }, 1500)

            try {
              const target = displayVideos[num - 1]
              const targetData: DouyinIdData = {
                type: 'one_work',
                aweme_id: target.aweme_id
              }
              const dy = new DouYin(context, targetData)
              await dy.DouyinHandler(targetData)

              successTimer = setTimeout(() => {
                emojiManager.replace('PROCESSING', 'SUCCESS').catch(() => { })
              }, 1500)
            } catch (error) {
              if (processingTimer) clearTimeout(processingTimer)
              if (successTimer) clearTimeout(successTimer)

              const processingEmojiId = getEmojiId(context, 'PROCESSING')
              if (emojiManager.has(processingEmojiId)) {
                await emojiManager.remove('PROCESSING')
              }
              await emojiManager.add('ERROR')
              throw error
            }
          }
        }
        return true
      }
      case 'music_work': {
        const MusicData = await this.amagi.douyin.fetcher.fetchMusicInfo({
          music_id: data.music_id,
          typeMode: 'strict'
        })
        const music = MusicData.data.music_info
        const musicUrl = music.play_url?.uri
        if (cfg.music.sendContent.includes('info')) {
          const user = await this.fetchOptionalUserProfile(music.sec_uid, '音乐人账号资料')
          const author = [music.original_musician_display_name, music.owner_nickname, music.author, user?.nickname]
            .map(name => name?.trim()).find(Boolean) ?? '未知音乐人'
          const fans = nonnegativeMusicNumber(user?.mplatform_followers_count ?? user?.follower_count)
          const followingCount = nonnegativeMusicNumber(user?.following_count)
          const totalFavorited = nonnegativeMusicNumber(user?.total_favorited)
          const userShortId = user?.unique_id?.trim() || user?.short_id?.trim()
          const img = await Render(this.e, 'douyin/musicinfo', {
            image_url: await resolveDouyinImageForRender(getDouyinAvatarCandidates(music.cover_hd, music.cover_large, music.cover_medium)) ?? '',
            desc: music.title,
            music_id: music.id.toString(),
            create_time: Time(0),
            user_count: Count(music.user_count),
            duration: nonnegativeMusicNumber(music.duration),
            is_pgc: typeof music.is_pgc === 'boolean' ? music.is_pgc : undefined,
            material_use_count: nonnegativeMusicNumber(music.material_use_count),
            cover_color_hsv: readCoverColorHsv(music.cover_color_hsv),
            has_author_profile: Boolean(user?.uid || user?.sec_uid || user?.nickname || userShortId ||
              fans !== undefined || followingCount !== undefined || totalFavorited !== undefined),
            avater_url: await resolveDouyinImageForRender(getDouyinAvatarCandidates(music.avatar_large, user?.avatar_larger, user?.avatar_thumb)) ?? '',
            fans,
            following_count: followingCount,
            total_favorited: totalFavorited,
            user_shortid: userShortId,
            share_url: musicUrl ?? '',
            username: author
          })
          await replyRenderedImages(this.e, img)
        }
        if (!cfg.music.sendContent.includes('audio')) return true
        if (!musicUrl) {
          await this.e.reply('解析错误！该音乐抖音未提供下载链接，无法下载', { reply: true })
          return true
        }
        if (this.shouldSendParseTip()) await this.e.reply(`正在上传 ${music.title}`)
        const musicFile = await downloadFile(musicUrl, {
          title: `Douyin_Music_${Date.now()}.mp3`,
          headers: this.headers
        })
        if (musicFile.filepath) {
          const musicBase64 = `base64://${fs.readFileSync(musicFile.filepath).toString('base64')}`
          await this.e.reply(segment.record(musicBase64, false))
          await Common.removeFile(musicFile.filepath, true)
        }
        return true
      }
      case 'live_room_detail': {
        const directRoomId = typeof data.room_id === 'string' ? data.room_id.trim() : ''
        const isWebcastReflow = data.source === 'webcast_reflow'
        let user: any
        let roomData: any
        let webRid = isWebcastReflow ? '' : directRoomId
        let roomId = directRoomId
        let notLiveName = '该用户'

        if (data.sec_uid && !directRoomId) {
          const UserInfoData = await this.amagi.douyin.fetcher.fetchUserProfile({
            sec_uid: data.sec_uid,
            typeMode: 'strict'
          })

          user = UserInfoData.data.user
          notLiveName = user?.nickname || '用户'
          if (user?.live_status !== 1) {
            await this.e.reply(`「${notLiveName}」\n未开播，正在休息中~`)
            return true
          }

          if (user.room_data) {
            try {
              roomData = JSON.parse(user.room_data)
            } catch (error) {
              logger.warn(`[Douyin] 直播间 room_data 解析失败: ${error instanceof Error ? error.message : String(error)}`)
            }
          } else {
            logger.error('未获取到直播间信息！')
          }

          webRid = String(roomData?.owner?.web_rid ?? user.room_id_str ?? '').trim()
          roomId = String(user.room_id_str ?? webRid).trim()
        }

        if (!roomId || (!webRid && !isWebcastReflow)) {
          await this.e.reply('未获取到直播间信息！')
          return true
        }

        const liveInfoHeaders = buildDouyinLiveInfoHeaders({
          userAgent: String((this.headers as Record<string, unknown>)?.['User-Agent'] ?? (baseHeaders as Record<string, unknown> | undefined)?.['User-Agent'] ?? ''),
          cookie: Config.cookies.douyin
        })
        let live_data: any
        if (isWebcastReflow) {
          live_data = await fetchDouyinLiveDataFromReflow({
            roomId,
            headers: liveInfoHeaders,
            onFreshFetchError: (error, resolvedWebRid) => {
              logger.warn(`[Douyin] reflow 直播间实时接口失败，使用 room_id 兜底数据: web_rid=${resolvedWebRid}, ${error instanceof Error ? error.message : String(error)}`)
            }
          })
        } else {
          try {
            live_data = await fetchDouyinLiveWebEnterInfo(roomId, webRid, liveInfoHeaders)
          } catch (error) {
            logger.warn(`[Douyin] 直播间实时接口失败，尝试 Amagi 接口: ${error instanceof Error ? error.message : String(error)}`)
            try {
              live_data = await this.amagi.douyin.fetcher.fetchLiveRoomInfo({
                room_id: roomId,
                web_rid: webRid,
                typeMode: 'strict'
              })
            } catch (amagiError) {
              logger.warn(`[Douyin] 直播间详情接口失败，尝试 room_id reflow 兜底: ${amagiError instanceof Error ? amagiError.message : String(amagiError)}`)
              live_data = await fetchDouyinLiveReflowInfo(roomId, liveInfoHeaders)
            }
          }
        }
        const liveContainer = getDouyinLiveContainer(live_data)
        const liveItem: any = getDouyinLiveItem(live_data)

        if (!liveItem) {
          await this.e.reply(`「${notLiveName}」\n未开播，正在休息中~`)
          return true
        }

        const owner = liveItem.owner ?? {}
        user = user ?? liveContainer?.user ?? owner
        notLiveName = user?.nickname || owner?.nickname || notLiveName
        webRid = webRid || String(owner?.web_rid ?? liveItem.web_rid ?? '').trim()
        roomId = roomId || String(liveItem.id_str ?? liveItem.id ?? '').trim()
        const displayRoomId = webRid || roomId

        if (!isDouyinLiveStatusActive(liveItem)) {
          await this.e.reply(`「${notLiveName}」\n未开播，正在休息中~`)
          return true
        }

        await replyPlainVideoTitle(this.e, this.plainVideoTitle, liveItem.title, user?.nickname || owner?.nickname, 'live')

        //@ts-ignore
        const streamExtra = liveItem.stream_url?.extra
        const resolution = streamExtra
          //@ts-ignore
          ? `${streamExtra.width}x${streamExtra.height}`
          //@ts-ignore
          : liveItem.stream_url?.default_resolution || ''
        const roomViewerDisplay = liveItem.room_view_stats?.display_value
        const onlineViewers = typeof roomViewerDisplay === 'string' && roomViewerDisplay.trim()
          ? roomViewerDisplay
          : Count(Number(roomViewerDisplay))

        if (cfg.live.sendContent.includes('info')) {
          const img = await Render(this.e, 'douyin/live', {
            image_url: await resolveDouyinImageForRender(liveItem.cover?.url_list ?? []) ?? '',
            text: liveItem.title,
            partition_title: (liveContainer as any)?.partition_road_map?.partition?.title || '未知分区',
            room_id: displayRoomId,
            online_viewers: onlineViewers,
            total_viewers: liveItem.stats?.total_user_str || '刚开播无法获取',
            username: user?.nickname || owner?.nickname || '未知用户',
            avater_url: await resolveDouyinImageForRender(getDouyinAvatarCandidates(
              user?.avatar_larger, user?.avatar_large, user?.avatar_thumb,
              owner?.avatar_larger, owner?.avatar_large, owner?.avatar_thumb
            )) ?? '',
            fans: Count(Number(user?.follower_count ?? user?.follow_info?.follower_count ?? owner?.follow_info?.follower_count ?? 0)),
            share_url: 'https://live.douyin.com/' + displayRoomId,
            dynamicTYPE: '直播间信息',
            //@ts-ignore
            like_count: Count(Number(liveItem.like_count || 0)),
            //@ts-ignore
            user_count_str: liveItem.user_count_str || '',
            resolution,
            //@ts-ignore
            signature: user?.signature || owner?.signature || '',
            //@ts-ignore
            city: user?.city || owner?.city || '',
            //@ts-ignore
            aweme_count: Count(Number(user?.aweme_count || owner?.aweme_count || 0)),
            //@ts-ignore
            following_count: Count(Number(user?.following_count || owner?.following_count || 0)),
            //@ts-ignore
            total_favorited: Count(Number(user?.total_favorited || owner?.total_favorited || 0)),
            //@ts-ignore
            has_commerce_goods: liveItem.has_commerce_goods || false
          })
          await replyRenderedImages(this.e, img)
        }
        if (cfg.live.sendContent.includes('record')) {
          const durationSeconds = normalizeDouyinLiveRecordSeconds(cfg.live.recordSeconds)
          const liveQuality = normalizeDouyinLiveQuality(cfg.live.quality)
          const recordHeaders = buildDouyinLiveRecordHeaders({
            userAgent: String((this.headers as Record<string, unknown>)?.['User-Agent'] ?? (baseHeaders as Record<string, unknown> | undefined)?.['User-Agent'] ?? ''),
            cookie: Config.cookies.douyin
          })

          const safeTitle = String(liveItem.title ?? '').substring(0, 50).replace(/[\\/:*?"<>|\r\n\s]/g, ' ')
          const outputPath = Common.tempDri.video + `Douyin_Live_${displayRoomId}_${Date.now()}.mp4`
          let stats: fs.Stats
          try {
            const stream = selectDouyinLiveStream(liveItem, liveQuality) ?? selectDouyinLiveStream(live_data, liveQuality)
            if (!stream) {
              await this.e.reply('未获取到可用的抖音直播流，已跳过直播片段录制。')
              return true
            }

            await this.e.reply(`开始录制抖音直播片段，时长 ${durationSeconds} 秒，清晰度 ${stream.quality}。`)
            const success = await recordDouyinLiveStream({
              streamUrl: stream.url,
              outputPath,
              durationSeconds,
              headers: recordHeaders
            })

            if (!success) {
              await this.e.reply('抖音直播片段录制失败，请稍后再试。')
              return true
            }
            stats = fs.statSync(outputPath)
          } catch (error) {
            logger.warn(`[Douyin] 直播片段录制失败: ${error instanceof Error ? error.message : String(error)}`)
            await this.e.reply('抖音直播片段录制失败，请稍后再试。')
            return true
          }

          const fileSizeInMB = Number((stats.size / (1024 * 1024)).toFixed(2))
          if (Config.upload.usefilelimit && !Config.upload.compress && stats.size > Number(Config.upload.filelimit) * 1024 * 1024) {
            await Common.removeFile(outputPath, true)
            await this.e.reply(`直播片段大小为 ${fileSizeInMB} MB，超过上传上限 ${Config.upload.filelimit} MB，已跳过上传。`)
            return true
          }
          await uploadFile(this.e, {
            filepath: outputPath,
            totalBytes: fileSizeInMB,
            originTitle: `抖音直播_${safeTitle || displayRoomId}`
          }, '')
        }
        return true
      }
      default:
        throw new Error(`暂不支持解析的抖音作品类型: ${String(this.type)}`)
    }
  }
}

export const douyinProcessVideos = (videos: dyVideo[], videoQuality: string, maxAutoVideoSize?: number): dyVideo[] => {
  // 首先过滤掉所有 format 为 'dash' 的视频
  const mp4Videos = videos.filter(video => video.format !== 'dash')

  if (mp4Videos.length === 0) {
    logger.warn('没有找到可用的 mp4 格式视频')
    return videos.slice(0, 1) // 返回第一个视频作为备选
  }

  logger.debug(`过滤后剩余 ${mp4Videos.length} 个 mp4 格式视频`)

  // 定义画质等级映射，根据 gear_name 判断画质
  const getQualityLevel = (gearName: string): string => {
    // 4K 画质
    if (gearName.includes('lowest_4') || gearName.includes('2160')) return '4k'
    // 2K/1440p 画质  
    if (gearName.includes('1440') || gearName.includes('2k')) return '2k'
    // 1080p 画质
    if (gearName.includes('1080')) return '1080p'
    // 720p 画质
    if (gearName.includes('720')) return '720p'
    // 540p 画质
    if (gearName.includes('540')) return '540p'
    // 默认返回 540p
    return '540p'
  }

  // 按画质分组，并在每组内按文件大小排序（大的在前）
  const videosByQuality = new Map<string, dyVideo[]>()

  mp4Videos.forEach(video => {
    const quality = getQualityLevel(video.gear_name ?? '')
    if (!videosByQuality.has(quality)) {
      videosByQuality.set(quality, [])
    }
    videosByQuality.get(quality)!.push(video)
  })

  // 对每个画质组内的视频按文件大小排序（大的在前）
  videosByQuality.forEach((videos) => {
    videos.sort((a, b) => Number(isDouyinHevcSource(a)) - Number(isDouyinHevcSource(b)) ||
      b.play_addr.data_size - a.play_addr.data_size)
  })

  // 如果是自动模式
  if (videoQuality === 'adapt') {
    const sizeLimitBytes = (maxAutoVideoSize || Config.upload.filelimit) * 1024 * 1024

    // 按画质优先级排序：4k > 2k > 1080p > 720p > 540p
    const qualityPriority = ['4k', '2k', '1080p', '720p', '540p']

    for (const quality of qualityPriority) {
      const qualityVideos = videosByQuality.get(quality)
      if (qualityVideos && qualityVideos.length > 0) {
        // 选择该画质下文件大小最大但不超过限制的视频
        const suitableVideo = qualityVideos.find(video => video.play_addr.data_size <= sizeLimitBytes)
        if (suitableVideo) {
          logger.debug(`自动选择画质: ${quality}, 文件大小: ${(suitableVideo.play_addr.data_size / (1024 * 1024)).toFixed(2)}MB`)
          return [suitableVideo]
        }
      }
    }

    // 如果没有找到符合大小限制的视频，选择最小的视频
    let smallestVideo = mp4Videos[0]
    mp4Videos.forEach(video => {
      if (video.play_addr.data_size < smallestVideo.play_addr.data_size) {
        smallestVideo = video
      }
    })
    logger.debug(`未找到符合大小限制的视频，选择最小视频: ${(smallestVideo.play_addr.data_size / (1024 * 1024)).toFixed(2)}MB`)
    return [smallestVideo]
  }

  // 固定画质模式
  const targetQuality = videoQuality
  const targetVideos = videosByQuality.get(targetQuality)

  if (targetVideos && targetVideos.length > 0) {
    // 选择该画质下文件大小最大的视频
    logger.debug(`选择固定画质: ${targetQuality}, 文件大小: ${(targetVideos[0].play_addr.data_size / (1024 * 1024)).toFixed(2)}MB`)
    return [targetVideos[0]]
  }

  // 如果没有找到目标画质，选择最接近的画质
  const qualityPriority = ['4k', '2k', '1080p', '720p', '540p']
  const targetIndex = qualityPriority.indexOf(targetQuality)

  // 先尝试向下找（更低画质）
  for (let i = targetIndex + 1; i < qualityPriority.length; i++) {
    const fallbackVideos = videosByQuality.get(qualityPriority[i])
    if (fallbackVideos && fallbackVideos.length > 0) {
      logger.debug(`目标画质 ${targetQuality} 不可用，降级到: ${qualityPriority[i]}`)
      return [fallbackVideos[0]]
    }
  }

  // 再尝试向上找（更高画质）
  for (let i = targetIndex - 1; i >= 0; i--) {
    const fallbackVideos = videosByQuality.get(qualityPriority[i])
    if (fallbackVideos && fallbackVideos.length > 0) {
      logger.debug(`目标画质 ${targetQuality} 不可用，升级到: ${qualityPriority[i]}`)
      return [fallbackVideos[0]]
    }
  }

  // 如果都没找到，返回第一个可用视频
  logger.warn('未找到任何匹配的画质，返回默认视频')
  return [mp4Videos[0]]
}

/**
 * 传递整数，返回x小时后的时间
 * @param {number} delay
 * @returns
 */
export const Time = (delay: number): string => {
  const currentDate = new Date()
  currentDate.setHours(currentDate.getHours() + delay)

  const year = currentDate.getFullYear().toString()
  const month = (currentDate.getMonth() + 1).toString()
  const day = String(currentDate.getDate()).padStart(2, '0')
  const hours = String(currentDate.getHours()).padStart(2, '0')
  const minutes = String(currentDate.getMinutes()).padStart(2, '0')
  const seconds = String(currentDate.getSeconds()).padStart(2, '0')

  return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`
}

export const Emoji = (data: DyEmojiList) => {
  const ListArray = []

  for (const i of data.emoji_list) {
    const display_name = i.display_name
    const url = i.emoji_url.url_list[0]

    const Objject = {
      name: display_name,
      url
    }
    ListArray.push(Objject)
  }
  return ListArray
}

/**
 * 格式化视频统计信息为三行，每行两个数据项，并保持对齐
 */
const formatVideoStats = (digg_count: number, share_count: number, collect_count: number, comment_count: number, recommend_count: number): string => {
  // 计算每个数据项的文本
  const diggText = `❤ 点赞: ${Count(digg_count)}`
  const shareText = `🔄 转发: ${Count(share_count)}`
  const collectText = `⭐ 收藏: ${Count(collect_count)}`
  const commentText = `💬 评论: ${Count(comment_count)}`
  const recommendText = `👍 推荐: ${Count(recommend_count)}`

  // 找出第一列中最长的项的长度
  const firstColItems = [diggText, shareText]
  const maxFirstColLength = Math.max(...firstColItems.map(item => getStringDisplayWidth(item)))

  // 构建三行文本，确保第二列对齐
  const line1 = alignTwoColumns(diggText, shareText, maxFirstColLength)
  const line2 = alignTwoColumns(collectText, commentText, maxFirstColLength)
  const line3 = alignTwoColumns(recommendText, '', maxFirstColLength)

  return `${line1}\n${line2}\n${line3}`
}

/**
 * 对齐两列文本
 */
const alignTwoColumns = (col1: string, col2: string, targetLength: number): string => {
  // 计算需要添加的空格数量
  const col1Width = getStringDisplayWidth(col1)
  const spacesNeeded = targetLength - col1Width + 5 // 5是两列之间的固定间距

  // 添加空格使两列对齐
  return col1 + ' '.repeat(spacesNeeded) + col2
}

/**
 * 获取字符串在显示时的实际宽度
 * 考虑到不同字符的显示宽度不同（如中文、emoji等）
 */
const getStringDisplayWidth = (str: string): number => {
  let width = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.codePointAt(i)
    if (!code) continue

    // 处理emoji和特殊Unicode字符
    if (code > 0xFFFF) {
      width += 2 // emoji通常占用2个字符宽度
      i++ // 跳过代理对的后半部分
    } else if ( // 处理中文字符和其他全角字符
      (code >= 0x3000 && code <= 0x9FFF) || // 中文字符范围
      (code >= 0xFF00 && code <= 0xFFEF) || // 全角ASCII、全角标点
      code === 0x2026 || // 省略号
      code === 0x2014 || // 破折号
      (code >= 0x2E80 && code <= 0x2EFF) || // CJK部首补充
      (code >= 0x3000 && code <= 0x303F) || // CJK符号和标点
      (code >= 0x31C0 && code <= 0x31EF) || // CJK笔画
      (code >= 0x3200 && code <= 0x32FF) || // 封闭式CJK字母和月份
      (code >= 0x3300 && code <= 0x33FF) || // CJK兼容
      (code >= 0xAC00 && code <= 0xD7AF) || // 朝鲜文音节
      (code >= 0xF900 && code <= 0xFAFF) || // CJK兼容表意文字
      (code >= 0xFE30 && code <= 0xFE4F) // CJK兼容形式
    ) {
      width += 2
    } else if (code === 0x200D || (code >= 0xFE00 && code <= 0xFE0F) || (code >= 0x1F3FB && code <= 0x1F3FF)) { // emoji修饰符和连接符
      width += 0 // 这些字符不增加宽度，它们是修饰符
    } else { // 普通ASCII字符
      width += 1
    }
  }
  return width
}
