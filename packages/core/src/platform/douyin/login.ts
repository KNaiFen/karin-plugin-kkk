import fs from 'node:fs'
import { platform } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { newInjectedPage } from 'fingerprint-injector'
import { karin, karinPathTemp, logger, Message } from 'node-karin'

import { Common, QRCodeScanner, Render, Root } from '@/module'
import { reloadAmagiConfig } from '@/module/utils/amagiClient'
import { Config } from '@/module/utils/Config'

type Snapka = typeof import('@karinjs/plugin-puppeteer')['snapka']
type Page = Awaited<ReturnType<Awaited<ReturnType<Snapka['launch']>>['browser']['newPage']>>
type LoginRequest = { resourceType: () => string, url: () => string, abort: () => Promise<void>, continue: () => Promise<void> }
type LoginResponse = { url: () => string, headers: () => Record<string, string>, text: () => Promise<string> }

/**
 * 截图函数
 * @param page Puppeteer 页面对象
 * @param screenshotPath 截图保存路径
 */
const safeScreenshot = async (page: Page, screenshotPath: string) => {
  try {
    await page.screenshot({
      path: screenshotPath
    })
    logger.debug(`截图已保存: ${screenshotPath}`)
  } catch (error) {
    logger.warn('截图失败（已忽略）:', error)
  }
}

