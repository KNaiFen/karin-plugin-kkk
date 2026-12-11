import fs from 'node:fs'
import path from 'node:path'

import { logger } from 'node-karin'
import type { AxiosInstance } from 'node-karin/axios'

import { Config } from '../Config'
import { executeSafeAxiosRequest, OutboundPolicyError } from '../OutboundRequest'
import {
  buildSharedCacheFilename,
  type CacheIdentity
} from '../sharedCache'
import { sanitizeFilename } from './helpers'

/**
 * 图片下载结果
 */
export interface ImageDownloadResult {
  /**
   * 本地文件路径（使用 file:// 协议）
   */
  filePath: string
  /**
   * 是否需要自动删除
   */
  shouldDelete: boolean
}

/**
 * 图片下载管理器
 * 根据配置决定是否本地下载图片，并管理临时文件的生命周期
 */
export class ImageDownloader {
  private axiosInstance: AxiosInstance
  private tempDir: string
  private sharedCacheDir: string
  private readonly maxRetries: number = 3
  private readonly retryDelay: number = 1000 // 初始重试延迟（毫秒）

  /**
   * 创建图片下载管理器实例
   * @param axiosInstance - Axios 实例
   * @param tempDir - 临时文件目录
   */
  constructor(axiosInstance: AxiosInstance, tempDir: string, sharedCacheDir?: string) {
    this.axiosInstance = axiosInstance
    this.tempDir = tempDir
    this.sharedCacheDir = sharedCacheDir ?? tempDir

    // 确保临时目录存在
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true })
    }
    if (!fs.existsSync(this.sharedCacheDir)) {
      fs.mkdirSync(this.sharedCacheDir, { recursive: true })
    }
  }

  /**
   * 处理图片 URL，根据配置决定返回格式
   * @param imageUrl - 图片 URL
   * @param title - 作品标题（用于文件命名）
   * @param index - 图片索引（用于多图场景）
   * @returns 处理后的图片路径（HTTP URL / file:// 协议 / base64://）
   */
  async processImage(
    imageUrl: string,
    title?: string,
    index?: number,
    cacheIdentity?: CacheIdentity
  ): Promise<string> {
    const mode = Config.upload.imageSendMode

    switch (mode) {
      case 'base64':
        // base64 模式：下载并转换为 base64
        try {
          return await this.downloadAndConvertToBase64(imageUrl, title, index, cacheIdentity)
        } catch (error) {
          if (error instanceof OutboundPolicyError) throw error
          logger.error(`图片转换 base64 失败，回退到原始 URL: ${imageUrl}`, error)
          return imageUrl
        }

      case 'file':
        // file 协议模式：下载到本地并返回 file:// 协议
        try {
          const result = await this.downloadImage(imageUrl, title, index, cacheIdentity)
          
          // 如果需要自动删除，设置延迟删除任务
          if (result.shouldDelete) {
            this.scheduleDelete(result.filePath)
          }

          return result.filePath
        } catch (error) {
          if (error instanceof OutboundPolicyError) throw error
          logger.error(`图片下载失败，回退到原始 URL: ${imageUrl}`, error)
          return imageUrl
        }

      case 'url':
      default:
        // URL 模式：直接返回原始 HTTP URL
        return imageUrl
    }
  }

  /**
   * 下载图片并转换为 base64
   * @param imageUrl - 图片 URL
   * @returns base64 格式的图片数据
   */
  private async downloadAndConvertToBase64(
    imageUrl: string,
    title?: string,
    index?: number,
    cacheIdentity?: CacheIdentity
  ): Promise<string> {
    const sharedCachePath = this.resolveSharedCachePath(imageUrl, cacheIdentity)
    const sourcePath = sharedCachePath ?? (Config.app.removeCache
      ? undefined
      : path.join(this.tempDir, this.generateFilename(imageUrl, title, index)))

    let buffer: Buffer
    if (sourcePath && fs.existsSync(sourcePath)) {
      buffer = fs.readFileSync(sourcePath)
    } else {
      buffer = await this.downloadWithRetry(imageUrl)
      if (sourcePath) fs.writeFileSync(sourcePath, buffer)
    }

    logger.debug(`图片已转换为 base64: ${imageUrl.substring(0, 50)}...`)
    return `base64://${buffer.toString('base64')}`
  }


  /**
   * 下载图片到本地
   * @param imageUrl - 图片 URL
   * @param title - 作品标题
   * @param index - 图片索引
   * @returns 下载结果
   */
  private async downloadImage(
    imageUrl: string,
    title?: string,
    index?: number,
    cacheIdentity?: CacheIdentity
  ): Promise<ImageDownloadResult> {
    // 生成文件名
    const filename = this.generateFilename(imageUrl, title, index)
    const filePath = path.join(this.tempDir, filename)
    const sharedCachePath = this.resolveSharedCachePath(imageUrl, cacheIdentity)

    if (sharedCachePath && fs.existsSync(sharedCachePath)) {
      this.copySharedCacheToTarget(sharedCachePath, filePath)
      logger.debug(`图片已从共享缓存复用: ${filePath}`)
      return {
        filePath: `file://${filePath}`,
        shouldDelete: true
      }
    }

    const buffer = await this.downloadWithRetry(imageUrl)
    const sourcePath = sharedCachePath ?? filePath
    fs.writeFileSync(sourcePath, buffer)

    if (sharedCachePath) {
      this.copySharedCacheToTarget(sharedCachePath, filePath)
    }

    logger.debug(`图片已下载: ${filePath}`)

    return {
      filePath: `file://${filePath}`,
      shouldDelete: true
    }
  }

  /**
   * 带重试机制的图片下载
   * @param imageUrl - 图片 URL
   * @param retryCount - 当前重试次数
   * @returns 图片字节
   */
  private async downloadWithRetry(
    imageUrl: string,
    retryCount: number = 0
  ): Promise<Buffer> {
    try {
      const { response } = await executeSafeAxiosRequest<Buffer | ArrayBuffer>({
        url: imageUrl,
        method: 'GET',
        responseType: 'arraybuffer',
        timeout: 30000
      }, {
        profile: 'generic-public',
        requester: (config) => this.axiosInstance.get(config.url!, config)
      })

      if (retryCount > 0) {
        logger.info(`图片下载成功（重试 ${retryCount} 次后）: ${imageUrl.substring(0, 50)}...`)
      }

      return Buffer.isBuffer(response.data) ? response.data : Buffer.from(response.data)
    } catch (error) {
      if (error instanceof OutboundPolicyError) throw error
      if (retryCount < this.maxRetries) {
        const delay = this.retryDelay * Math.pow(2, retryCount) // 指数退避
        logger.warn(
          `图片下载失败，${delay}ms 后进行第 ${retryCount + 1}/${this.maxRetries} 次重试: ${imageUrl.substring(0, 50)}...`,
          error
        )

        // 等待后重试
        await this.sleep(delay)
        return this.downloadWithRetry(imageUrl, retryCount + 1)
      }

      // 重试次数用尽，抛出错误
      logger.error(`图片下载失败，已重试 ${this.maxRetries} 次: ${imageUrl}`, error)
      throw error
    }
  }

  /**
   * 延迟函数
   * @param ms - 延迟毫秒数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }


  /**
   * 生成文件名
   * @param imageUrl - 图片 URL
   * @param title - 作品标题
   * @param index - 图片索引
   * @returns 文件名
   */
  private generateFilename(
    imageUrl: string,
    title?: string,
    index?: number
  ): string {
    // 获取文件扩展名
    const ext = this.getExtension(imageUrl)
    
    // 根据 removeCache 配置决定文件名
    if (Config.app.removeCache) {
      // 使用时间戳
      const timestamp = Date.now()
      const indexSuffix = index !== undefined ? `_${index}` : ''
      return `tmp_${timestamp}${indexSuffix}${ext}`
    } else {
      // 使用作品标题
      const safeTitle = title ? sanitizeFilename(title) : `image_${Date.now()}`
      const indexSuffix = index !== undefined ? `_${index}` : ''
      return `${safeTitle}${indexSuffix}${ext}`
    }
  }

  /**
   * 从 URL 中提取文件扩展名
   * @param url - 图片 URL
   * @returns 文件扩展名（包含点号）
   */
  private getExtension(url: string): string {
    try {
      const urlObj = new URL(url)
      const pathname = urlObj.pathname
      const ext = path.extname(pathname)
      
      // 如果有扩展名且是常见图片格式，使用它
      if (ext && /^\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(ext)) {
        return ext
      }
    } catch {
      // URL 解析失败，继续使用默认扩展名
    }
    
    // 默认使用 .jpg
    return '.jpg'
  }

  /**
   * 安排文件删除任务
   * @param filePath - 文件路径（file:// 协议）
   */
  private scheduleDelete(filePath: string): void {
    // 移除 file:// 协议前缀
    const actualPath = filePath.replace(/^file:\/\//, '')
    
    // 10 分钟后删除文件
    setTimeout(() => {
      this.deleteFile(actualPath)
    }, 10 * 60 * 1000)
  }

  /**
   * 删除文件
   * @param filePath - 文件路径
   */
  private deleteFile(filePath: string): void {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath)
        logger.debug(`临时图片已删除: ${filePath}`)
      }
    } catch (error) {
      logger.error(`删除临时图片失败: ${filePath}`, error)
    }
  }

  /**
   * 批量处理图片
   * @param imageUrls - 图片 URL 数组
   * @param title - 作品标题
   * @returns 处理后的图片路径数组
   */
  async processImages(
    imageUrls: string[],
    title?: string,
    cacheIdentityFactory?: (url: string, index: number) => CacheIdentity | undefined
  ): Promise<string[]> {
    const results = await Promise.all(
      imageUrls.map((url, index) => this.processImage(url, title, index, cacheIdentityFactory?.(url, index)))
    )
    return results
  }

  private resolveSharedCachePath(
    imageUrl: string,
    cacheIdentity?: CacheIdentity
  ): string | null {
    if (!cacheIdentity) return null
    return path.join(
      this.sharedCacheDir,
      buildSharedCacheFilename(cacheIdentity.key, this.getExtension(imageUrl))
    )
  }

  private copySharedCacheToTarget(sourcePath: string, targetPath: string): void {
    if (sourcePath === targetPath) return

    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath)
    }

    try {
      fs.linkSync(sourcePath, targetPath)
    } catch {
      fs.copyFileSync(sourcePath, targetPath)
    }
  }
}
