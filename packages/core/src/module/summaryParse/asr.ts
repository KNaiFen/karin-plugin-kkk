import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import axios from 'node-karin/axios'

import { Common } from '@/module'
import { executeSafeAxiosRequest } from '@/module/utils/OutboundRequest'
import type { summaryParseConfig } from '@/types/config/app'

import {
  buildExecErrorSummary,
  cleanupTempFiles,
  downloadMedia,
  execFileCommand,
  type ExecInvocation,
  type ExecRunner,
  extractVideoFrames,
  type NormalizedVideoFrameConfig,
  prepareExtractedAudio,
  prepareLocalAudioInput,
  resolveVideoDurationSeconds,
  splitAudioIfNeeded,
  type SummaryDownloadSource,
  toDownloadHeaders,
  WHISPER_COMMAND_TIMEOUT_MS
} from './asrMedia'
import {
  resolveBilibiliVideoCid,
  resolveBilibiliVideoPage
} from './bilibiliVideoIdentity'
import { logSummaryMessage, logSummaryProgress } from './progress'
import type { SummaryInput, SummaryLinkProgressContext } from './types'

export { buildExtractAudioCommand } from './asrMedia'

type SubtitleReference = NonNullable<SummaryInput['videos'][number]['subtitles']>[number]

type AsrProviderAvailability = {
  cloudAvailable: boolean
  localAvailable: boolean
  sharedIssues: string[]
  localIssues: string[]
}

const transientErrorPattern = /ECONNRESET|ETIMEDOUT|ECONNABORTED|timeout|network|socket|fetch failed|temporary|502|503|504/i
const textCacheVersion = 'summary-parse-text-cache-v3'
const mediaCacheVersion = 'summary-parse-media-cache-v3'

const fileExists = (value: string): boolean => {
  try {
    return fs.existsSync(value)
  } catch {
    return false
  }
}

const normalizeBaseUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, '')

const audioMimeByExtension: Record<string, string> = {
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
}

let chineseTextConverter: Promise<(text: string) => string> | undefined

const normalizeChineseTextForCache = async (input: string): Promise<string> => {
  const source = String(input ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!source) return ''

  try {
    chineseTextConverter ??= import('opencc-js').then(opencc => {
      const Converter = opencc.Converter ?? opencc.default.Converter
      return Converter({ from: 'tw', to: 'cn' })
    })
    return (await chineseTextConverter)(source)
  } catch (error) {
    logSummaryMessage(`opencc-js 转简体失败，保留原文：${error instanceof Error ? error.message : String(error)}`, { level: 'debug' })
    return source
  }
}

const buildCloudTranscriptionEndpoint = (config: summaryParseConfig): string => {
  return `${normalizeBaseUrl(config.asr.cloud.baseUrl || '')}/audio/transcriptions`
}

const canUseCloudAsr = (config: summaryParseConfig): boolean => {
  return Boolean(
    config.switch &&
    config.asr.cloud.baseUrl?.trim() &&
    config.asr.cloud.apiKey?.trim() &&
    config.asr.cloud.model?.trim()
  )
}

const canUseLocalAsr = (config: summaryParseConfig): boolean => {
  return Boolean(
    config.switch &&
    config.asr.whisperCppPath?.trim() &&
    config.asr.modelPath?.trim()
  )
}

export const canUseAsr = (config: summaryParseConfig): boolean => {
  return canUseCloudAsr(config) || canUseLocalAsr(config)
}

const isBareCommand = (value: string): boolean => {
  return Boolean(value && !/[\\/]/.test(value) && path.basename(value) === value)
}

const collectSharedAsrPrerequisiteErrors = (config: summaryParseConfig): string[] => {
  if (!canUseCloudAsr(config) && !canUseLocalAsr(config)) return []

  const errors: string[] = []
  const ffmpegPath = String(config.asr.ffmpegPath ?? '').trim()
  if (!ffmpegPath) {
    errors.push('ffmpeg 可执行文件未配置')
  } else if (!isBareCommand(ffmpegPath) && !fileExists(ffmpegPath)) {
    errors.push(`ffmpeg 可执行文件不存在：${config.asr.ffmpegPath}`)
  }

  return errors
}

const collectLocalAsrPrerequisiteErrors = (config: summaryParseConfig): string[] => {
  if (!canUseLocalAsr(config)) return []

  const errors: string[] = []
  if (!fileExists(config.asr.whisperCppPath)) {
    errors.push(`whisper.cpp 可执行文件不存在：${config.asr.whisperCppPath}`)
  }
  if (!fileExists(config.asr.modelPath)) {
    errors.push(`whisper.cpp 模型文件不存在：${config.asr.modelPath}`)
  }

  return errors
}

export const checkSummaryAsrAvailability = (config: summaryParseConfig): { ok: boolean; issues: string[] } => {
  const issues = [
    ...collectSharedAsrPrerequisiteErrors(config),
    ...collectLocalAsrPrerequisiteErrors(config)
  ]

  return {
    ok: issues.length === 0,
    issues
  }
}

