import fs from 'node:fs'

import { BiliCheckQrcode, Result } from '@ikenxuan/amagi'
import type { Message } from 'node-karin'
import { common, logger } from 'node-karin'

import { Common, Render } from '@/module/utils'
import { bilibiliFetcher, reloadAmagiConfig } from '@/module/utils/amagiClient'
import { Config } from '@/module/utils/Config'

/** B站登录 */
export const bilibiliLogin = async (e: Message) => {
  /** 申请二维码 */
  const qrcodeurl = await bilibiliFetcher.requestLoginQrcode({ typeMode: 'strict' })
  const qrimg = await Render(e, 'bilibili/qrcodeImg', { share_url: qrcodeurl.data.data.url })

  const base64Data = qrimg[0]?.file
  if (!base64Data) {
    throw new Error('生成二维码图片失败')
  }

  const cleanBase64 = base64Data.replace(/^base64:\/\//, '')
  const buffer = Buffer.from(cleanBase64, 'base64')
  fs.writeFileSync(`${Common.tempDri.default}BilibiliLoginQrcode.png`, buffer)

  const qrcode_key = qrcodeurl.data.data.qrcode_key
  const messageIds: string[] = []

  const qrcodeMsg = await e.reply(qrimg, { reply: true })
  messageIds.push(qrcodeMsg.messageId)

  /**
   * 批量撤回消息
   */
  const recallMessages = async () => {
    await Promise.all(messageIds.map(async (id) => {
      try {
        await e.bot.recallMsg(e.contact, id)
      } catch { }
    }))
  }

  const handleLoginSuccess = async (responseData: Result<BiliCheckQrcode>) => {
    const setCookieHeader = responseData.data.data.headers['set-cookie']

    const cookieString = Array.isArray(setCookieHeader)
      ? setCookieHeader.map(cookie => cookie.split(';', 1)[0]).join('; ')
      : setCookieHeader || ''

    const refreshToken = responseData.data.data.data.refresh_token || ''
    const saved = await Config.ModifyPro('cookies', { bilibili: cookieString, bilibiliRefreshToken: refreshToken })
    if (!saved) throw new Error('B站登录凭证保存失败')
    if (!refreshToken) logger.warn('[B站登录] 扫码响应未提供续期令牌')
    reloadAmagiConfig()
    await e.reply('登录成功！用户登录凭证已保存至cookies.yaml', { reply: true })
    await recallMessages()
  }

  /**
   * 处理二维码已扫描但未确认
   */
  const handleQrScanned = async () => {
    const scannedMsg = await e.reply('二维码已扫码，未确认', { reply: true })
    messageIds.push(scannedMsg.messageId)

    // 撤回原二维码消息
    try {
      await e.bot.recallMsg(e.contact, qrcodeMsg.messageId)
    } catch { }

    // 从消息ID列表中移除已撤回的消息
    const index = messageIds.indexOf(qrcodeMsg.messageId)
    if (index > -1) {
      messageIds.splice(index, 1)
    }
  }

  /**
   * 处理二维码失效
   */
  const handleQrExpired = async () => {
    await e.reply('二维码已失效', { reply: true })
    await recallMessages()
  }

  /** 轮询二维码状态 */
  let hasScanned = false

  while (true) {
    try {
      const qrcodeStatusData = await bilibiliFetcher.checkQrcodeStatus({ qrcode_key, typeMode: 'strict' })
      const statusCode = qrcodeStatusData.data.data.data.code

      switch (statusCode) {
        case 0: // 登录成功
          await handleLoginSuccess(qrcodeStatusData)
          return

        case 86038: // 二维码失效
          await handleQrExpired()
          return

        case 86090: // 二维码已扫描，未确认
          if (!hasScanned) {
            await handleQrScanned()
            hasScanned = true
          }
          break

        case 86101: // 未扫描
        default:
          // 继续轮询
          break
      }

      await common.sleep(3000)
    } catch {
      logger.error('[B站登录] 查询扫码状态或保存登录凭证失败')
      await e.reply('登录过程中发生错误，请重试', { reply: true })
      await recallMessages()
      return
    }
  }
}

let refreshing = false

/** 手动续期 B 站登录态 */
export const bilibiliRefreshLogin = async (e: Message) => {
  const reply = (message: string) => e.reply(message, { reply: true })
  if (refreshing) {
    await reply('B站登录态正在续期，请稍候')
    return
  }

  const { bilibili: initialCookie, bilibiliRefreshToken: refreshToken } = Config.cookies
  if (!initialCookie || !refreshToken) {
    await reply('缺少B站续期凭证，请先发送「#B站登录」扫码登录')
    return
  }

  refreshing = true
  let accountChanged = false
  try {
    const result = await bilibiliFetcher.refreshCredential({
      refreshToken,
      onCredentialIssued: async (credential) => {
        const saved = await Config.ModifyPro('cookies', (current) => {
          if (current.bilibili !== initialCookie || current.bilibiliRefreshToken !== refreshToken) {
            accountChanged = true
            throw new Error('B站登录凭证已变更')
          }
          return { bilibili: credential.cookie, bilibiliRefreshToken: credential.refreshToken }
        })
        if (!saved) throw new Error('B站续期凭证保存失败')
        reloadAmagiConfig()
      }
    })

    if (result.ok) {
      await reply('B站登录态续期成功')
    } else if (result.status === 'confirm_failed') {
      logger.warn('[B站续期] 新凭证已保存，旧令牌作废失败')
      await reply('B站新登录凭证已保存生效，但作废旧令牌失败')
    } else {
      logger.warn(`[B站续期] 续期失败（${result.stage}）`)
      await reply(accountChanged
        ? 'B站登录凭证已变更，本次续期未覆盖当前凭证'
        : `B站登录态续期失败，原凭证未改动：${result.message}`)
    }
  } finally {
    refreshing = false
  }
}
