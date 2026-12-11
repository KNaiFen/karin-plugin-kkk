import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { AxiosHeaders, RawAxiosRequestHeaders } from 'node-karin/axios'

import { Common } from '@/module'
import { getMediaDuration } from '@/module/utils'
import { assertPathWithinRoot } from '@/module/utils/OutboundRequest'
import { writeSharedCacheFileAtomically } from '@/module/utils/sharedCache'
import type { summaryParseConfig } from '@/types/config/app'

import { endSummaryProgressTimer, logSummaryMessage, logSummaryProgress, startSummaryProgressTimer } from './progress'
import type { SummaryInput, SummaryLinkProgressContext } from './types'

export type ExecInvocation = {
  file: string
  args: string[]
}

type ExecStreamHandlers = {
  onStdout?: (chunk: string) => void
  onStderr?: (chunk: string) => void
}

export type ExecRunner = (
  invocation: ExecInvocation,
  handlers?: ExecStreamHandlers
) => Promise<{ stdout: string; stderr: string }>

export type SummaryDownloadSource = {
  type: 'audio' | 'video'
  url: string
  backupUrls: string[]
  label: string
  sourceMode?: 'parsed_content' | 'summary_optimized'
}

export type NormalizedVideoFrameConfig = {
  minIntervalSeconds: number
  maxImages: number
  skipStartSeconds: number
  skipEndSeconds: number
  sourceMode: 'parsed_content' | 'summary_optimized'
}

const MEDIA_COMMAND_TIMEOUT_MS = 5 * 60_000
export const WHISPER_COMMAND_TIMEOUT_MS = 30 * 60_000
const MAX_COMMAND_OUTPUT_LENGTH = 64 * 1024

export const execFileCommand = (
  invocation: ExecInvocation,
  handlers?: ExecStreamHandlers,
  timeoutMs = MEDIA_COMMAND_TIMEOUT_MS
): ReturnType<ExecRunner> => {
  return new Promise((resolve, reject) => {
    const child = spawn(invocation.file, invocation.args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    })
    let stdout = ''
    let stderr = ''
    let processError: Error | undefined
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      stdout = (stdout + text).slice(-MAX_COMMAND_OUTPUT_LENGTH)
      handlers?.onStdout?.(text)
    })
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      stderr = (stderr + text).slice(-MAX_COMMAND_OUTPUT_LENGTH)
      handlers?.onStderr?.(text)
    })
    child.on('error', error => {
      processError = error
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (code === 0 && !timedOut) {
        resolve({ stdout, stderr })
        return
      }

      const error = timedOut
        ? new Error(`命令执行超时（${timeoutMs}ms）：${invocation.file}`)
        : processError ?? new Error(`Command failed with exit code ${code ?? signal}: ${invocation.file}`)
      reject(Object.assign(error, { code: processError && 'code' in processError ? processError.code : code, stdout, stderr }))
    })
  })
}

const fileExists = (value: string): boolean => {
  try {
    return fs.existsSync(value)
  } catch {
    return false
  }
}

export const cleanupTempFiles = (paths: string[]): void => {
  for (const item of paths) {
    try {
      if (fileExists(item)) fs.unlinkSync(item)
    } catch (error) {
      logSummaryMessage(`清理 ASR 临时文件失败：${item}；${error instanceof Error ? error.message : String(error)}`, { level: 'warn' })
    }
  }
}

const summarizeExecInvocation = (invocation: ExecInvocation): string => {
  const file = path.basename(invocation.file)
  const args = invocation.args.slice(0, 8).join(' ')
  return `${file} ${args}`.trim()
}

export const buildExecErrorSummary = (error: unknown, invocation: ExecInvocation): string => {
  const message = error instanceof Error ? error.message : String(error)
  const stderr = typeof error === 'object' && error !== null && 'stderr' in error
    ? String((error as { stderr?: unknown }).stderr ?? '')
    : ''
  const stderrTail = stderr.trim().split(/\r?\n/).slice(-3).join(' | ')
  return [
    `命令=${summarizeExecInvocation(invocation)}`,
    message,
    stderrTail ? `stderr=${stderrTail}` : ''
  ].filter(Boolean).join('；')
}

const mediaInFlight = new Map<string, Promise<void>>()

