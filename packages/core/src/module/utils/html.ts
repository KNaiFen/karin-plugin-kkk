const namedHtmlEntities = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', '\''],
  ['nbsp', ' ']
])

export const decodeHtmlEntities = (value: string): string => {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase()
    if (!lower.startsWith('#')) return namedHtmlEntities.get(lower) ?? full

    const hex = lower.startsWith('#x')
    const codePoint = Number.parseInt(lower.slice(hex ? 2 : 1), hex ? 16 : 10)
    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : full
  })
}

export const stripHtmlTags = (html: string, blockEnd?: RegExp, separator = ''): string => {
  const lines = html.replace(/<br\b[^>]*>/gi, '\n')
  return (blockEnd ? lines.replace(blockEnd, '\n') : lines).replace(/<[^>]+>/g, separator)
}

export const trimHtmlTextLines = (text: string): string => {
  return text.split('\n').map(line => line.trim()).filter(Boolean).join('\n')
}

export const normalizeExternalPostUrl = (value: unknown): string => {
  const url = String(value ?? '').trim().replace(/\\+$/, '')
  return url.startsWith('//') ? 'https:' + url : url
}

export const htmlImageTagPattern = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi

export const extractHtmlImage = (tag: string): { url: string; original: boolean } => {
  const attrs = new Map<string, string>()
  for (const match of tag.matchAll(/\s([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const name = match[1].toLowerCase()
    if (!attrs.has(name)) attrs.set(name, match[2] ?? match[3] ?? match[4] ?? '')
  }
  for (const name of ['data-original', 'data-actualsrc', 'data-default-watermark-src', 'data-src', 'src']) {
    const url = normalizeExternalPostUrl(decodeHtmlEntities(attrs.get(name) ?? ''))
    if (/^https?:\/\//i.test(url)) return { url, original: name === 'data-original' }
  }
  return { url: '', original: false }
}

export const escapeHtmlAttribute = (value: string): string => {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

const unsafeElementPattern = /<\s*(script|style|iframe|object|embed|svg|math|canvas|form|input|button|textarea|select)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi
const allowedHtmlTags = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ul', 'ol', 'li',
  'blockquote', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code', 'pre',
  'div', 'span', 'figcaption'
])
const githubAllowedHtmlTags = new Set([
  ...allowedHtmlTags,
  'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr',
  'details', 'summary', 'kbd', 'sub', 'sup', 'figure', 'picture', 'source'
])

const sanitizeHtmlUrl = (value = '', allowRasterData = false): string => {
  const url = normalizeExternalPostUrl(decodeHtmlEntities(value))
  if (allowRasterData && /^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)) return url
  return /^(?:javascript|data|vbscript):/i.test(url.replace(/[\t\r\n]/g, '')) ? '' : escapeHtmlAttribute(url)
}

export const sanitizeExternalPostHtml = (value: unknown, options?: { trustedPlatform?: string }): string => {
  const trustedGithub = options?.trustedPlatform === 'github'
  const allowedTags = trustedGithub ? githubAllowedHtmlTags : allowedHtmlTags

  return String(value ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(unsafeElementPattern, '')
    .replace(/<\s*(\/?)\s*([a-z0-9-]+)([^>]*)>/gi, (_full, close: string, tagName: string, attrs: string) => {
      const tag = tagName.toLowerCase()
      if (!allowedTags.has(tag)) return ''
      if (tag === 'br') return '<br>'
      if (close) return '</' + tag + '>'
      if (tag === 'a') {
        const href = sanitizeHtmlUrl(attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2])
        return href ? '<a href="' + href + '">' : '<a>'
      }
      if (tag === 'img') {
        const src = sanitizeHtmlUrl(attrs.match(/\ssrc\s*=\s*(["'])(.*?)\1/i)?.[2], trustedGithub)
        if (!src) return ''
        const alt = attrs.match(/\balt\s*=\s*(["'])(.*?)\1/i)?.[2]
        const title = attrs.match(/\btitle\s*=\s*(["'])(.*?)\1/i)?.[2]
        return '<img src="' + src + '"' +
          (alt ? ' alt="' + escapeHtmlAttribute(decodeHtmlEntities(alt)) + '"' : '') +
          (title ? ' title="' + escapeHtmlAttribute(decodeHtmlEntities(title)) + '"' : '') + '>'
      }
      return tag === 'details' ? '<details open>' : '<' + tag + '>'
    })
    .replace(/<p>\s*<\/p>/gi, '')
    .replace(/<div>\s*<\/div>/gi, '')
    .trim()
}