const resolveAsrProviderAvailability = (config: summaryParseConfig): AsrProviderAvailability => {
  const sharedIssues = collectSharedAsrPrerequisiteErrors(config)
  const localIssues = collectLocalAsrPrerequisiteErrors(config)

  return {
    cloudAvailable: canUseCloudAsr(config) && sharedIssues.length === 0,
    localAvailable: canUseLocalAsr(config) && sharedIssues.length === 0 && localIssues.length === 0,
    sharedIssues,
    localIssues
  }
}

const shouldRetryCloudAsrError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error)
  const status = typeof error === 'object' && error !== null && 'response' in error
    ? Number((error as { response?: { status?: number } }).response?.status ?? 0)
    : 0

  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return false
  }

  return transientErrorPattern.test(message) || status >= 500 || status === 408 || status === 429
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

const parseSubtitlePayloadToText = (payload: string): string => {
  const source = payload.trim()
  if (!source) return ''

  try {
    const parsed = JSON.parse(source) as { body?: Array<{ content?: string }> }
    if (Array.isArray(parsed.body)) {
      return parsed.body
        .map(item => String(item?.content ?? '').trim())
        .filter(Boolean)
        .join('\n')
        .trim()
    }
  } catch {
    // noop
  }

  return source
}

const normalizeCacheString = (value: unknown): string => {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

const normalizePrimitiveForCache = (value: unknown): string | number | boolean | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return value
  return normalizeCacheString(value)
}

const normalizeStructuredValueForCache = (value: unknown, depth = 0): unknown => {
  if (depth >= 4) {
    return normalizePrimitiveForCache(value)
  }

  if (Array.isArray(value)) {
    return value.map(item => normalizeStructuredValueForCache(item, depth + 1))
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nestedValue]) => [key, normalizeStructuredValueForCache(nestedValue, depth + 1)])
    )
  }

  return normalizePrimitiveForCache(value)
}

const stableCacheStringify = (value: unknown): string => {
  return JSON.stringify(normalizeStructuredValueForCache(value))
}

const buildCacheHash = (
  version: string,
  kind: string,
  payload: unknown
): string => {
  return createHash('sha1')
    .update(version)
    .update(kind)
    .update(stableCacheStringify(payload))
    .digest('hex')
}

const normalizeUrlForCacheKey = (value: string | undefined): string => {
  const normalized = String(value ?? '').trim()
  if (!normalized) return ''

  try {
    const parsed = new URL(normalized)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return normalized.split('#')[0].split('?')[0]
  }
}

const normalizeMediaLocatorForCacheKey = (value: string | undefined): string => {
  const normalized = String(value ?? '').trim()
  if (!normalized) return ''

  try {
    const parsed = new URL(normalized)
    const pathname = parsed.pathname.replace(/\/{2,}/g, '/')
    const basename = path.posix.basename(pathname)
    if (basename && basename !== '/' && basename !== '.') {
      return basename
    }
    return pathname || normalizeUrlForCacheKey(normalized)
  } catch {
    const sanitized = normalized.split('#')[0].split('?')[0]
    const basename = path.basename(sanitized)
    return basename && basename !== '.' ? basename : sanitized
  }
}

const normalizeUrlListForCacheKey = (values: Array<string | undefined> | undefined): string[] => {
  return [...new Set(
    (values ?? [])
      .map(item => normalizeMediaLocatorForCacheKey(item))
      .filter(Boolean)
  )].sort((left, right) => left.localeCompare(right))
}

const extractExtensionFromUrl = (value: string | undefined): string => {
  const normalized = String(value ?? '').trim()
  if (!normalized) return ''

  try {
    return path.extname(new URL(normalized).pathname).toLowerCase()
  } catch {
    return path.extname(normalized.split('#')[0].split('?')[0]).toLowerCase()
  }
}

const sanitizeCacheExtension = (value: string, fallback: string): string => {
  if (!value) return fallback
  return /^\.[a-z0-9]{1,8}$/i.test(value) ? value.toLowerCase() : fallback
}

const normalizeRawIdDataForCache = (
  platform: SummaryInput['platform'],
  rawIdData: unknown
): unknown => {
  if (!rawIdData || typeof rawIdData !== 'object') {
    return normalizeStructuredValueForCache(rawIdData)
  }

  if (platform !== 'bilibili') {
    return normalizeStructuredValueForCache(rawIdData)
  }

  const source = rawIdData as Record<string, unknown>
  const normalized: Record<string, unknown> = { ...source }

  if (normalized.type === 'one_video') {
    const page = Number(normalized.p ?? 1)
    normalized.p = Number.isFinite(page) && page > 1 ? page : 1
  }

  return normalizeStructuredValueForCache(normalized)
}