const publishMediaFile = async (targetPath: string, generate: (tempPath: string) => Promise<void>): Promise<void> => {
  const pending = mediaInFlight.get(targetPath)
  if (pending) return pending

  const extension = path.extname(targetPath)
  const tempPath = `${targetPath.slice(0, -extension.length)}.tmp-${randomUUID()}${extension}`
  const task = (async () => {
    try {
      await generate(tempPath)
      if (!fileExists(targetPath)) fs.renameSync(tempPath, targetPath)
    } finally {
      cleanupTempFiles([tempPath])
    }
  })()

  mediaInFlight.set(targetPath, task)
  try {
    await task
  } finally {
    mediaInFlight.delete(targetPath)
  }
}

export const toDownloadHeaders = (
  headers: Record<string, unknown> | undefined
): AxiosHeaders | (RawAxiosRequestHeaders & Record<string, unknown>) | undefined => {
  if (!headers) return undefined
  return headers as AxiosHeaders | (RawAxiosRequestHeaders & Record<string, unknown>)
}

const summaryCacheRoot = path.resolve(Common.tempDri.cache.root)

const safeRealpathWithinCacheRoot = (candidate: string): string | null => {
  try {
    const guarded = assertPathWithinRoot(candidate, summaryCacheRoot)
    if (!('realpathSync' in fs) || typeof fs.realpathSync !== 'function') {
      return guarded
    }
    const realpathSync = fs.realpathSync as typeof fs.realpathSync & {
      native?: (path: fs.PathLike) => string
    }
    return assertPathWithinRoot(realpathSync.native?.(guarded) ?? realpathSync(guarded), summaryCacheRoot)
  } catch {
    return null
  }
}

const isValidCachedArtifactPath = (
  candidate: string,
  expectedPrefix: string,
  expectedExtension: string
): boolean => {
  const realpath = safeRealpathWithinCacheRoot(candidate)
  if (!realpath) return false
  const basename = path.basename(realpath)
  const expectedBasePrefix = path.basename(expectedPrefix)
  return basename.startsWith(expectedBasePrefix) && basename.endsWith(expectedExtension)
}

const readCachedSegmentPaths = (
  manifestPath: string,
  segmentPrefix: string,
  extension: string
): string[] | null => {
  if (!fileExists(manifestPath)) return null
  if (!safeRealpathWithinCacheRoot(manifestPath)) return null

  try {
    const parsed = JSON.parse(String(fs.readFileSync(manifestPath, 'utf8') ?? '')) as {
      segmentPaths?: string[]
    }
    const segmentPaths = Array.isArray(parsed.segmentPaths)
      ? parsed.segmentPaths.filter(item => typeof item === 'string' && item.length > 0)
      : []

    if (segmentPaths.length === 0) return null
    if (!segmentPaths.every(item => fileExists(item) && isValidCachedArtifactPath(item, segmentPrefix, extension))) return null
    return segmentPaths
  } catch {
    return null
  }
}

const readCachedFrameManifest = (
  manifestPath: string,
  framePrefix: string
): {
  framePaths: string[]
  timestamps: number[]
} | null => {
  if (!fileExists(manifestPath)) return null
  if (!safeRealpathWithinCacheRoot(manifestPath)) return null

  try {
    const parsed = JSON.parse(String(fs.readFileSync(manifestPath, 'utf8') ?? '')) as {
      framePaths?: string[]
      timestamps?: number[]
    }
    const framePaths = Array.isArray(parsed.framePaths)
      ? parsed.framePaths.filter(item => typeof item === 'string' && item.length > 0)
      : []
    const timestamps = Array.isArray(parsed.timestamps)
      ? parsed.timestamps
        .map(item => Number(item))
        .filter(item => Number.isFinite(item) && item >= 0)
      : []

    if (framePaths.length === 0) return null
    if (!framePaths.every(item => fileExists(item) && isValidCachedArtifactPath(item, framePrefix, '.jpg'))) return null

    return {
      framePaths,
      timestamps: timestamps.length === framePaths.length ? timestamps : []
    }
  } catch {
    return null
  }
}

