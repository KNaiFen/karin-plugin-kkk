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

type ShareCommandPattern = RegExp & { preferCapture: boolean }
type ShareCommandMatch = { full: string, capture: string, preferCapture: boolean }

const compilePattern = (source: string, preferCapture: boolean): ShareCommandPattern | undefined => {
  const pattern = new RegExp(source, 'gu')
  if (pattern.test('') || new RegExp('(?:' + source + ')|', 'u').exec('')!.length < 2) return
  if (PROBES.some(probe => {
    pattern.lastIndex = 0
    return pattern.test(probe)
  })) return
  pattern.lastIndex = 0
  return Object.assign(pattern, { preferCapture })
}

const multiCharacterDelimiters = (characterClass: string) => characterClass
  .split('|')
  .filter(token => Array.from(token).length >= 2 && !/[\\\s]/u.test(token))
  .map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')

export const compileDouyinShareCommandPatterns = (rawPatterns: readonly string[]): ShareCommandPattern[] => {
  const rules: ShareCommandPattern[] = []
  for (const raw of rawPatterns.slice(0, 64)) {
    if (!raw || raw.length > 256) continue
    const source = raw.replace(/\\\\|\\x\{([\da-fA-F]+)\}|\\U([\da-fA-F]{8})/g, (token, x, u) =>
      x || u ? '\\u{' + (x || u) + '}' : token
    )
    try {
      const pattern = compilePattern(source, false)
      if (!pattern) continue
      rules.push(pattern)

      // 服务端有时把多字符定界符的备选项写在字符类里。
      const alternatives = /^\[([^\]]+\|[^\]]+)\](\(.*\))\[([^\]]+\|[^\]]+)\]$/u.exec(source)
      if (!alternatives) continue
      const [, leftClass, capture, rightClass] = alternatives
      const left = multiCharacterDelimiters(leftClass)
      const right = multiCharacterDelimiters(rightClass)
      if (left && right) {
        const compatible = compilePattern('(?:' + left + ')[ \\t]*' + capture + '[ \\t]*(?:' + right + ')', true)
        if (compatible) rules.push(compatible)
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }
  return rules
}

export const extractDouyinShareCommandMatches = (message: string, compiledPatterns: readonly ShareCommandPattern[]) => {
  if (message.length > MAX_DOUYIN_SHARE_MESSAGE_LENGTH) return []
  const matches = new Map<string, { match: ShareCommandMatch, index: number }>()
  for (const pattern of compiledPatterns) {
    for (const result of message.matchAll(pattern)) {
      const [full, capture] = result
      if (!full.trim() || !capture?.trim()) continue
      const previous = matches.get(capture)
      if (!previous || (pattern.preferCapture && !previous.match.preferCapture &&
        result.index < previous.index + previous.match.full.length && previous.index < result.index + full.length)) {
        matches.set(capture, { match: { full, capture, preferCapture: pattern.preferCapture }, index: result.index })
      }
    }
  }
  return [...matches.values()].map(({ match }) => match)
}

let loaded: { rules: ShareCommandPattern[], expiresAt: number } | undefined
let retryAt = 0
let refreshing: Promise<ShareCommandPattern[] | null> | undefined

export const loadDouyinShareCommandPatterns = (): Promise<ShareCommandPattern[] | null> => {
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

export const getLoadedDouyinShareCommandPatterns = (): readonly ShareCommandPattern[] => {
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
  const result = await redeem(match.preferCapture ? match.capture : match.full, 3, shortTimeout())
  return result.status === 'resolved' ? result.target : null
}

export const resolveDouyinShareCommandExplicit = async (message: string): Promise<ShareCommandResolution> => {
  if (message.length > MAX_DOUYIN_SHARE_MESSAGE_LENGTH) return { status: 'not_recognized' }
  const deadline = Date.now() + configuredTimeout()
  const rules = await loadDouyinShareCommandPatterns()
  if (!rules) return { status: 'request_failed' }
  const [match] = extractDouyinShareCommandMatches(message, rules)
  if (!match) return { status: 'not_recognized' }

  const code = match.preferCapture ? match.capture : match.full
  const attempts: Array<[string, number]> = [[code, 3]]
  if (code !== match.capture) attempts.push([match.capture, 3])
  attempts.push([code, 4])
  for (const [code, type] of attempts) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) return { status: 'request_failed' }
    const result = await redeem(code, type, remaining)
    if (Date.now() >= deadline) return { status: 'request_failed' }
    if (result.status !== 'not_found') return result
  }
  return { status: 'not_found' }
}