const buildVideoCacheIdentity = (
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number
) => {
  const rawIdData = input.rawSource.raw?.idData
    ? normalizeRawIdDataForCache(input.platform, input.rawSource.raw.idData)
    : null
  const bilibiliSelectedPage = input.platform === 'bilibili'
    ? resolveBilibiliVideoPage(input.rawSource.raw?.idData)
    : 0
  const bilibiliSelectedCid = input.platform === 'bilibili'
    ? resolveBilibiliVideoCid({
      idData: input.rawSource.raw?.idData,
      detail: input.rawSource.raw?.detail,
      selectedCid: input.rawSource.raw?.selectedCid
    })
    : 0

  return {
    platform: input.platform,
    subtype: input.rawSource.subtype,
    postUrl: normalizeUrlForCacheKey(input.rawSource.url),
    rawIdData,
    bilibiliSelectedPage,
    bilibiliSelectedCid,
    videoIndex,
    durationSeconds: video.durationSeconds ?? 0,
    videoLocator: normalizeMediaLocatorForCacheKey(video.url),
    audioLocator: normalizeMediaLocatorForCacheKey(video.audioUrl ?? ''),
    audioBackupLocators: normalizeUrlListForCacheKey(video.audioBackupUrls),
    asrSourceType: video.asrSourceType ?? '',
    asrSourceLocator: normalizeMediaLocatorForCacheKey(video.asrSourceUrl ?? ''),
    asrSourceBackupLocators: normalizeUrlListForCacheKey(video.asrSourceBackupUrls),
    backupLocators: normalizeUrlListForCacheKey(video.backupUrls),
    subtitleLocators: normalizeUrlListForCacheKey((video.subtitles ?? []).map(subtitle => subtitle.url))
  }
}

const buildAsrDownloadSourceCacheIdentity = (
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number
) => {
  return buildDownloadSourceCacheIdentity(input, video, videoIndex, resolveAsrDownloadSource(video))
}

const buildDownloadSourceCacheIdentity = (
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number,
  source: SummaryDownloadSource
) => {
  return {
    video: buildVideoCacheIdentity(input, video, videoIndex),
    sourceType: source.type,
    sourceLocator: normalizeMediaLocatorForCacheKey(source.url),
    sourceBackupLocators: normalizeUrlListForCacheKey(source.backupUrls)
  }
}

const resolveAsrDownloadSource = (
  video: SummaryInput['videos'][number]
): SummaryDownloadSource => {
  if (video.asrSourceUrl?.trim()) {
    return {
      type: video.asrSourceType === 'audio' ? 'audio' : 'video',
      url: video.asrSourceUrl.trim(),
      backupUrls: [...(video.asrSourceBackupUrls ?? [])],
      label: video.asrSourceType === 'audio' ? '音频流' : '低体积视频流'
    }
  }

  if (video.audioUrl?.trim()) {
    return {
      type: 'audio',
      url: video.audioUrl.trim(),
      backupUrls: [...(video.audioBackupUrls ?? video.backupUrls ?? [])],
      label: '音频流'
    }
  }

  return {
    type: 'video',
    url: video.url,
    backupUrls: [...(video.backupUrls ?? [])],
    label: '默认视频流'
  }
}

const normalizeVideoFrameConfig = (
  config: summaryParseConfig
): NormalizedVideoFrameConfig | null => {
  if (!config.switch || !config.asr.videoFrames?.enabled) return null

  const configuredSourceMode = config.sendParsedContent
    ? 'parsed_content'
    : (config.asr.videoFrames?.sourceMode ?? 'auto')

  return {
    minIntervalSeconds: Math.max(1, Number(config.asr.videoFrames?.minIntervalSeconds ?? 30)),
    maxImages: Math.max(1, Number(config.asr.videoFrames?.maxImages ?? 6)),
    skipStartSeconds: Math.max(0, Number(config.asr.videoFrames?.skipStartSeconds ?? 3)),
    skipEndSeconds: Math.max(0, Number(config.asr.videoFrames?.skipEndSeconds ?? 3)),
    sourceMode: configuredSourceMode === 'parsed_content'
      ? 'parsed_content'
      : 'summary_optimized'
  }
}

const resolveFrameDownloadSource = (
  video: SummaryInput['videos'][number],
  frameConfig: NormalizedVideoFrameConfig
): SummaryDownloadSource | null => {
  const preferredSourceMode = frameConfig.sourceMode
  const explicitVideoUrl = video.url?.trim()
  const optimizedVideoUrl = video.asrSourceType !== 'audio'
    ? video.asrSourceUrl?.trim()
    : ''

  if (preferredSourceMode === 'summary_optimized' && optimizedVideoUrl) {
    return {
      type: 'video',
      url: optimizedVideoUrl,
      backupUrls: [...(video.asrSourceBackupUrls ?? [])],
      label: '最小体积视频流',
      sourceMode: 'summary_optimized'
    }
  }

  if (explicitVideoUrl) {
    return {
      type: 'video',
      url: explicitVideoUrl,
      backupUrls: [...(video.backupUrls ?? [])],
      label: '正常解析质量视频流',
      sourceMode: 'parsed_content'
    }
  }

  if (optimizedVideoUrl) {
    return {
      type: 'video',
      url: optimizedVideoUrl,
      backupUrls: [...(video.asrSourceBackupUrls ?? [])],
      label: '最小体积视频流',
      sourceMode: 'summary_optimized'
    }
  }

  return null
}

