import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export type VideoPreviewInfo = {
  token: string
  filename: string
  filePath: string
  createdAt: number
  expireAt?: number
  removeCache: boolean
  removedAt?: number
  cleanupAt?: number
}

export class VideoPreviewStore {
  private static readonly REMOVED_RETENTION_MS = 5 * 60 * 1000
  private static readonly SWEEP_INTERVAL_MS = 10 * 60 * 1000

  private readonly state = new Map<string, VideoPreviewInfo>()

  constructor () {
    const cleanupTimer = setInterval(() => {
      this.prune()
    }, VideoPreviewStore.SWEEP_INTERVAL_MS)
    cleanupTimer.unref?.()
  }

  register (filePath: string, removeCache: boolean, ttlMs: number): VideoPreviewInfo {
    this.prune()
    const filename = path.basename(filePath)
    const createdAt = Date.now()
    const expireAt = removeCache ? createdAt + ttlMs : undefined
    const info: VideoPreviewInfo = {
      token: randomBytes(16).toString('base64url'),
      filename,
      filePath,
      createdAt,
      expireAt,
      removeCache
    }
    this.state.set(info.token, info)
    return info
  }

  get (token: string): VideoPreviewInfo | null {
    this.prune()
    return this.state.get(token) ?? null
  }

  markRemoved (tokenOrFilePath: string): VideoPreviewInfo | null {
    this.prune()
    const direct = this.state.get(tokenOrFilePath)
    const removedAt = Date.now()
    let firstRemoved: VideoPreviewInfo | null = null
    for (const info of direct ? [direct] : this.state.values()) {
      if (!direct && info.filePath !== tokenOrFilePath && info.filename !== tokenOrFilePath) continue
      const updated = { ...info, removedAt, cleanupAt: removedAt + VideoPreviewStore.REMOVED_RETENTION_MS }
      this.state.set(info.token, updated)
      firstRemoved ??= updated
    }
    return firstRemoved
  }

  private prune (now = Date.now()) {
    for (const [token, info] of this.state) {
      const fileMissing = !fs.existsSync(info.filePath)
      const shouldMarkRemoved = !info.removedAt && (
        (info.removeCache && typeof info.expireAt === 'number' && now >= info.expireAt && fileMissing) ||
        (!info.removeCache && fileMissing)
      )

      if (shouldMarkRemoved) {
        const removedAt = now
        this.state.set(token, {
          ...info,
          removedAt,
          cleanupAt: removedAt + VideoPreviewStore.REMOVED_RETENTION_MS
        })
        continue
      }

      if (info.cleanupAt && now >= info.cleanupAt) {
        this.state.delete(token)
      }
    }
  }
}
