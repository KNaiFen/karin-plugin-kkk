import { type DouyinShareTarget, extractDouyinShareTarget } from '@ikenxuan/amagi'
import { logger } from 'node-karin'

import { amagiClient } from '@/module/utils/amagiClient'
import { Config } from '@/module/utils/Config'

const RULE_TTL = 60 * 60_000
const RETRY_DELAY = 30_000
const PROBES = ['hello world 123456789012', '今天天气不错复制打开抖音', '123456789012']
export const MAX_DOUYIN_SHARE_MESSAGE_LENGTH = 2000

const configuredTimeout = () => Config.request.timeout > 0 ? Config.request.timeout : 4000
const shortTimeout = () => Math.min(configuredTimeout(), 4000)

export const compileDouyinShareCommandPatterns = (rawPatterns: readonly string[]): RegExp[] => {
  const rules = []
  for (const raw of rawPatterns.slice(0, 64)) {
    if (!raw || raw.length > 256) continue
    const source = raw.replace(/\\\\|\\x\{([\da-fA-F]+)\}|\\U([\da-fA-F]{8})/g, (token, x, u) =>
      x || u ? '\\u{' + (x || u) + '}' : token
    )
    try {
      const pattern = new RegExp(source, 'gu')
      if (pattern.test('') || new RegExp('(?:' + source + ')|', 'u').exec('')!.length < 2) continue
      if (PROBES.some(probe => {
        pattern.lastIndex = 0
        return pattern.test(probe)
      })) continue
      pattern.lastIndex = 0
      rules.push(pattern)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }
  return rules
}

export const extractDouyinShareCommandMatches = (message: string, compiledPatterns: readonly RegExp[]) => {
  if (message.length > MAX_DOUYIN_SHARE_MESSAGE_LENGTH) return []
  const matches = new Map<string, { full: string, capture: string }>()
  for (const pattern of compiledPatterns) {
    for (const [full, capture] of message.matchAll(pattern)) {
      if (full.trim() && capture?.trim() && !matches.has(full)) matches.set(full, { full, capture })
    }
  }
  return [...matches.values()]
}

let loaded: { rules: RegExp[], expiresAt: number } | undefined
let retryAt = 0
let refreshing: Promise<RegExp[] | null> | undefined

export const loadDouyinShareCommandPatterns = (): Promise<RegExp[] | null> => {
  const now = Date.now()
  if (loaded && loaded.expiresAt > now) return Promise.resolve(loaded.rules)
  if (refreshing) return refreshing
  if (retryAt > now) return Promise.resolve(null)

  refreshing = Promise.resolve().then(async () => {
    try {
      const result = await amagiClient.douyin.fetcher.fetchShareSettings({ timeout: shortTimeout() })
      if (result.success) {
        const rules = compileDouyinShareCommandPatterns(result.data.command_patterns)
        loaded = { rules, expiresAt: Date.now() + RULE_TTL }
        return rules
      }
    } catch {
      // Report a fixed message; transport errors can carry the original request.
    }
    retryAt = Date.now() + RETRY_DELAY
    logger.debug('[抖音口令] 暂时无法刷新规则')
    return null
  }).finally(() => { refreshing = undefined })
  return refreshing
}

export const warmupDouyinShareCommandPatterns = async () => {
  await loadDouyinShareCommandPatterns()
}

export const getLoadedDouyinShareCommandPatterns = (): readonly RegExp[] => {
  if (loaded && loaded.expiresAt > Date.now()) return loaded.rules
  void warmupDouyinShareCommandPatterns()
  return []
}

type ShareCommandResolution =
  | { status: 'resolved', target: DouyinShareTarget }
  | { status: 'not_recognized' | 'not_found' | 'request_failed' }

const redeem = async (code_info: string, carrier_type: number, timeout: number): Promise<ShareCommandResolution> => {
  try {
    const result = await amagiClient.douyin.fetcher.fetchShareCarrierParse({ code_info, carrier_type }, { timeout })
    if (result.success) {
      const target = extractDouyinShareTarget(result.data.schema, result.data.share_scene)
      if (target) return { status: 'resolved', target }
      logger.debug('[抖音口令] 兑换结果未包含可解析的作品链接')
      return { status: 'request_failed' }
    }
    if (result.error.amagiError.reason === 'not_found') return { status: 'not_found' }
  } catch {
    // Keep the raw command and schema out of logs.
  }
  logger.debug('[抖音口令] 兑换请求失败')
  return { status: 'request_failed' }
}

export const resolveDouyinShareCommandAuto = async (message: string): Promise<DouyinShareTarget | null> => {
  const [match] = extractDouyinShareCommandMatches(message, getLoadedDouyinShareCommandPatterns())
  if (!match) return null
  const result = await redeem(match.full, 3, shortTimeout())
  return result.status === 'resolved' ? result.target : null
}

export const resolveDouyinShareCommandExplicit = async (message: string): Promise<ShareCommandResolution> => {
  if (message.length > MAX_DOUYIN_SHARE_MESSAGE_LENGTH) return { status: 'not_recognized' }
  const deadline = Date.now() + configuredTimeout()
  const rules = await loadDouyinShareCommandPatterns()
  if (!rules) return { status: 'request_failed' }
  const [match] = extractDouyinShareCommandMatches(message, rules)
  if (!match) return { status: 'not_recognized' }

  const attempts: Array<[string, number]> = [[match.full, 3]]
  if (match.capture !== match.full) attempts.push([match.capture, 3])
  attempts.push([match.full, 4])
  for (const [code, type] of attempts) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) return { status: 'request_failed' }
    const result = await redeem(code, type, remaining)
    if (Date.now() >= deadline) return { status: 'request_failed' }
    if (result.status !== 'not_found') return result
  }
  return { status: 'not_found' }
}