const buildTextCachePath = (kind: 'subtitle' | 'asr', payload: unknown): string => {
  const hash = buildCacheHash(textCacheVersion, kind, payload)
  return path.join(Common.tempDri.cache.derived, `summary_parse_${kind}_cache_${hash}.txt`)
}

const buildMediaCachePath = (
  kind: 'video' | 'audio_source' | 'audio_extracted',
  payload: unknown,
  extension: string
): string => {
  const hash = buildCacheHash(mediaCacheVersion, kind, payload)
  const directory = kind === 'video' || kind === 'audio_source'
    ? Common.tempDri.cache.media
    : Common.tempDri.cache.derived
  return path.join(directory, `summary_parse_${kind}_cache_${hash}${extension}`)
}

const buildSegmentCacheBasePath = (payload: unknown): string => {
  const hash = buildCacheHash(mediaCacheVersion, 'audio_segments', payload)
  return path.join(Common.tempDri.cache.derived, `summary_parse_audio_segments_cache_${hash}`)
}

const buildVideoFrameCacheBasePath = (payload: unknown): string => {
  const hash = buildCacheHash(mediaCacheVersion, 'video_frames', payload)
  return path.join(Common.tempDri.cache.derived, `summary_parse_video_frames_cache_${hash}`)
}

const buildSubtitleCachePath = (
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number
): string | null => {
  if (!video.subtitles || video.subtitles.length === 0) return null
  return buildTextCachePath('subtitle', {
    video: {
      platform: input.platform,
      subtype: input.rawSource.subtype,
      postUrl: normalizeUrlForCacheKey(input.rawSource.url),
      rawIdData: input.rawSource.raw?.idData
        ? normalizeRawIdDataForCache(input.platform, input.rawSource.raw.idData)
        : null,
      bilibiliSelectedPage: input.platform === 'bilibili'
        ? resolveBilibiliVideoPage(input.rawSource.raw?.idData)
        : 0,
      bilibiliSelectedCid: input.platform === 'bilibili'
        ? resolveBilibiliVideoCid({
          idData: input.rawSource.raw?.idData,
          detail: input.rawSource.raw?.detail,
          selectedCid: input.rawSource.raw?.selectedCid
        })
        : 0,
      videoIndex,
      durationSeconds: video.durationSeconds ?? 0,
      title: video.title?.trim() ?? ''
    },
    subtitles: [...video.subtitles].map(subtitle => ({
      source: subtitle.source ?? '',
      language: subtitle.language ?? '',
      label: subtitle.label ?? '',
      text: subtitle.text ?? '',
      url: subtitle.source === 'bilibili' ? '' : normalizeUrlForCacheKey(subtitle.url ?? '')
    })).sort((left, right) => stableCacheStringify(left).localeCompare(stableCacheStringify(right)))
  })
}

const buildAsrCachePath = (
  config: summaryParseConfig,
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number
): string => {
  return buildTextCachePath('asr', {
    source: buildAsrDownloadSourceCacheIdentity(input, video, videoIndex),
    config: {
      mode: config.asr.mode,
      language: config.asr.language ?? '',
      threads: config.asr.threads,
      audioBitrateKbps: Math.max(8, config.asr.audioBitrateKbps),
      maxSegmentMinutes: Math.max(1, config.asr.maxSegmentMinutes),
      localModelPath: path.basename(config.asr.modelPath || ''),
      cloudBaseUrl: normalizeBaseUrl(config.asr.cloud.baseUrl || ''),
      cloudModel: config.asr.cloud.model ?? ''
    }
  })
}

const buildExtractedAudioCachePath = (
  config: summaryParseConfig,
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number
): string => {
  return buildMediaCachePath('audio_extracted', {
    source: buildAsrDownloadSourceCacheIdentity(input, video, videoIndex),
    audioBitrateKbps: Math.max(8, config.asr.audioBitrateKbps)
  }, '.mp3')
}

const buildSegmentCachePaths = (
  config: summaryParseConfig,
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number,
  extension: string
) => {
  const basePath = buildSegmentCacheBasePath({
    video: buildVideoCacheIdentity(input, video, videoIndex),
    audioBitrateKbps: Math.max(8, config.asr.audioBitrateKbps),
    maxSegmentMinutes: Math.max(1, config.asr.maxSegmentMinutes),
    extension
  })

  return {
    manifestPath: `${basePath}.json`,
    segmentPrefix: `${basePath}_`
  }
}

