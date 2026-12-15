/** 定义不同平台用户ck的配置接口 */
export interface cookiesConfig {
  /** B站ck */
  bilibili: string
  /** B站内部登录态续期令牌 */
  bilibiliRefreshToken: string
  /** 抖音ck */
  douyin: string
  /** 快手ck */
  kuaishou: string
  /** 小红书ck */
  xiaohongshu: string
  /** TikTok ck */
  tiktok: string
  /** 小黑盒 ck */
  heybox: string
  /** 知乎 ck */
  zhihu: string
  /** 贴吧 ck */
  tieba: string
  /** 微博 ck */
  weibo: string
}
