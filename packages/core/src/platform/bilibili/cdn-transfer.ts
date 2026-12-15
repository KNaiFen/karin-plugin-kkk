import { open, rm } from 'node:fs/promises'

import { isDownloadDiskError, isDownloadHttpRefusal } from '@/module/utils/Network/helpers'

import {
  type BilibiliCdnCandidate,
  bilibiliCdnRefusal,
  readBilibiliCdnRange,
  withBilibiliCdnConnection
} from './cdn'

const WINDOW = 1024 * 1024
const STALL_TIMEOUT = 10_000

/** 尝试当前 CDN 的分段下载，返回 undefined 时可用全新文件降级为单连接。 */
export const downloadBilibiliCdnSegments = async (
  candidate: BilibiliCdnCandidate,
  filepath: string,
  options: Parameters<typeof readBilibiliCdnRange>[1],
  throttled: boolean
): Promise<number | undefined> => {
  if (candidate.sample?.refusedStatus) throw bilibiliCdnRefusal(candidate.sample.refusedStatus)
  if (throttled || (candidate.sample && !candidate.sample.totalBytes)) return

  const controller = new AbortController()
  const requestRange = async (start: number, end: number) =>
    await withBilibiliCdnConnection(controller.signal, async () => {
      const stall = new AbortController()
      const timer = setTimeout(() => stall.abort(new Error('B 站 CDN 分段下载停传')), STALL_TIMEOUT)
      try {
        return await readBilibiliCdnRange(candidate.url, options, start, end,
          AbortSignal.any([controller.signal, stall.signal]), () => timer.refresh())
      } finally {
        clearTimeout(timer)
      }
    })
  let created = false
  try {
    const totalBytes = candidate.sample?.totalBytes ?? (await requestRange(0, 0))?.totalBytes
    if (!totalBytes || totalBytes < 4 * WINDOW) return

    const file = await open(filepath, 'wx')
    created = true
    let nextStart = 0
    try {
      const workers = await Promise.allSettled(Array.from({ length: 4 }, async () => {
        try {
          while (!controller.signal.aborted && nextStart < totalBytes) {
            const start = nextStart
            nextStart += WINDOW
            const end = Math.min(start + WINDOW, totalBytes) - 1
            const part = await requestRange(start, end)
            if (!part || part.totalBytes !== totalBytes) throw new Error('B 站 CDN 分段总大小不一致')
            let written = 0
            while (written < part.data.length) {
              const { bytesWritten } = await file.write(part.data, written, part.data.length - written, start + written)
              written += bytesWritten
            }
          }
        } catch (error) {
          controller.abort(error)
          throw error
        }
      }))
      for (const worker of workers) {
        if (worker.status === 'rejected' && isDownloadDiskError(worker.reason)) throw worker.reason
      }
      for (const worker of workers) {
        if (worker.status === 'rejected' && isDownloadHttpRefusal(worker.reason?.response?.status ?? 0)) throw worker.reason
      }
      controller.signal.throwIfAborted()
      return totalBytes
    } finally {
      await file.close()
    }
  } catch (error) {
    if (created) {
      try {
        await rm(filepath, { force: true })
      } catch (cleanupError) {
        if (!isDownloadDiskError(error)) throw cleanupError
      }
    }
    const status = (error as { response?: { status?: number } })?.response?.status
    if (isDownloadDiskError(error) || isDownloadHttpRefusal(status ?? 0)) throw error
  }
}