const buildVideoFrameCachePaths = (
  frameConfig: NormalizedVideoFrameConfig,
  source: SummaryDownloadSource,
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number
) => {
  const basePath = buildVideoFrameCacheBasePath({
    source: {
      ...buildDownloadSourceCacheIdentity(input, video, videoIndex, source),
      sourceMode: source.sourceMode ?? '',
      sourceLabel: source.label
    },
    config: frameConfig
  })

  return {
    manifestPath: `${basePath}.json`,
    framePrefix: basePath.replace('summary_parse_video_frames_cache_', 'summary_parse_video_frame_cache_')
  }
}

const readNormalizedCacheText = async (
  cachePath: string,
  label: '字幕' | 'ASR'
): Promise<string | null> => {
  if (!fileExists(cachePath)) return null

  try {
    const cached = String(fs.readFileSync(cachePath, 'utf8') ?? '').trim()
    if (!cached) return null

    const normalized = await normalizeChineseTextForCache(cached)
    if (!normalized) return null

    if (normalized !== cached) {
      fs.writeFileSync(cachePath, normalized, 'utf8')
    }

    return normalized
  } catch (error) {
    logSummaryMessage(`${label}缓存读取失败，已忽略：${error instanceof Error ? error.message : String(error)}`, {
      level: 'warn'
    })
    return null
  }
}

const writeNormalizedCacheText = (
  cachePath: string,
  text: string,
  label: '字幕' | 'ASR'
): void => {
  try {
    if (!text) return
    fs.writeFileSync(cachePath, text, 'utf8')
  } catch (error) {
    logSummaryMessage(`${label}缓存写入失败，已忽略：${error instanceof Error ? error.message : String(error)}`, {
      level: 'warn'
    })
  }
}

const resolveSubtitleText = async (subtitle: SubtitleReference): Promise<string> => {
  if (subtitle.text?.trim()) return subtitle.text.trim()
  if (!subtitle.url) return ''

  const { response } = await executeSafeAxiosRequest<string>({
    url: subtitle.url,
    method: 'GET',
    timeout: 30000,
    responseType: 'text' as never,
    headers: toDownloadHeaders(subtitle.headers)
  }, {
    profile: 'summary-subtitle'
  })

  return parseSubtitlePayloadToText(String(response.data ?? ''))
}

const pickSubtitleText = async (
  video: SummaryInput['videos'][number],
  progress?: SummaryLinkProgressContext
): Promise<string | null> => {
  if (!video.subtitles || video.subtitles.length === 0) return null

  for (const subtitle of video.subtitles) {
    try {
      const text = await resolveSubtitleText(subtitle)
      if (text) return text
    } catch (error) {
      logSummaryMessage(`平台字幕获取失败，继续回退到 ASR：${error instanceof Error ? error.message : String(error)}`, {
        taskId: progress?.taskId,
        level: 'warn'
      })
    }
  }

  return null
}

const resolveCachedSubtitleText = async (
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number,
  progress?: SummaryLinkProgressContext
): Promise<string | null> => {
  const cachePath = buildSubtitleCachePath(input, video, videoIndex)
  if (!cachePath) return null

  const cached = await readNormalizedCacheText(cachePath, '字幕')
  if (cached) {
    logSummaryProgress({
      scope: 'asr',
      stage: '命中平台字幕缓存',
      level: 'info',
      taskId: progress?.taskId ?? 'unknown',
      totalLinks: progress?.totalLinks,
      linkIndex: progress?.linkIndex,
      platform: progress?.platform,
      title: progress?.title ?? video.title,
      provider: 'subtitle'
    })
    return cached
  }

  const subtitleText = await pickSubtitleText(video, progress)
  if (!subtitleText) return null

  const normalized = await normalizeChineseTextForCache(subtitleText)
  if (!normalized) return null

  writeNormalizedCacheText(cachePath, normalized, '字幕')
  return normalized
}

const buildResolvedSourceCachePath = (
  input: SummaryInput,
  video: SummaryInput['videos'][number],
  videoIndex: number,
  source: SummaryDownloadSource
): string => {
  const cacheIdentity = buildDownloadSourceCacheIdentity(input, video, videoIndex, source)
  return buildMediaCachePath(
    source.type === 'audio' ? 'audio_source' : 'video',
    cacheIdentity,
    sanitizeCacheExtension(
      extractExtensionFromUrl(source.url),
      source.type === 'audio' ? '.m4a' : '.mp4'
    )
  )
}

const buildTranscriptArtifactPaths = (outputBase: string): string[] => {
  return [
    `${outputBase}.txt`,
    `${outputBase}.json`,
    `${outputBase}.srt`,
    `${outputBase}.vtt`
  ]
}

