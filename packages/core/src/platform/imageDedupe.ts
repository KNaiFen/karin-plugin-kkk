import { extractHtmlImage, htmlImageTagPattern } from '@/module/utils/html'

export const exactImageIdentity = (url: string): string => url.split('#', 1)[0]

export const dedupeImageUrls = (
  urls: string[],
  { getIdentity = exactImageIdentity, getPriority = () => 0 }: {
    getIdentity?: (url: string) => string
    getPriority?: (url: string) => number
  } = {}
): string[] => {
  const selected = new Map<string, string>()
  for (const url of urls) {
    if (!url.trim()) continue
    const key = getIdentity(url)
    const previous = selected.get(key)
    if (previous === undefined || getPriority(url) > getPriority(previous)) selected.set(key, url)
  }
  return [...selected.values()]
}

export type HtmlImageDedupeOptions = {
  dedupeIdentity?: (url: string) => string
  getPriority?: (url: string) => number
  cleanNoscript?: boolean
}

export const collectHtmlImageUrls = (
  source: string,
  fallbackImages: string[],
  { dedupeIdentity = exactImageIdentity, getPriority = () => 0, cleanNoscript = false }: HtmlImageDedupeOptions
): { html: string; images: Map<string, string> } => {
  let html = source
  if (cleanNoscript) {
    const noscript = /<noscript\b[^>]*>([\s\S]*?)<\/noscript\s*>/gi
    const mainKeys = new Set(Array.from(source.replace(noscript, '').matchAll(htmlImageTagPattern),
      ([tag]) => dedupeIdentity(extractHtmlImage(tag).url)))
    html = source.replace(noscript, (_, inner: string) =>
      Array.from(inner.matchAll(htmlImageTagPattern), ([tag]) => tag)
        .filter(tag => !mainKeys.has(dedupeIdentity(extractHtmlImage(tag).url)))
        .join(''))
  }
  const originals = new Set<string>()
  const candidates = cleanNoscript ? Array.from(html.matchAll(htmlImageTagPattern), ([tag]) => extractHtmlImage(tag).url) : []
  for (const [tag] of source.matchAll(htmlImageTagPattern)) {
    const { url, original } = extractHtmlImage(tag)
    if (original) originals.add(url)
    candidates.push(url)
  }
  const images = new Map(dedupeImageUrls([...candidates, ...fallbackImages], {
    getIdentity: dedupeIdentity,
    getPriority: url => (originals.has(url) ? 1_000_000 : 0) + getPriority(url)
  }).map(url => [dedupeIdentity(url), url]))
  return { html, images }
}

const zhihuVariant = /_(b|r|hd|l|qhd|\d+w)(?=\.[^/.]+$)/i

export const zhihuImageIdentity = (url: string): string => {
  const parsed = URL.parse(url)
  if (!parsed || !/(^|\.)zhimg\.com$/.test(parsed.hostname)) return exactImageIdentity(url)
  return parsed.origin + parsed.pathname.replace(zhihuVariant, '')
}

export const zhihuImagePriority = (url: string): number => {
  const parsed = URL.parse(url)
  if (!parsed || !/(^|\.)zhimg\.com$/.test(parsed.hostname)) return 0
  const variant = parsed.pathname.match(zhihuVariant)?.[1].toLowerCase()
  if (variant === 'r') return 10_000
  if (variant === 'hd') return 1080
  if (variant === 'qhd') return 960
  if (variant === 'l') return 640
  return variant?.endsWith('w') ? Number.parseInt(variant, 10) : 0
}

export const zhihuHtmlImageOptions = {
  dedupeIdentity: zhihuImageIdentity,
  getPriority: zhihuImagePriority,
  cleanNoscript: true
}

const heyboxCrop = /^(?:imageMogr2|imageView2|x-oss-process)(?:[=/]|$)/i

export const heyboxImageIdentity = (url: string): string => {
  const parsed = URL.parse(url)
  if (!parsed || !/(^|\.)(?:max-c\.com|xiaoheihe\.cn)$/.test(parsed.hostname)) return exactImageIdentity(url)
  parsed.hostname = parsed.hostname.replace(/^imgheybox\d+\.max-c\.com$/, 'imgheybox.max-c.com')
  const query = parsed.search.slice(1).split('&').filter(part => !heyboxCrop.test(part)).join('&')
  return parsed.origin + parsed.pathname + (query ? '?' + query : '')
}

export const heyboxImagePriority = (url: string): number =>
  Number(!URL.parse(url)?.search.slice(1).split('&').some(part => heyboxCrop.test(part)))

const wechatDisplayParams = new Set(['wxfrom', 'wx_lazy', 'wx_co', 'tp', 'from', 'chksm', 'scene'])

export const wechatImageIdentity = (url: string): string => {
  const parsed = URL.parse(url)
  if (!parsed || !/^mmbiz\.(?:qpic|qlogo)\.cn$/.test(parsed.hostname)) return exactImageIdentity(url)
  const query = parsed.search.slice(1).split('&').filter(part => !wechatDisplayParams.has(part.split('=', 1)[0])).join('&')
  return parsed.origin + parsed.pathname + (query ? '?' + query : '')
}
