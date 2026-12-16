/**
 * Cookies 配置 Schema
 */
import { GUEST_COOKIE_PLATFORM_LABELS, type GuestCookiePlatform } from '../utils/guestCookiePolicy'
import type { SectionSchema } from './schema'

export const describeManualGuestCookie = (platform: GuestCookiePlatform, settings = '「游客 Cookie 自动获取」中') =>
  `请填写${GUEST_COOKIE_PLATFORM_LABELS[platform]} Cookies；如需自动获取游客 ${platform === 'heybox' ? 'Token' : 'Cookie'}，可在${settings}开启总开关和对应平台的开关`

export const cookiesConfigSchema: SectionSchema = {
  key: 'cookies',
  title: '平台 Cookies',
  subtitle: '按平台配置手动 Cookies；支持的平台也可开启游客 Cookie 自动获取',
  fields: [
    { type: 'divider', title: '核心平台 Cookies' },
    {
      key: 'douyin',
      type: 'input',
      inputType: 'text',
      label: '抖音',
      description: describeManualGuestCookie('douyin')
    },
    {
      key: 'bilibili',
      type: 'input',
      inputType: 'text',
      label: 'B站',
      description: '请输入你的B站Cookies，不输入则无法使用B站相关功能噢'
    },
    {
      key: 'xiaohongshu',
      type: 'input',
      inputType: 'text',
      label: '小红书',
      description: describeManualGuestCookie('xiaohongshu')
    },
    {
      key: 'kuaishou',
      type: 'input',
      inputType: 'text',
      label: '快手',
      description: '请输入你的快手Cookies，不输入则无法使用快手相关功能噢'
    },
    { type: 'divider', title: '其他平台 Cookies（可选）' },
    {
      key: 'tiktok',
      type: 'input',
      inputType: 'text',
      label: 'TikTok',
      description: describeManualGuestCookie('tiktok')
    },
    {
      key: 'weibo',
      type: 'input',
      inputType: 'text',
      label: '微博',
      description: describeManualGuestCookie('weibo')
    },
    {
      key: 'zhihu',
      type: 'input',
      inputType: 'text',
      label: '知乎',
      description: describeManualGuestCookie('zhihu')
    },
    {
      key: 'heybox',
      type: 'input',
      inputType: 'text',
      label: '小黑盒',
      description: describeManualGuestCookie('heybox')
    },
    {
      key: 'tieba',
      type: 'input',
      inputType: 'text',
      label: '贴吧',
      description: '请输入你的贴吧 Cookies，公开帖子通常可不填'
    }
  ]
}
