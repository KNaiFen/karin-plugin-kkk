import type { ConfigType } from '@/types'

import { Config } from './Config'

type CookieConfig = ConfigType['cookies']
type PublicCookieConfig = Omit<CookieConfig, 'bilibiliRefreshToken'>

export const publicConfig = (config: Partial<ConfigType>) => {
  if (!config.cookies) return config
  const { bilibiliRefreshToken: _internal, ...cookies } = config.cookies
  return { ...config, cookies }
}

export const updatePublicCookies = (changes: Partial<PublicCookieConfig>) =>
  Config.ModifyPro('cookies', (current) => ({
    ...changes,
    ...(typeof changes.bilibili === 'string' && changes.bilibili !== (current.bilibili ?? '')
      ? { bilibiliRefreshToken: '' }
      : {})
  }))
