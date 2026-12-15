export const formatDeliveryError = (error: unknown): string => {
  const seen = new Set<object>()
  const details: string[] = []
  for (let depth = 0; depth < 5 && error != null; depth++) {
    if (typeof error !== 'object') {
      details.push(String(error))
      break
    }
    if (seen.has(error)) break
    seen.add(error)
    const entry = error as Record<string, unknown>
    const summary = ['name', 'message', 'code', 'retcode', 'wording']
      .flatMap(key => typeof entry[key] === 'string' || typeof entry[key] === 'number'
        ? [key === 'message' || key === 'name' ? String(entry[key]) : key + '=' + String(entry[key])]
        : [])
      .join(' ')
    if (summary) details.push(summary)
    error = entry.cause
  }
  return details.join('；原因：') || String(error)
}

export const isAmbiguousDeliveryTimeoutError = (error: unknown): boolean => {
  const summary = formatDeliveryError(error)
  return /\bretcode["']?\s*[:=]\s*["']?1200\b/i.test(summary) ||
    (!/\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED)\b/i.test(summary) &&
    /请求超时|连接中断|连接重置|Timeout:\s*NTEvent|\b(?:ETIMEDOUT|ECONNRESET|ECONNABORTED|EPIPE|timed out|request timeout|action timeout|socket hang up|connection (?:closed|reset|aborted))\b/i.test(summary))
}

export const isConfirmedDeliveryRejection = (error: unknown): boolean => {
  if (isAmbiguousDeliveryTimeoutError(error)) return false
  for (let depth = 0; depth < 5 && error && typeof error === 'object'; depth++) {
    const entry = error as { status?: string, retcode?: number | string, message?: string, wording?: string, cause?: unknown }
    const code = Number(entry.retcode)
    if (entry.status === 'failed' && Number.isInteger(code) && code !== 0 &&
      ([1400, 1401, 1403, 1404].includes(code) ||
        /拒绝|参数无效|格式不支持|\b(?:rejected|invalid parameter|unsupported format)\b/i.test(entry.wording ?? entry.message ?? ''))) return true
    error = entry.cause
  }
  return false
}
