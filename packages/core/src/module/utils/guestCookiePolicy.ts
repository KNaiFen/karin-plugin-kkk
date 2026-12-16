import type { guestCookieConfig } from '../../types/config/guestCookie'

export const GUEST_COOKIE_PLATFORMS = ['douyin', 'xiaohongshu', 'tiktok', 'weibo', 'zhihu', 'heybox'] as const
export type GuestCookiePlatform = typeof GUEST_COOKIE_PLATFORMS[number]

export const GUEST_COOKIE_PLATFORM_LABELS: Record<GuestCookiePlatform, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书',
  tiktok: 'TikTok',
  weibo: '微博',
  zhihu: '知乎',
  heybox: '小黑盒'
}

export const isGuestCookiePlatform = (platform: string): platform is GuestCookiePlatform =>
  GUEST_COOKIE_PLATFORMS.some(item => item === platform)

export const isGuestCookieAutoManaged = (
  guestCookie: Partial<guestCookieConfig> | undefined,
  platform: string
): platform is GuestCookiePlatform =>
  isGuestCookiePlatform(platform) && Boolean(guestCookie?.switch && guestCookie[platform]?.switch)

export const buildGuestCookieManagedErrorMessage = (platforms: GuestCookiePlatform[]): string =>
  `${platforms.map(platform => GUEST_COOKIE_PLATFORM_LABELS[platform]).join('、')}已开启游客 Cookie 自动获取，无法手动修改，请先关闭对应平台的自动获取开关`