export const downloadMedia = async (
  sourcePath: string,
  source: SummaryDownloadSource,
  video: SummaryInput['videos'][number],
  progress?: SummaryLinkProgressContext
): Promise<string> => {
  if (fileExists(sourcePath)) {
    logSummaryProgress({
      scope: 'asr',
      stage: '命中媒体缓存，跳过下载',
      level: 'info',
      ...progress,
      taskId: progress?.taskId ?? 'unknown',
      title: progress?.title ?? video.title,
      details: `${source.label} ${path.basename(sourcePath)}`
    })
    return sourcePath
  }

  if (progress) {
    startSummaryProgressTimer({
      scope: 'asr',
      stage: '下载媒体',
      ...progress,
      details: source.label
    })
  }

  try {
    await publishMediaFile(sourcePath, async tempPath => {
      const { downloadFile } = await import('@/module')
      await downloadFile(source.url, {
        title: path.basename(sourcePath),
        filepath: tempPath,
        headers: toDownloadHeaders(video.headers),
        backupUrls: source.backupUrls
      })
    })
    return sourcePath
  } finally {
    if (progress) {
      endSummaryProgressTimer({
        scope: 'asr',
        stage: '下载媒体',
        ...progress,
        details: source.label
      })
    }
  }
}

export const prepareExtractedAudio = async (
  config: summaryParseConfig,
  sourcePath: string,
  cachedAudioPath: string,
  runner: ExecRunner,
  progress?: SummaryLinkProgressContext,
  title?: string
): Promise<string> => {
  if (fileExists(cachedAudioPath)) {
    logSummaryProgress({
      scope: 'asr',
      stage: '命中抽音缓存，跳过转码',
      level: 'info',
      ...progress,
      taskId: progress?.taskId ?? 'unknown',
      title: progress?.title ?? title
    })
    return cachedAudioPath
  }

  await publishMediaFile(cachedAudioPath, tempPath => extractAudio(config, sourcePath, tempPath, runner, progress))
  return cachedAudioPath
}

export const buildExtractAudioCommand = (
  config: summaryParseConfig,
  sourcePath: string,
  audioPath: string,
  withProgress = false
): ExecInvocation => {
  const args = [
    '-y',
    '-i',
    sourcePath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'libmp3lame',
    '-b:a',
    `${Math.max(8, config.asr.audioBitrateKbps)}k`
  ]

  if (withProgress) {
    args.push('-progress', 'pipe:2', '-nostats')
  }

  return {
    file: config.asr.ffmpegPath,
    args: [...args, audioPath]
  }
}

const extractAudio = async (
  config: summaryParseConfig,
  sourcePath: string,
  audioPath: string,
  runner: ExecRunner,
  progress?: SummaryLinkProgressContext
): Promise<void> => {
  const command = buildExtractAudioCommand(config, sourcePath, audioPath)
  if (progress) {
    startSummaryProgressTimer({
      scope: 'asr',
      stage: '抽音/转码',
      ...progress
    })
  }

  try {
    await runner(command)
  } catch (error) {
    throw new Error(buildExecErrorSummary(error, command))
  } finally {
    if (progress) {
      endSummaryProgressTimer({
        scope: 'asr',
        stage: '抽音/转码',
        ...progress
      })
    }
  }
}

const buildSplitAudioCommand = (
  config: summaryParseConfig,
  audioPath: string,
  segmentSeconds: number,
  segmentPattern: string
): ExecInvocation => {
  const args = [
    '-y',
    '-i',
    audioPath,
    '-f',
    'segment',
    '-segment_time',
    String(segmentSeconds),
    '-c',
    'copy'
  ]

  return {
    file: config.asr.ffmpegPath,
    args: [...args, segmentPattern]
  }
}

const listGeneratedSegments = (prefix: string, extension: string): string[] => {
  const directory = path.dirname(prefix)
  const basename = path.basename(prefix)
  return fs.readdirSync(directory)
    .filter(item => item.startsWith(basename) && item.endsWith(extension))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
    .map(item => path.join(directory, item))
}

