import { randomUUID } from 'node:crypto'
import fs from 'node:fs'

import { format } from 'date-fns'
import { common, type ImageElement, type Message, segment } from 'node-karin'
import { logger } from 'node-karin'

import {
  Base,
  baseHeaders,
  buildGoogleMotionPhoto,
  Common,
  createPlainVideoTitleContext,
  downloadFile,
  downloadVideo,
  type LiveImageMergeOptions,
  loopVideoWithTransition,
  type PlainVideoTitleContext,
  processImageUrl,
  Render,
  replyPlainVideoTitle,
  replyRenderedImages
} from '@/module'
import { resolveParsedPostWithCache } from '@/module/summaryParse/parsedPostCache'
import { runWithoutGuestCookieRecovery } from '@/module/utils/amagiClient'
import { Config } from '@/module/utils/Config'
import {
  replyAndRecordLongTaskCompletionAnchor,
  sendForwardAndRecordLongTaskCompletionAnchor
} from '@/module/utils/LongTaskCompletionNotify'
import { buildParsedPostVideoDownloadEntries } from '@/platform/parsedPostAdapters'
import { fetchXiaohongshuNoteBundle } from '@/platform/xiaohongshu/noteBundle'

import { buildXiaohongshuRichText, xiaohongshuComments } from './comments'
import { XiaohongshuIdData } from './getID'

// 定义小红书视频流类型
export type XhsVideoStream = {
  height: number
  width: number
  size: number
  video_bitrate: number
  audio_bitrate: number
  fps: number
  master_url: string
  backup_urls: string[]
  video_codec: string
  audio_codec: string
  format: string
  quality_type: string
  stream_desc: string
  duration: number
  avg_bitrate: number
}

const collectXiaohongshuVideoStreams = (
  streamData: unknown,
  codecPriority: string[]
): XhsVideoStream[] => {
  if (!streamData || typeof streamData !== 'object' || Array.isArray(streamData)) return []

  const priority = new Map(codecPriority.map((codec, index) => [codec.toLowerCase(), index]))
  const entries = Object.entries(streamData as Record<string, unknown>)
    .sort(([left], [right]) => {
      const leftPriority = priority.get(left.toLowerCase()) ?? Number.MAX_SAFE_INTEGER
      const rightPriority = priority.get(right.toLowerCase()) ?? Number.MAX_SAFE_INTEGER
      return leftPriority - rightPriority
    })
  const seenUrls = new Set<string>()
  const videos: XhsVideoStream[] = []

  for (const [, candidates] of entries) {
    if (!Array.isArray(candidates)) continue
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue
      const masterUrl = String((candidate as Partial<XhsVideoStream>).master_url ?? '').trim()
      if (!masterUrl || seenUrls.has(masterUrl)) continue
      seenUrls.add(masterUrl)
      videos.push({
        ...(candidate as XhsVideoStream),
        master_url: masterUrl
      })
    }
  }

  return videos
}

const buildXiaohongshuMediaCacheIdentity = (
  noteId: string,
  index: number,
  kind: string
) => ({
  scope: 'media' as const,
  key: `xiaohongshu:note:${String(noteId ?? '').trim()}:image:${index}:${kind}`
})

export class Xiaohongshu extends Base {
  e: Message
  type: XiaohongshuIdData['type']
  plainVideoTitle: PlainVideoTitleContext

  constructor (e: Message, iddata: XiaohongshuIdData, options?: { plainVideoTitle?: PlainVideoTitleContext }) {
    super(e)
    this.e = e
    this.type = iddata?.type
    this.plainVideoTitle = options?.plainVideoTitle ?? createPlainVideoTitleContext(false, '小红书')
  }

