export type UnicodeEmojiSrcResolver = (filename: string) => string | null

export type UnicodeEmojiPart =
  | { type: 'text'; text: string }
  | { type: 'emoji'; text: string; src: string }

let resolver: UnicodeEmojiSrcResolver | undefined
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const emojiCandidate = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\u20E3]/u

export const setUnicodeEmojiSrcResolver = (next: UnicodeEmojiSrcResolver | undefined): void => {
  resolver = next
}

export const getUnicodeEmojiSrcResolver = (): UnicodeEmojiSrcResolver | undefined => resolver

export const isBareTextSequence = (text: string): boolean =>
  text.includes('\uFE0E') || /^[™©®]$/u.test(text)

export const splitUnicodeEmoji = (text: string): UnicodeEmojiPart[] => {
  if (!text) return []
  const resolve = resolver
  if (!resolve || !emojiCandidate.test(text)) return [{ type: 'text', text }]

  const parts: UnicodeEmojiPart[] = []
  let textStart = 0
  for (const { segment, index } of graphemes.segment(text)) {
    if (!emojiCandidate.test(segment) || isBareTextSequence(segment)) continue

    const withSelector = segment
      .replace(/\p{Extended_Pictographic}(?!\uFE0F)/gu, char => /\p{Emoji_Presentation}/u.test(char) ? char : char + '\uFE0F')
      .replace(/([#*0-9])(?=\u20E3)/g, '$1\uFE0F')
    const candidates = new Set([segment, withSelector, segment.replace(/\uFE0F/g, '')])
    for (const candidate of candidates) {
      const filename = Array.from(candidate, char => char.codePointAt(0)!.toString(16).padStart(4, '0')).join('-') + '.png'
      const src = resolve(filename)
      if (!src) continue
      if (index > textStart) parts.push({ type: 'text', text: text.slice(textStart, index) })
      parts.push({ type: 'emoji', text: segment, src })
      textStart = index + segment.length
      break
    }
  }
  if (textStart < text.length) parts.push({ type: 'text', text: text.slice(textStart) })
  return parts
}