export const splitAudioIfNeeded = async (
  config: summaryParseConfig,
  segmentCache: { manifestPath: string; segmentPrefix: string },
  audioPath: string,
  durationSeconds: number | undefined,
  runner: ExecRunner,
  progress?: SummaryLinkProgressContext
): Promise<string[]> => {
  const segmentSeconds = Math.max(60, config.asr.maxSegmentMinutes * 60)
  if (!durationSeconds || durationSeconds <= segmentSeconds) {
    return [audioPath]
  }

  const segmentExtension = path.extname(audioPath) || '.mp3'
  const totalSegments = Math.ceil(durationSeconds / segmentSeconds)
  const cachedSegmentPaths = readCachedSegmentPaths(
    segmentCache.manifestPath,
    segmentCache.segmentPrefix,
    segmentExtension
  )

  if (cachedSegmentPaths) {
    logSummaryProgress({
      scope: 'asr',
      stage: '命中切片缓存，跳过切片',
      level: 'info',
      ...progress,
      taskId: progress?.taskId ?? 'unknown',
      title: progress?.title,
      details: `总段数 ${cachedSegmentPaths.length}`
    })
    return cachedSegmentPaths
  }

  const segmentPrefix = `${segmentCache.segmentPrefix}tmp-${randomUUID()}_`
  const command = buildSplitAudioCommand(config, audioPath, segmentSeconds, `${segmentPrefix}%03d${segmentExtension}`)

  if (progress) {
    startSummaryProgressTimer({
      scope: 'asr',
      stage: '切片',
      ...progress,
      details: `总段数预计 ${totalSegments}`
    })
  }

  try {
    await runner(command)
    const segmentPaths = listGeneratedSegments(segmentPrefix, segmentExtension)
    if (segmentPaths.length === 0) throw new Error('音频切片未生成任何产物')
    if (!writeSharedCacheFileAtomically(segmentCache.manifestPath, JSON.stringify({ segmentPaths }))) {
      logSummaryMessage('切片缓存清单写入失败，已忽略', { taskId: progress?.taskId, level: 'warn' })
    }
    return segmentPaths
  } catch (error) {
    try {
      cleanupTempFiles(listGeneratedSegments(segmentPrefix, segmentExtension))
    } catch (cleanupError) {
      logSummaryMessage(`扫描待清理切片失败：${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`, {
        taskId: progress?.taskId,
        level: 'warn'
      })
    }
    throw new Error(buildExecErrorSummary(error, command))
  } finally {
    if (progress) {
      endSummaryProgressTimer({
        scope: 'asr',
        stage: '切片',
        ...progress,
        details: `总段数 ${totalSegments}`
      })
    }
  }
}

const formatTimestampLabel = (seconds: number): string => {
  const totalSeconds = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const remainingSeconds = totalSeconds % 60

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
  }

  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
}

export const resolveVideoDurationSeconds = async (
  sourcePath: string,
  fallbackSeconds: number | undefined,
  progress?: SummaryLinkProgressContext
): Promise<number | undefined> => {
  try {
    const durationSeconds = await getMediaDuration(sourcePath)
    if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
      return durationSeconds
    }
  } catch (error) {
    logSummaryMessage(`媒体时长探测失败，回退平台时长：${error instanceof Error ? error.message : String(error)}`, {
      taskId: progress?.taskId,
      level: 'debug'
    })
  }

  return Number.isFinite(fallbackSeconds) && (fallbackSeconds ?? 0) > 0
    ? fallbackSeconds
    : undefined
}

const buildFrameTimestamps = (
  durationSeconds: number,
  frameConfig: NormalizedVideoFrameConfig
): number[] => {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return []

  const rawCount = Math.floor(durationSeconds / frameConfig.minIntervalSeconds)
  const count = Math.max(1, Math.min(frameConfig.maxImages, rawCount > 0 ? rawCount : 1))
  const unclampedStart = Math.max(0, frameConfig.skipStartSeconds)
  const unclampedEnd = Math.max(0, durationSeconds - frameConfig.skipEndSeconds)
  const windowStart = unclampedStart < unclampedEnd ? unclampedStart : 0
  const windowEnd = unclampedStart < unclampedEnd ? unclampedEnd : durationSeconds
  const clampTimestamp = (value: number): number => {
    return Math.min(windowEnd, Math.max(windowStart, value))
  }

  if (count === 1) {
    return [clampTimestamp(durationSeconds / 2)]
  }

  const interval = durationSeconds / count
  const timestamps: number[] = []
  for (let index = 1; index <= count; index += 1) {
    const clamped = clampTimestamp(interval * index)
    const previous = timestamps.at(-1)
    if (previous === undefined || Math.abs(previous - clamped) >= 0.001) {
      timestamps.push(clamped)
    }
  }

  return timestamps
}

const buildExtractVideoFrameCommand = (
  config: summaryParseConfig,
  sourcePath: string,
  timestampSeconds: number,
  framePath: string
): ExecInvocation => {
  return {
    file: config.asr.ffmpegPath,
    args: [
      '-y',
      '-ss',
      String(Math.max(0, timestampSeconds)),
      '-i',
      sourcePath,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      '-an',
      framePath
    ]
  }
}