  async XiaohongshuHandler (data: XiaohongshuIdData) {
    if (Config.cookies.xiaohongshu === '') {
      throw new Error('我还没有小红书的 Cookies，暂时无法解析呢 ~')
    }
    if (data.type !== 'note' || !data.note_id || !data.xsec_token) {
      throw new Error('未获取到有效的小红书笔记信息')
    }
    Config.app.parseTip && await this.e.reply('检测到小红书链接，开始解析')
    const NoteData = await fetchXiaohongshuNoteBundle({
      note_id: data.note_id,
      xsec_token: data.xsec_token
    })
    let formattedEmojis: ReturnType<typeof XiaohongshuEmoji> | undefined
    const getFormattedEmojis = async () => {
      if (!formattedEmojis) {
        const EmojiList = await this.amagi.xiaohongshu.fetcher.fetchEmojiList({ typeMode: 'strict' })
        formattedEmojis = XiaohongshuEmoji(EmojiList)
      }
      return formattedEmojis
    }
    const noteCard = NoteData.data.data.items?.[0]?.note_card
    if (!noteCard) {
      throw new Error('小红书笔记详情为空')
    }

    const noteImages = noteCard.image_list ?? []
    const noteVideo = noteCard.video
    const { parsedPost } = await resolveParsedPostWithCache({
      platform: 'xiaohongshu',
      url: `https://www.xiaohongshu.com/discovery/item/${data.note_id}?xsec_token=${data.xsec_token}`
    })
    await replyPlainVideoTitle(
      this.e,
      this.plainVideoTitle,
      parsedPost.title,
      parsedPost.author?.name,
      parsedPost.primaryVideo ? 'video' : 'image'
    )

    // 笔记信息
    if (Config.xiaohongshu.sendContent.some(item => item === 'info')) {
      const noteCoverImageUrl = noteCard.image_list?.[0]?.url_default
      if (noteCoverImageUrl) {
        const emojis = await getFormattedEmojis()
        const noteInfoImg = await Render(this.e, 'xiaohongshu/noteInfo',
          {
            title: noteCard.title,
            desc: buildXiaohongshuRichText(
              noteCard.desc,
              emojis,
              [],
              { stripTopicMarker: true }
            ),
            statistics: noteCard.interact_info,
            note_id: noteCard.note_id,
            author: noteCard.user,
            image_url: noteCoverImageUrl,
            time: noteCard.time,
            ip_location: noteCard.ip_location
          }
        )
        await replyRenderedImages(this.e, noteInfoImg)
      }
    }

    const delayCommentUntilAfterVideo = Boolean(noteVideo && Config.xiaohongshu.sendContent.includes('video'))
    const sendCommentContent = async () => {
      if (!Config.xiaohongshu.sendContent.some(item => item === 'comment')) return
      const emojis = await getFormattedEmojis()
      const CommentData = await this.amagi.xiaohongshu.fetcher.fetchNoteComments({
        typeMode: 'strict',
        note_id: data.note_id,
        xsec_token: data.xsec_token
      })

      if (!CommentData.data.data.comments || CommentData.data.data.comments.length === 0) {
        await this.e.reply('这个笔记没有评论 ~')
      } else {
        const processedComments = await xiaohongshuComments(CommentData.data, emojis, {
          note_id: data.note_id,
          xsec_token: data.xsec_token,
          fetchSubComments: options => runWithoutGuestCookieRecovery(() => this.amagi.xiaohongshu.fetcher.fetchSubComments(options))
        })

        const commentListImg = await Render(this.e, 'xiaohongshu/comment',
          {
            Type: noteVideo ? '视频' : '图文',
            AuthorAvatar: noteCard.user.avatar,
            CommentsData: processedComments,
            CommentLength: processedComments.length,
            ImageLength: noteImages.length,
            share_url: `https://www.xiaohongshu.com/discovery/item/${data.note_id}?source=webshare&xhsshare=pc_web&xsec_token=${data.xsec_token}&xsec_source=pc_share`
          }
        )
        await replyRenderedImages(this.e, commentListImg)
      }
    }

    // 评论列表
    if (!delayCommentUntilAfterVideo) {
      await sendCommentContent()
    }
    
    // 图片笔记
    if (!noteVideo && Config.xiaohongshu.sendContent.includes('image')) {
      const processedImages: Array<ImageElement | ReturnType<typeof segment.video>> = []
      const tempPaths: string[] = []
      const taskId = randomUUID()
      let hasGeneratedLivePhoto = false
      const livePhotoMode = Config.app.livePhotoMode ?? 'video_and_livephoto'
      const shouldGenerateVideo = livePhotoMode === 'video_and_livephoto' || livePhotoMode === 'video_only'
      const shouldGenerateLivePhoto = livePhotoMode === 'video_and_livephoto' || livePhotoMode === 'livephoto_only'
      const headers = { ...baseHeaders, Referer: 'https://www.xiaohongshu.com', Cookie: Config.cookies.xiaohongshu }
      let bgmContext: LiveImageMergeOptions['context']

      try {
        for (const [index, item] of noteImages.entries()) {
          const liveVideo = item.live_photo && (shouldGenerateVideo || shouldGenerateLivePhoto)
            ? xiaohongshuGetLivePhotoVideo(item.stream)
            : null
          if (liveVideo) {
            try {
              const staticName = `static_${taskId}_${index}.jpg`
              const staticPath = Common.tempDri.images + staticName
              tempPaths.push(staticPath)
              const staticImg = await downloadFile(item.url_default, {
                title: staticName,
                filepath: staticPath,
                headers,
                cacheIdentity: buildXiaohongshuMediaCacheIdentity(data.note_id, index, 'static-image')
              })

              const liveName = `livephoto_${taskId}_${index}.mp4`
              const livePath = Common.tempDri.video + liveName
              tempPaths.push(livePath)
              const livePhoto = await downloadFile(liveVideo.master_url, {
                title: liveName,
                filepath: livePath,
                headers,
                cacheIdentity: buildXiaohongshuMediaCacheIdentity(data.note_id, index, 'live-video')
              })

              if (shouldGenerateVideo) {
                const outputPath = Common.tempDri.video + `xhs_live_${taskId}_${index}.mp4`
                tempPaths.push(outputPath)
                const result = await loopVideoWithTransition({
                  inputPath: livePhoto.filepath,
                  outputPath,
                  loopCount: 3,
                  staticImagePath: staticImg.filepath,
                  transitionEnabled: true,
                  mergeMode: 'continuous',
                  context: bgmContext
                })
                if (!result.success) throw new Error('实况图视频转码失败')
                bgmContext = result.context ?? bgmContext
                const video = Config.upload.videoSendMode === 'base64'
                  ? `base64://${(await fs.promises.readFile(outputPath)).toString('base64')}`
                  : `file://${outputPath}`
                processedImages.push(segment.video(video))
              }

              if (shouldGenerateLivePhoto) {
                const coverPath = Common.tempDri.images + `MVIMG_${format(new Date(), 'yyyyMMdd_HHmmss_SSS')}_${taskId}_${index}.jpg`
                tempPaths.push(coverPath)
                const created = await buildGoogleMotionPhoto({
                  imagePath: staticImg.filepath,
                  videoPath: livePhoto.filepath,
                  outputPath: coverPath
                })
                if (!created) throw new Error('实况图封装失败')
                const cover = Config.upload.imageSendMode === 'base64'
                  ? `base64://${(await fs.promises.readFile(coverPath)).toString('base64')}`
                  : `file://${coverPath}`
                processedImages.push(segment.image(cover))
                hasGeneratedLivePhoto = true
              }
              continue
            } catch (error) {
              logger.warn(`[Xiaohongshu] 实况图 ${index + 1} 处理失败，发送普通图片：`, error)
            }
          }
          const imageUrl = await processImageUrl(item.url_default, noteCard.title, index)
          // file 模式返回下载器为本次发送生成的副本；URL/base64 模式不交接本地路径。
          if (imageUrl.startsWith('file://')) tempPaths.push(imageUrl.slice('file://'.length))
          processedImages.push(segment.image(imageUrl))
        }

        if (hasGeneratedLivePhoto && Config.app.livePhotoTip !== false) {
          const tipImg = await Render(this.e, 'other/live-photo-tip', {
            title: '实况照片已生成',
            description: '保存原图到相册即可识别为实况图'
          })
          processedImages.push(...tipImg)
        }

        if (processedImages.length === 1) {
          await replyAndRecordLongTaskCompletionAnchor(this.e, processedImages[0])
        } else if (processedImages.length > 1) {
          const res = common.makeForward(
            processedImages,
            Config.app.fakeForward ? this.e.sender.userId : this.e.bot.account.selfId,
            Config.app.fakeForward ? this.e.sender.nick : this.e.bot.account.name
          )
          await sendForwardAndRecordLongTaskCompletionAnchor(this.e, res, {
            source: '图片合集',
            summary: `查看${res.length}张图片/视频消息`,
            prompt: '小红书图集解析结果',
            news: [{ text: '点击查看解析结果' }]
          })
        }
      } finally {
        // 下载和派生工具会另外管理共享缓存；这里只删除本次传入的输出路径。
        await Promise.all(tempPaths.map(filepath => fs.promises.rm(filepath, { force: true }).catch(error =>
          logger.warn(`[Xiaohongshu] 清理实况图临时文件失败：${filepath}`, error))))
      }
    }

    // 视频笔记
    if (noteVideo && Config.xiaohongshu.sendContent.includes('video')) {
      const selectedVideo = xiaohongshuProcessVideos(
        noteVideo.media?.stream,
        Config.xiaohongshu.videoQuality,
        Config.xiaohongshu.maxAutoVideoSize
      )
      const entry = buildParsedPostVideoDownloadEntries(parsedPost)[0]
      const fallbackVideoUrl = String(noteVideo.url_default ?? '').trim()
      const videoUrl = entry?.options.video_url ?? selectedVideo?.master_url ?? fallbackVideoUrl
      if (!videoUrl) {
        throw new Error('小红书视频地址为空，暂时无法发送')
      }

      await downloadVideo(
        this.e,
        {
          ...(entry?.options ?? {
            video_url: videoUrl,
            backupUrls: selectedVideo?.backup_urls ?? [],
            title: {
              timestampTitle: `xiaohongshu_${Date.now()}.mp4`,
              originTitle: `${noteCard.title || selectedVideo?.stream_desc || '小红书视频'}.mp4`
            }
          }),
          video_url: videoUrl,
          backupUrls: entry?.options.backupUrls ?? selectedVideo?.backup_urls ?? [],
          knownFileSizeBytes: selectedVideo?.size,
          headers: {
            ...baseHeaders,
            Referer: 'https://www.xiaohongshu.com',
            Cookie: Config.cookies.xiaohongshu,
            ...(entry?.options.headers ?? {})
          }
        },
        {
          message_id: this.e.messageId
        }
      )
    }
    if (delayCommentUntilAfterVideo) {
      await sendCommentContent()
    }
    return true
  }
}