const transcribeAudioWithLocal = async (
  config: summaryParseConfig,
  audioPath: string,
  outputBase: string,
  runner: ExecRunner
): Promise<string> => {
  const command: ExecInvocation = {
    file: config.asr.whisperCppPath,
    args: [
      '-m',
      config.asr.modelPath,
      '-f',
      audioPath,
      '-l',
      config.asr.language,
      '-t',
      String(config.asr.threads),
      '-otxt',
      '-of',
      outputBase
    ]
  }

  try {
    await (runner === execFileCommand
      ? execFileCommand(command, undefined, WHISPER_COMMAND_TIMEOUT_MS)
      : runner(command))
  } catch (error) {
    throw new Error(buildExecErrorSummary(error, command))
  }

  const txtPath = `${outputBase}.txt`
  if (!fileExists(txtPath)) {
    throw new Error(`未找到 whisper.cpp 输出文件: ${txtPath}`)
  }

  const text = String(fs.readFileSync(txtPath, 'utf8') ?? '').trim()
  if (!text) {
    throw new Error(`whisper.cpp 输出为空: ${txtPath}`)
  }

  return text
}

const transcribeAudioWithCloud = async (
  config: summaryParseConfig,
  audioPath: string,
  progress?: SummaryLinkProgressContext,
  segmentIndex?: number,
  totalSegments?: number
): Promise<string> => {
  const mimeType = audioMimeByExtension[path.extname(audioPath).toLowerCase()] ?? 'application/octet-stream'
  const audioBuffer = await fs.promises.readFile(audioPath)

  const retryCount = Math.max(0, Number(config.asr.cloud.retryCount ?? 0))
  const retryDelayMs = Math.max(0, Number(config.asr.cloud.retryDelayMs ?? 0))
  let lastError: unknown

  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      const form = new FormData()
      const file = new Blob([audioBuffer], { type: mimeType })
      form.append('file', file, path.basename(audioPath))
      form.append('model', config.asr.cloud.model)
      if (config.asr.language?.trim()) {
        form.append('language', config.asr.language.trim())
      }

      logSummaryProgress({
        scope: 'asr',
        stage: `ASR 第 ${segmentIndex ?? 1}/${totalSegments ?? 1} 段`,
        taskId: progress?.taskId ?? 'unknown',
        totalLinks: progress?.totalLinks,
        linkIndex: progress?.linkIndex,
        platform: progress?.platform,
        title: progress?.title,
        provider: 'cloud',
        attempt: attempt + 1,
        totalAttempts: retryCount + 1
      })
      const response = await axios.post<{ text?: string }>(
        buildCloudTranscriptionEndpoint(config),
        form,
        {
          timeout: config.asr.cloud.timeoutMs,
          headers: {
            Authorization: `Bearer ${config.asr.cloud.apiKey}`
          }
        }
      )

      const traceId = response.headers?.['x-siliconcloud-trace-id'] ?? response.headers?.['X-SiliconCloud-Trace-Id']
      if (traceId) {
        logSummaryMessage(`云端 ASR trace-id: ${String(traceId)}`, {
          taskId: progress?.taskId
        })
      }

      const text = String(response.data?.text ?? '').trim()
      if (!text) {
        throw new Error('云端 ASR 返回内容为空')
      }

      return text
    } catch (error) {
      lastError = error
      if (attempt >= retryCount || !shouldRetryCloudAsrError(error)) {
        throw error
      }
      logSummaryMessage(`云端 ASR 请求失败，准备重试：attempt ${attempt + 1}/${retryCount + 1}，${error instanceof Error ? error.message : String(error)}，${retryDelayMs}ms 后重试`, {
        taskId: progress?.taskId,
        level: 'warn'
      })
      if (retryDelayMs > 0) {
        await sleep(retryDelayMs)
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('云端 ASR 请求失败')
}

const transcribeAudioSegments = async (
  config: summaryParseConfig,
  segmentPaths: string[],
  transcriptBase: string,
  runner: ExecRunner,
  providerAvailability: AsrProviderAvailability,
  durationSeconds: number | undefined,
  cleanupPaths: string[],
  progress?: SummaryLinkProgressContext
): Promise<{ text: string; providerUsed: 'cloud' | 'local' | null }> => {
  const texts: string[] = []
  const cloudFirst = config.asr.mode === 'cloud'
  const { localAvailable, cloudAvailable } = providerAvailability
  let providerUsed: 'cloud' | 'local' | null = null

  for (const [index, segmentPath] of segmentPaths.entries()) {
    const segmentBase = `${transcriptBase}_${index}`
    const segmentIndex = index + 1
    const totalSegments = segmentPaths.length
    const segmentDurationSeconds = durationSeconds && durationSeconds > 0
      ? Math.min(
        Math.max(1, Math.ceil(durationSeconds / totalSegments)),
        Math.max(1, Math.ceil(durationSeconds - ((segmentIndex - 1) * Math.ceil(durationSeconds / totalSegments))))
      )
      : undefined

    if (cloudFirst && cloudAvailable) {
      try {
        const text = await transcribeAudioWithCloud(config, segmentPath, progress, segmentIndex, totalSegments)
        if (text) texts.push(text)
        providerUsed = providerUsed ?? 'cloud'
        logSummaryProgress({
          scope: 'asr',
          stage: `ASR 第 ${segmentIndex}/${totalSegments} 段完成`,
          taskId: progress?.taskId ?? 'unknown',
          totalLinks: progress?.totalLinks,
          linkIndex: progress?.linkIndex,
          platform: progress?.platform,
          title: progress?.title,
          provider: 'cloud'
        })
        continue
      } catch (error) {
        logSummaryMessage(`云端 ASR 失败，回退本地：${error instanceof Error ? error.message : String(error)}`, {
          taskId: progress?.taskId,
          level: 'warn'
        })
      }
    }

    if (localAvailable) {
      try {
        const wavPath = `${segmentBase}.wav`
        // Register ownership before either command can create a partial file.
        cleanupPaths.push(wavPath, ...buildTranscriptArtifactPaths(segmentBase))
        logSummaryProgress({
          scope: 'asr',
          stage: `ASR 第 ${segmentIndex}/${totalSegments} 段`,
          taskId: progress?.taskId ?? 'unknown',
          totalLinks: progress?.totalLinks,
          linkIndex: progress?.linkIndex,
          platform: progress?.platform,
          title: progress?.title,
          provider: 'local',
          details: segmentDurationSeconds ? `约 ${segmentDurationSeconds} 秒` : undefined
        })
        const audioPath = await prepareLocalAudioInput(config, segmentPath, wavPath, runner)
        const text = await transcribeAudioWithLocal(config, audioPath, segmentBase, runner)
        if (text) texts.push(text)
        providerUsed = providerUsed ?? 'local'
        logSummaryProgress({
          scope: 'asr',
          stage: `ASR 第 ${segmentIndex}/${totalSegments} 段完成`,
          taskId: progress?.taskId ?? 'unknown',
          totalLinks: progress?.totalLinks,
          linkIndex: progress?.linkIndex,
          platform: progress?.platform,
          title: progress?.title,
          provider: 'local'
        })
        continue
      } catch (error) {
        if (!cloudFirst && cloudAvailable) {
          logSummaryMessage(`本地 ASR 失败，回退云端：${error instanceof Error ? error.message : String(error)}`, {
            taskId: progress?.taskId,
            level: 'warn'
          })
        } else {
          throw error
        }
      }
    }

    if (!cloudFirst && cloudAvailable) {
      const text = await transcribeAudioWithCloud(config, segmentPath, progress, segmentIndex, totalSegments)
      if (text) texts.push(text)
      providerUsed = providerUsed ?? 'cloud'
      logSummaryProgress({
        scope: 'asr',
        stage: `ASR 第 ${segmentIndex}/${totalSegments} 段完成`,
        taskId: progress?.taskId ?? 'unknown',
        totalLinks: progress?.totalLinks,
        linkIndex: progress?.linkIndex,
        platform: progress?.platform,
        title: progress?.title,
        provider: 'cloud'
      })
      continue
    }

    throw new Error('没有可用的 ASR provider')
  }

  return {
    text: texts.join('\n').trim(),
    providerUsed
  }
}

export const enrichSummaryInputWithAsr = async (
  config: summaryParseConfig,
  input: SummaryInput,
  runner: ExecRunner = execFileCommand,
  progress?: SummaryLinkProgressContext
): Promise<SummaryInput> => {
  if (input.videos.length === 0) return input

  const asrTexts: SummaryInput['asrTexts'] = []
  const videoFrames: SummaryInput['videoFrames'] = []
  const providerAvailability = resolveAsrProviderAvailability(config)
  let loggedPrerequisiteIssues = false

  const frameConfig = normalizeVideoFrameConfig(config)
  for (const [index, video] of input.videos.entries()) {
    const subtitleText = await resolveCachedSubtitleText(input, video, index, progress)
    if (frameConfig) {
      try {
        const frameSource = resolveFrameDownloadSource(video, frameConfig)
        const frames = frameSource
          ? await extractVideoFrames(
            config,
            video,
            frameConfig,
            frameSource,
            buildResolvedSourceCachePath(input, video, index, frameSource),
            buildVideoFrameCachePaths(frameConfig, frameSource, input, video, index),
            runner,
            progress
          )
          : []
        if (frames.length > 0) {
          videoFrames.push({
            title: video.title,
            images: frames
          })
        }
      } catch (error) {
        logSummaryMessage(`视频抽帧失败，已跳过：${error instanceof Error ? error.message : String(error)}`, {
          taskId: progress?.taskId,
          level: 'warn'
        })
      }
    }

    if (subtitleText) {
      logSummaryProgress({
        scope: 'asr',
        stage: '检测到平台字幕，跳过 ASR',
        level: 'info',
        taskId: progress?.taskId ?? 'unknown',
        totalLinks: progress?.totalLinks,
        linkIndex: progress?.linkIndex,
        platform: progress?.platform,
        title: progress?.title ?? video.title,
        provider: 'subtitle'
      })
      asrTexts.push({
        title: video.title,
        text: subtitleText
      })
      continue
    }

    if (!providerAvailability.cloudAvailable && !providerAvailability.localAvailable) {
      const prerequisiteIssues = [
        ...providerAvailability.sharedIssues,
        ...providerAvailability.localIssues
      ]
      if (!loggedPrerequisiteIssues && prerequisiteIssues.length > 0) {
        logSummaryMessage(`ASR 依赖不可用，已跳过：${prerequisiteIssues.join('；')}`, {
          taskId: progress?.taskId,
          level: 'warn'
        })
        loggedPrerequisiteIssues = true
      }
      continue
    }

    if (
      !loggedPrerequisiteIssues &&
      providerAvailability.localIssues.length > 0 &&
      config.asr.mode === 'local' &&
      providerAvailability.cloudAvailable
    ) {
      logSummaryMessage(`本地 ASR 不可用，将回退云端：${providerAvailability.localIssues.join('；')}`, {
        taskId: progress?.taskId,
        level: 'warn'
      })
      loggedPrerequisiteIssues = true
    }

    const asrCachePath = buildAsrCachePath(config, input, video, index)
    const cachedAsrText = await readNormalizedCacheText(asrCachePath, 'ASR')
    if (cachedAsrText) {
      logSummaryProgress({
        scope: 'asr',
        stage: '命中 ASR 缓存，跳过下载、抽音与转写',
        level: 'info',
        taskId: progress?.taskId ?? 'unknown',
        totalLinks: progress?.totalLinks,
        linkIndex: progress?.linkIndex,
        platform: progress?.platform,
        title: progress?.title ?? video.title,
        provider: config.asr.mode === 'cloud' ? 'cloud' : 'local'
      })
      asrTexts.push({
        title: video.title,
        text: cachedAsrText
      })
      continue
    }

    const tempToken = `${Date.now()}_${Math.random().toString(36).slice(2)}_${index}`
    const transcriptBase = path.join(Common.tempDri.video, `summary_parse_transcript_${tempToken}`)
    const cleanupPaths: string[] = []

    try {
      const source = resolveAsrDownloadSource(video)
      const sourcePath = await downloadMedia(buildResolvedSourceCachePath(input, video, index, source), source, video, progress)
      const audioPath = await prepareExtractedAudio(
        config, sourcePath, buildExtractedAudioCachePath(config, input, video, index), runner, progress, video.title
      )

      const durationSeconds = Number.isFinite(video.durationSeconds) && (video.durationSeconds ?? 0) > 0
        ? video.durationSeconds
        : await resolveVideoDurationSeconds(audioPath, undefined, progress)
      const segments = await splitAudioIfNeeded(
        config,
        buildSegmentCachePaths(config, input, video, index, '.mp3'),
        audioPath,
        durationSeconds,
        runner,
        progress
      )

      const transcribed = await transcribeAudioSegments(
        config,
        segments,
        transcriptBase,
        runner,
        providerAvailability,
        durationSeconds,
        cleanupPaths,
        progress
      )

      const normalizedTranscribedText = await normalizeChineseTextForCache(transcribed.text)
      if (normalizedTranscribedText) {
        writeNormalizedCacheText(asrCachePath, normalizedTranscribedText, 'ASR')
        logSummaryProgress({
          scope: 'asr',
          stage: 'ASR 完成',
          level: 'info',
          taskId: progress?.taskId ?? 'unknown',
          totalLinks: progress?.totalLinks,
          linkIndex: progress?.linkIndex,
          platform: progress?.platform,
          title: progress?.title ?? video.title,
          provider: transcribed.providerUsed ?? (config.asr.mode === 'cloud' ? 'cloud' : 'local')
        })
        asrTexts.push({
          title: video.title,
          text: normalizedTranscribedText
        })
      }
    } catch (error) {
      logSummaryMessage(`视频 ASR 失败，已跳过：${error instanceof Error ? error.message : String(error)}`, {
        taskId: progress?.taskId,
        level: 'warn'
      })
    } finally {
      if (cleanupPaths.length > 0) {
        logSummaryProgress({
          scope: 'asr',
          stage: 'ASR 收尾清理中',
          level: 'info',
          taskId: progress?.taskId ?? 'unknown',
          totalLinks: progress?.totalLinks,
          linkIndex: progress?.linkIndex,
          platform: progress?.platform,
          title: progress?.title ?? video.title,
          details: `共 ${cleanupPaths.length} 项`
        })
      }
      cleanupTempFiles(cleanupPaths)
      if (cleanupPaths.length > 0) {
        logSummaryProgress({
          scope: 'asr',
          stage: 'ASR 收尾清理完成',
          level: 'info',
          taskId: progress?.taskId ?? 'unknown',
          totalLinks: progress?.totalLinks,
          linkIndex: progress?.linkIndex,
          platform: progress?.platform,
          title: progress?.title ?? video.title,
          details: `共 ${cleanupPaths.length} 项`
        })
      }
    }
  }

  return {
    ...input,
    asrTexts,
    videoFrames
  }
}
