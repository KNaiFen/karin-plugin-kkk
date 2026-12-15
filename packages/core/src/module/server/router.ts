/**
 * 视频流服务路由
 */
import fs from 'node:fs'
import path from 'node:path'

import {
  createNotFoundResponse,
  logger
} from 'node-karin'
import type { Request, RequestHandler, Response } from 'node-karin/express'
import { renderVideoPreviewPage } from 'template/server'

import { Common } from '@/module/utils'
import { Root } from '@/root'

interface ByteRange {
  start: number
  end: number
}

/**
 * 解析单个 HTTP 字节范围。超出文件末尾的 end 会被截断，无法满足的范围返回 null。
 */
const parseSingleByteRange = (rangeHeader: string, fileSize: number): ByteRange | null => {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim())
  if (!match || fileSize <= 0) {
    return null
  }

  const [, startText, endText] = match
  if (!startText) {
    if (!endText) {
      return null
    }

    const suffixLength = Number(endText)
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return null
    }

    return {
      start: Math.max(fileSize - suffixLength, 0),
      end: fileSize - 1
    }
  }

  const start = Number(startText)
  if (!Number.isSafeInteger(start) || start >= fileSize) {
    return null
  }

  if (!endText) {
    return { start, end: fileSize - 1 }
  }

  const requestedEnd = Number(endText)
  if (!Number.isSafeInteger(requestedEnd) || start > requestedEnd) {
    return null
  }

  return {
    start,
    end: Math.min(requestedEnd, fileSize - 1)
  }
}

const getAvailableVideoPreview = (req: Request, res: Response) => {
  const token = req.params.token
  const info = typeof token === 'string' ? Common.getVideoPreview(token) : null
  if (!info || info.removedAt || !fs.existsSync(info.filePath)) {
    createNotFoundResponse(res, '视频预览不存在或文件已删除')
    return null
  }
  return info
}

/**
 * 视频文件流传输
 * GET /api/kkk/stream/:token
 * @param req 请求对象。
 * @param res 响应对象。
 */
export const videoStreamRouter: RequestHandler = (req, res) => {
  const previewInfo = getAvailableVideoPreview(req, res)
  if (!previewInfo) return
  const videoPath = previewInfo.filePath

  try {
    const stats = fs.statSync(videoPath)
    const fileSize = stats.size
    const range = req.headers.range

    if (range) {
      const parsedRange = parseSingleByteRange(range, fileSize)

      if (!parsedRange) {
        res.setHeader('Content-Range', `bytes */${fileSize}`)
        res.setHeader('Accept-Ranges', 'bytes')
        res.status(416).send('Requested range not satisfiable')
        return
      }

      const { start, end } = parsedRange
      const chunksize = (end - start) + 1
      const file = fs.createReadStream(videoPath, { start, end })
      const head = {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': 'video/mp4'
      }

      res.writeHead(206, head)
      file.pipe(res)
      file.on('error', (err) => {
        logger.error(`读取视频文件流时出错 (Range: ${start}-${end}): ${err.message}`)
        if (!res.writableEnded) {
          res.end()
        }
      })
    } else {
      const head = {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes'
      }
      res.writeHead(200, head)
      const file = fs.createReadStream(videoPath)
      file.pipe(res)
      file.on('error', (err) => {
        logger.error(`读取视频文件流时出错 (Full): ${err.message}`)
        if (!res.headersSent) {
          try {
            createNotFoundResponse(res, '读取视频文件时出错')
          } catch (e) {
            logger.error('发送读取错误响应失败:', e)
            if (!res.writableEnded) {
              res.end()
            }
          }
        } else if (!res.writableEnded) {
          res.end()
        }
      })
    }
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      if (!res.headersSent) createNotFoundResponse(res, '视频文件未找到')
      else if (!res.writableEnded) res.end()
    } else {
      logger.error(`处理视频数据请求时发生错误: ${error.message}`)
      if (!res.headersSent) {
        createNotFoundResponse(res, '服务器内部错误')
      } else if (!res.writableEnded) {
        res.end()
      }
    }
  }
}

/**
 * 视频播放页面
 * GET /api/kkk/video/:token
 * @param req 请求对象。
 * @param res 响应对象。
 */
export const getVideoRouter: RequestHandler = (req, res) => {
  const previewInfo = getAvailableVideoPreview(req, res)
  if (!previewInfo) return
  const htmlContent = renderVideoPreviewPage({
    filename: previewInfo.filename,
    videoUrl: `/api/kkk/stream/${previewInfo.token}`,
    removeCache: previewInfo.removeCache,
    createdAt: previewInfo.createdAt,
    expireAt: previewInfo.expireAt,
    eventsUrl: `/api/kkk/video/${previewInfo.token}/events`,
    resourcePaths: {
      cssDir: path.join(Root.pluginPath, 'lib'),
      imageDir: path.join(Root.pluginPath, 'resources', 'image')
    }
  })

  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.send(htmlContent)
}

/**
 * 视频预览状态事件流。
 * 持续向前端推送剩余有效期与删除状态，并在预览失效后自动结束连接。
 * @param req 请求对象。
 * @param res 响应对象。
 */
export const videoPreviewEventsRouter: RequestHandler = (req, res) => {
  const previewInfo = getAvailableVideoPreview(req, res)
  if (!previewInfo) return

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  let timer: NodeJS.Timeout | null = null
  /**
   * 推送一次最新的预览状态到客户端。
   * @returns 当前预览是否已被删除或失效。
   */
  const sendPayload = () => {
    const registeredInfo = Common.getVideoPreview(previewInfo.token)
    const currentInfo = registeredInfo ?? previewInfo
    const now = Date.now()
    const remainingMs = currentInfo.expireAt ? Math.max(currentInfo.expireAt - now, 0) : null
    const removed = !registeredInfo || Boolean(currentInfo.removedAt) || !fs.existsSync(currentInfo.filePath)
    if (registeredInfo && removed && !currentInfo.removedAt) {
      Common.markVideoPreviewRemoved(currentInfo.filePath)
    }
    const payload = {
      filename: currentInfo.filename,
      removeCache: currentInfo.removeCache,
      createdAt: currentInfo.createdAt,
      expireAt: currentInfo.expireAt,
      remainingMs,
      removed,
      serverNow: now
    }
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
    return removed
  }

  const shouldCloseImmediately = sendPayload()
  if (shouldCloseImmediately) {
    res.end()
    return
  }

  timer = setInterval(() => {
    const removed = sendPayload()
    if (removed) {
      if (timer) {
        clearInterval(timer)
        timer = null
      }
      res.end()
    }
  }, 1000)

  res.on('close', () => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  })
}