/**
 * 获取小红书实况图视频流
 * @param streamData 视频流数据
 * @returns 选择的视频流
 */
export const xiaohongshuGetLivePhotoVideo = (streamData: any): XhsVideoStream | null => {
  if (!streamData) {
    logger.warn('没有找到实况图视频流数据')
    return null
  }

  // 已知编码按兼容性排序，EF4/EF5 等平台新键保持接口原始顺序。
  const video = collectXiaohongshuVideoStreams(streamData, ['h264', 'h265', 'av1', 'h266'])[0]
  if (video) {
    logger.debug(`选择实况图视频流: 编码=${video.video_codec || 'unknown'}, 大小=${(video.size || 0) / (1024 * 1024)}MB`)
    return video
  }

  logger.warn('未找到可用的实况图视频流')
  return null
}

/**
 * 处理小红书视频流选择逻辑
 * @param streamData 视频流数据
 * @param videoQuality 画质偏好
 * @param maxAutoVideoSize 自动模式下的最大文件大小（MB）
 * @returns 选择的视频流
 */
export const xiaohongshuProcessVideos = (
  streamData: any,
  videoQuality: string,
  maxAutoVideoSize?: number
): XhsVideoStream | null => {
  if (!streamData) {
    logger.warn('没有找到视频流数据')
    return null
  }

  // 已知编码按兼容性排序，同时兼容 EF4/EF5 等平台动态流键。
  const allVideos = collectXiaohongshuVideoStreams(streamData, ['h265', 'h264', 'av1', 'h266'])

  if (allVideos.length === 0) {
    logger.warn('没有找到可用的视频流')
    return null
  }

  logger.debug(`找到 ${allVideos.length} 个视频流`)

  // 定义画质等级映射，根据分辨率判断画质
  const getQualityLevel = (width: number, height: number): string => {
    const pixels = width * height
    // 4K 画质 (3840x2160 或更高)
    if (pixels >= 3840 * 2160) return '4k'
    // 2K/1440p 画质 (2560x1440)
    if (pixels >= 2560 * 1440) return '2k'
    // 1080p 画质 (1920x1080)
    if (pixels >= 1920 * 1080) return '1080p'
    // 720p 画质 (1280x720)
    if (pixels >= 1280 * 720) return '720p'
    // 540p 画质及以下
    return '540p'
  }

  // 按画质分组，并在每组内按文件大小排序（大的在前）
  const videosByQuality = new Map<string, XhsVideoStream[]>()

  allVideos.forEach(video => {
    const quality = getQualityLevel(video.width, video.height)
    if (!videosByQuality.has(quality)) {
      videosByQuality.set(quality, [])
    }
    videosByQuality.get(quality)!.push(video)
  })

  // 对每个画质组内的视频按文件大小排序（大的在前）
  videosByQuality.forEach((videos) => {
    videos.sort((a, b) => b.size - a.size)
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
        const suitableVideo = qualityVideos.find(video => video.size <= sizeLimitBytes)
        if (suitableVideo) {
          logger.debug(`自动选择画质: ${quality}, 文件大小: ${(suitableVideo.size / (1024 * 1024)).toFixed(2)}MB, 编码: ${suitableVideo.video_codec}`)
          return suitableVideo
        }
      }
    }

    // 如果没有找到符合大小限制的视频，选择最小的视频
    let smallestVideo = allVideos[0]
    allVideos.forEach(video => {
      if (video.size < smallestVideo.size) {
        smallestVideo = video
      }
    })
    logger.debug(`未找到符合大小限制的视频，选择最小视频: ${(smallestVideo.size / (1024 * 1024)).toFixed(2)}MB, 编码: ${smallestVideo.video_codec}`)
    return smallestVideo
  }

  // 固定画质模式
  const targetQuality = videoQuality
  const targetVideos = videosByQuality.get(targetQuality)

  if (targetVideos && targetVideos.length > 0) {
    // 选择该画质下文件大小最大的视频（通常意味着更高的码率和质量）
    logger.debug(`选择固定画质: ${targetQuality}, 文件大小: ${(targetVideos[0].size / (1024 * 1024)).toFixed(2)}MB, 编码: ${targetVideos[0].video_codec}`)
    return targetVideos[0]
  }

  // 如果没有找到目标画质，选择最接近的画质
  const qualityPriority = ['4k', '2k', '1080p', '720p', '540p']
  const targetIndex = qualityPriority.indexOf(targetQuality)

  // 先尝试向下找（更低画质）
  for (let i = targetIndex + 1; i < qualityPriority.length; i++) {
    const fallbackVideos = videosByQuality.get(qualityPriority[i])
    if (fallbackVideos && fallbackVideos.length > 0) {
      logger.debug(`目标画质 ${targetQuality} 不可用，降级到: ${qualityPriority[i]}, 编码: ${fallbackVideos[0].video_codec}`)
      return fallbackVideos[0]
    }
  }

  // 再尝试向上找（更高画质）
  for (let i = targetIndex - 1; i >= 0; i--) {
    const fallbackVideos = videosByQuality.get(qualityPriority[i])
    if (fallbackVideos && fallbackVideos.length > 0) {
      logger.debug(`目标画质 ${targetQuality} 不可用，升级到: ${qualityPriority[i]}, 编码: ${fallbackVideos[0].video_codec}`)
      return fallbackVideos[0]
    }
  }

  // 如果都没找到，返回第一个可用视频
  logger.warn('未找到任何匹配的画质，返回默认视频')
  return allVideos[0]
}

/**
 * 格式化小红书表情列表
 * @param data 小红书表情数据
 * @returns 格式化后的表情数组
 */
export const XiaohongshuEmoji = (data: any) => {
  const ListArray = []

  if (data.data.data.emoji.tabs) {
    for (const tab of data.data.data.emoji.tabs) {
      if (tab.collection) {
        for (const collection of tab.collection) {
          if (collection.emoji) {
            for (const emoji of collection.emoji) {
              const Objject = {
                name: emoji.image_name,
                url: emoji.image
              }
              ListArray.push(Objject)
            }
          }
        }
      }
    }
  }

  return ListArray
}