export const extractVideoFrames = async (
  config: summaryParseConfig,
  video: SummaryInput['videos'][number],
  frameConfig: NormalizedVideoFrameConfig,
  frameSource: SummaryDownloadSource,
  sourceCachePath: string,
  cachePaths: { manifestPath: string; framePrefix: string },
  runner: ExecRunner,
  progress?: SummaryLinkProgressContext
): Promise<SummaryInput['videoFrames'][number]['images']> => {
  const cachedManifest = readCachedFrameManifest(cachePaths.manifestPath, cachePaths.framePrefix)
  if (cachedManifest) {
    logSummaryProgress({
      scope: 'asr',
      stage: '命中抽帧缓存，跳过抽帧',
      level: 'info',
      ...progress,
      taskId: progress?.taskId ?? 'unknown',
      title: progress?.title ?? video.title,
      details: `共 ${cachedManifest.framePaths.length} 张`
    })
    return cachedManifest.framePaths.map((framePath, index) => ({
      type: 'image',
      url: pathToFileURL(framePath).href,
      alt: `视频画面 ${index + 1}/${cachedManifest.framePaths.length}${cachedManifest.timestamps[index] !== undefined ? ` ${formatTimestampLabel(cachedManifest.timestamps[index]!)}` : ''}`
    }))
  }

  const sourcePath = await downloadMedia(sourceCachePath, frameSource, video, progress)
  const durationSeconds = await resolveVideoDurationSeconds(sourcePath, video.durationSeconds, progress)
  if (!durationSeconds) return []

  const timestamps = buildFrameTimestamps(durationSeconds, frameConfig)
  if (timestamps.length === 0) return []

  if (progress) {
    startSummaryProgressTimer({
      scope: 'asr',
      stage: '视频抽帧',
      ...progress,
      details: `共 ${timestamps.length} 张`
    })
  }

  const framePrefix = `${cachePaths.framePrefix}_tmp-${randomUUID()}`
  const framePaths: string[] = []

  try {
    for (const [index, timestampSeconds] of timestamps.entries()) {
      const framePath = `${framePrefix}_${String(index).padStart(3, '0')}.jpg`
      const command = buildExtractVideoFrameCommand(config, sourcePath, timestampSeconds, framePath)
      logSummaryProgress({
        scope: 'asr',
        stage: `抽帧 第 ${index + 1}/${timestamps.length} 张`,
        ...progress,
        taskId: progress?.taskId ?? 'unknown',
        title: progress?.title ?? video.title,
        details: formatTimestampLabel(timestampSeconds)
      })

      framePaths.push(framePath)
      try {
        await runner(command)
        if (!fileExists(framePath)) throw new Error('视频抽帧未生成图像')
      } catch (error) {
        throw new Error(buildExecErrorSummary(error, command))
      }
    }
  } catch (error) {
    cleanupTempFiles(framePaths)
    throw error
  } finally {
    if (progress) {
      endSummaryProgressTimer({
        scope: 'asr',
        stage: '视频抽帧',
        ...progress,
        details: `共 ${timestamps.length} 张`
      })
    }
  }

  if (!writeSharedCacheFileAtomically(cachePaths.manifestPath, JSON.stringify({ framePaths, timestamps }))) {
    logSummaryMessage('抽帧缓存清单写入失败，已忽略', { taskId: progress?.taskId, level: 'warn' })
  }

  return framePaths.map((framePath, index) => ({
    type: 'image',
    url: pathToFileURL(framePath).href,
    alt: `视频画面 ${index + 1}/${timestamps.length} ${formatTimestampLabel(timestamps[index] ?? 0)}`
  }))
}

export const prepareLocalAudioInput = async (
  config: summaryParseConfig,
  segmentPath: string,
  wavPath: string,
  runner: ExecRunner
): Promise<string> => {
  if (path.extname(segmentPath).toLowerCase() === '.wav') return segmentPath

  const command = {
    file: config.asr.ffmpegPath,
    args: ['-y', '-i', segmentPath, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', wavPath]
  }
  try {
    await runner(command)
    return wavPath
  } catch (error) {
    throw new Error(buildExecErrorSummary(error, command))
  }
}