export const douyinLogin = async (e: Message) => {
  const { snapka } = await import('@karinjs/plugin-puppeteer')
  const puppeteer = await snapka.launch({
    headless: 'new',
    protocolTimeout: 60000,
    args: [
      '--disable-blink-features=AutomationControlled', // 禁用自动化控制特征，避免网站检测到自动化工具
      '--mute-audio', // 静音处理，防止页面播放音频
      '--window-size=800,600', // 设置浏览器窗口大小为 800x600 像素
      '--disable-gpu', // 禁用 GPU 加速，减少资源占用和潜在兼容性问题
      '--no-sandbox', // 禁用沙箱模式，某些环境下需要（如容器环境）
      '--disable-setuid-sandbox', // 禁用 setuid 沙箱，与 --no-sandbox 配合使用
      '--no-zygote', // 禁用 zygote 进程，减少内存占用和启动时间
      '--disable-extensions', // 禁用浏览器扩展，减少资源消耗
      '--disable-dev-shm-usage', // 禁用 /dev/shm 内存共享，解决某些环境下的内存限制问题
      '--disable-background-networking', // 禁用后台网络活动，减少不必要的网络请求
      '--disable-sync', // 禁用同步功能，如书签、设置等同步
      '--disable-crash-reporter', // 禁用崩溃报告器，减少资源占用
      '--disable-translate', // 禁用页面自动翻译功能
      '--disable-notifications', // 禁用浏览器通知，避免弹窗干扰
      '--disable-device-discovery-notifications', // 禁用设备发现通知（如附近的打印机等）
      '--disable-accelerated-2d-canvas', // 禁用加速的 2D 画布，减少 GPU 依赖
      '--autoplay-policy=user-gesture-required', // 设置自动播放策略为需要用户交互
      '--disable-web-security', // 禁用 Web 安全策略（如跨域限制），减少检查开销
      '--disable-features=IsolateOrigins,site-per-process', // 禁用-features=IsolateOrigins,site-per-process', // 禁用源隔离和站点进程隔离，减少进程数量
      '--disable-site-isolation-trials', // 禁用站点隔离试验功能
      '--disable-features=VizDisplayCompositor', // 禁用 Viz 显示合成器，简化渲染流程
      '--js-flags=--max-old-space-size=128', // 限制 V8 引擎的最大堆内存为 128MB
      '--disable-software-rasterizer', // 禁用软件光栅化器，减少 CPU 资源占用
      '--disable-webgl', // 禁用 WebGL 3D 图形 API
      '--disable-webgl2', // 禁用 WebGL2 3D 图形 API
      '--disable-3d-apis', // 禁用所有 3D 相关 API，减少资源消耗
      '--disable-accelerated-video-decode', // 禁用硬件加速视频解码
      '--disable-background-timer-throttling', // 禁用后台定时器节流，确保定时器正常运行
      '--disable-backgrounding-occluded-windows', // 禁用被遮挡窗口的后台处理，保持活跃状态
      '--disable-breakpad', // 禁用 Breakpad 崩溃报告系统
      '--disable-component-extensions-with-background-pages', // 禁用带有背景页面的组件扩展
      '--disable-features=TranslateUI,BlinkGenPropertyTrees', // 禁用翻译 UI 和 Blink 属性树生成
      '--disable-ipc-flooding-protection', // 禁用 IPC 洪水保护，提高进程间通信效率
      '--disable-renderer-backgrounding' // 禁用渲染器进程的后台处理，保持渲染性能
    ],
    ignoreDefaultArgs: ['--enable-automation']
  })

  const msgIds: string[] = []
  const recallMessages = () => {
    const ids = msgIds.splice(0)
    void Promise.allSettled(ids.map(async id => e.bot.recallMsg(e.contact, id))).then(results => {
      for (const result of results) {
        if (result.status === 'rejected') logger.warn('撤回登录提示失败:', result.reason)
      }
    })
  }
  const { promise: outcome, resolve } = Promise.withResolvers<string>()
  let finished = false
  let deadline: NodeJS.Timeout | undefined
  let gcInterval: NodeJS.Timeout | undefined
  let validationTimer: NodeJS.Timeout | undefined
  let page: Page | undefined
  let requestHandler: ((request: LoginRequest) => void) | undefined
  let responseHandler: ((response: LoginResponse) => Promise<void>) | undefined
  let completeValidation: ((success: boolean) => void) | undefined

  const finish = (message: string) => {
    if (finished) return
    finished = true
    resolve(message)
  }
  const setDeadline = (ms: number, message: string) => {
    clearTimeout(deadline)
    deadline = setTimeout(() => finish(message), ms)
  }
  const replyTracked = async (message: Parameters<Message['reply']>[0]) => {
    const { messageId } = await e.reply(message, { reply: true })
    msgIds.push(messageId)
    if (finished) recallMessages()
  }

  let terminalMessage: string
  try {
    const loginPage = await newInjectedPage(puppeteer.browser, {
      fingerprintOptions: {
        devices: ['desktop'],
        operatingSystems: [platform() === 'win32' ? 'windows' : platform() === 'darwin' ? 'macos' : 'linux']
      }
    }) as Page
    page = loginPage

    await loginPage.setRequestInterception(true)
    requestHandler = request => {
      const resourceType = request.resourceType()
      const url = request.url()
      const shouldBlock = resourceType === 'media' || resourceType === 'font' || resourceType === 'stylesheet' ||
        /\.(mp4|webm|m3u8|flv|avi|mov|wmv|mkv)(\?|$)/i.test(url) ||
        url.includes('/aweme/') || url.includes('/video/') || url.includes('v.douyin.com') ||
        (resourceType === 'image' && !url.includes('qrcode') && !url.includes('data:image') &&
          (url.includes('.jpg') || url.includes('.jpeg') || url.includes('.webp')))
      void (shouldBlock ? request.abort() : request.continue()).catch(error => {
        if (!finished) logger.debug('处理登录页面请求失败:', error)
      })
    }
    loginPage.on('request', requestHandler)

    await loginPage.evaluateOnNewDocument(() => {
      HTMLMediaElement.prototype.play = function () {
        return Promise.reject(new Error('Video playback blocked'))
      }
      if (window.MediaSource) window.MediaSource = undefined as any
      window.IntersectionObserver = class {
        observe () { }
        unobserve () { }
        disconnect () { }
      } as any
    })
    await loginPage.goto('https://www.douyin.com', { timeout: 120000, waitUntil: 'domcontentloaded' })

    const qrTimeout = new AbortController()
    try {
      const qrCodeData = await Promise.race([
        waitQrcode(loginPage, qrTimeout.signal),
        delay(60000, undefined, { signal: qrTimeout.signal })
      ])
      qrTimeout.abort()
      if (!qrCodeData) throw new DOMException('获取二维码超时', 'TimeoutError')
      const renderData = qrCodeData.url ? { share_url: qrCodeData.url } : { qrCodeDataUrl: qrCodeData.originalImage }
      const loginQRcode = await Render(e, 'douyin/qrcodeImg', renderData)
      const base64Data = loginQRcode[0]?.file
      if (!base64Data) throw new Error('生成二维码图片失败')
      const buffer = Buffer.from(base64Data.replace(/^base64:\/\//, ''), 'base64')
      await fs.promises.writeFile(`${Common.tempDri.default}DouyinLoginQrcode.png`, buffer)
      await replyTracked(loginQRcode)
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError'
      if (timedOut) {
        await safeScreenshot(loginPage, path.join(karinPathTemp, Root.pluginName, 'DouyinLoginQrcodeError.png'))
        finish('获取二维码超时，请稍后重试')
      } else {
        logger.error('获取或发送二维码失败:', error)
        finish('获取二维码失败，请查看控制台日志')
      }
    } finally {
      qrTimeout.abort()
    }

    if (!finished) {
      let scanned = false
      let verifying = false
      let saving = false
      setDeadline(120000, '登录超时！二维码已失效！')
      gcInterval = setInterval(() => {
        void loginPage.evaluate(() => (window as Window & { gc?: () => void }).gc?.()).catch(error => {
          if (!finished) logger.debug('登录页面垃圾回收失败:', error)
        })
      }, 10000)

      const verify = async () => {
        // 限制从打开弹窗到验证码通过的总等待时间。
        setDeadline(160000, '二次验证超时，登录失败')
        await loginPage.waitForSelector('#uc-second-verify', { timeout: 5000 })
        const clicked = await loginPage.evaluate(() => {
          const xpath = '//text()[contains(., \'接收短信验证码\')]/ancestor::*[1]'
          const result = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
          const element = result.singleNodeValue as HTMLElement | null
          element?.click()
          return Boolean(element)
        })
        if (!clicked) logger.warn('未找到“接收短信验证码”按钮')
        const inputSelector = '#uc-second-verify input'
        await loginPage.waitForSelector(inputSelector, { timeout: 10000 })
        if (finished || saving) return
        await replyTracked('此次验证需要进行 2FA\n6 位数的验证码已发送至扫码设备绑定的手机号\n请在 60 秒内发送此验证码以通过 2FA')

        for (let attempt = 0; attempt < 2 && !finished && !saving; attempt++) {
          const ctx = await karin.ctx(e, { reply: true, time: 60, throwOnTimeout: false })
          if (finished || saving) return
          if (!ctx) {
            finish('验证码输入超时，登录失败')
            return
          }
          await loginPage.evaluate(selector => {
            const input = document.querySelector<HTMLInputElement>(selector)
            if (input) input.value = ''
          }, inputSelector)
          await loginPage.type(inputSelector, ctx.msg)
          if (finished || saving) return

          const validation = Promise.withResolvers<boolean>()
          validationTimer = setTimeout(() => validation.resolve(false), 5000)
          completeValidation = validation.resolve
          let success: boolean
          try {
            await loginPage.evaluate(() => {
              const verifyBtn = Array.from(document.querySelectorAll<HTMLElement>('*')).find(el => el.textContent?.trim() === '验证')
              verifyBtn?.click()
            })
            success = await validation.promise
          } finally {
            clearTimeout(validationTimer)
            completeValidation = undefined
          }
          if (finished || saving) return
          if (success) {
            logger.mark('2FA验证通过，等待最终登录确认...')
            setDeadline(30000, '二次验证已通过，但最终登录确认超时')
            return
          }
          if (attempt === 0) {
            await replyTracked('验证码错误，请重新发送正确的 6 位数验证码（剩余机会：1次）')
          }
        }
        if (!saving) finish('验证码错误，登录失败')
      }

      responseHandler = async response => {
        if (finished) return
        const url = response.url()
        if (!url.includes('check_qrconnect') && !(completeValidation && url.includes('validate_code'))) return
        try {
          if (url.includes('check_qrconnect') && response.headers()['set-cookie']?.includes('sid_guard')) {
            if (saving) return
            saving = true
            setDeadline(30000, '登录凭证保存超时，请重试')
            try {
              const cookies = await puppeteer.browser.cookies()
              if (finished) return
              const cookieString = cookies.map(cookie => `${cookie.name}=${cookie.value}`).join('; ')
              Config.Modify('cookies', 'douyin', cookieString)
              reloadAmagiConfig()
              finish('登录成功！用户登录凭证已保存至cookies.yaml')
            } catch (error) {
              logger.error('保存抖音登录凭证失败:', error)
              finish('登录凭证保存失败，请查看控制台日志')
            }
            return
          }

          const validation = completeValidation
          const body = JSON.parse(await response.text())
          if (finished || saving) return
          if (url.includes('validate_code')) {
            if (body.data?.error_code === 1202) validation?.(false)
            else if (body.message === 'success' || !body.data?.error_code) validation?.(true)
            return
          }
          if (body.data?.status === 'scanned' && !scanned) {
            scanned = true
            recallMessages()
            void replyTracked('此二维码已被扫描，请在手机上授权以登录').catch(error => logger.warn('发送扫码授权提示失败:', error))
          }
          if (body.data?.error_code === 2046 && !verifying) {
            verifying = true
            void verify().catch(error => {
              if (finished || saving) return
              logger.error('二次验证处理失败:', error)
              finish('二次验证处理失败，登录失败')
            })
          }
        } catch (error) {
          if (!finished) logger.error('处理登录响应失败:', error)
        }
      }
      loginPage.on('response', responseHandler)
    }

    terminalMessage = await outcome
  } catch (error) {
    logger.error('登录流程出错:', error)
    terminalMessage = '登录过程出错，请查看控制台日志'
  } finally {
    finished = true
    clearTimeout(deadline)
    clearTimeout(validationTimer)
    clearInterval(gcInterval)
    completeValidation?.(false)
    if (requestHandler) page?.off('request', requestHandler)
    if (responseHandler) page?.off('response', responseHandler)
    recallMessages()
    await puppeteer.browser.close().catch(error => logger.warn('关闭抖音登录浏览器失败:', error))
  }
  try {
    await e.reply(terminalMessage, { reply: true })
  } catch (error) {
    logger.warn('发送抖音登录结果失败:', error)
  }
  return true
}

/**
 * 等待二维码出现并获取二维码信息
 * @param page puppeteer的页面对象
 * @returns 包含解码URL和原始图片的对象
 */
const waitQrcode = async (page: Page, signal: AbortSignal): Promise<{ url: string | null; originalImage: string }> => {
  const qrCodeSelector = 'img[aria-label="二维码"]'
  await page.waitForSelector(qrCodeSelector, { timeout: 60000, signal })
  logger.debug('二维码加载完成')
  await delay(1000, undefined, { signal })

  // 获取原始二维码图片的 src
  const images = await page.$$eval('img', (imgs) => {
    return imgs.map(img => ({
      src: img.src,
      ariaLabel: img.getAttribute('aria-label')
    }))
  })
  const qrCodeImages = images.filter(img => img.ariaLabel === '二维码')
  if (qrCodeImages.length === 0) {
    throw new Error('未找到二维码')
  }
  const originalImage = qrCodeImages[0].src

  // 直接从原始 src 下载图片进行解码
  try {
    let imageBuffer: Buffer

    if (originalImage.startsWith('data:image')) {
      // base64 图片
      const base64Data = originalImage.split(',')[1]
      imageBuffer = Buffer.from(base64Data, 'base64')
    } else {
      // URL 图片，需要下载
      const response = await fetch(originalImage, { signal })
      imageBuffer = Buffer.from(await response.arrayBuffer())
    }

    // 使用 QRCodeScanner 解析二维码
    const qrContent = await QRCodeScanner.scanFromBuffer(imageBuffer)

    if (qrContent) {
      logger.mark('二维码解码成功')
      return { url: qrContent, originalImage }
    }
  } catch (error) {
    logger.warn('二维码解码失败:', error)
  }

  // 解码失败，返回 null 和原图
  logger.warn('解码失败，将使用原始二维码图片')
  return { url: null, originalImage }
}
