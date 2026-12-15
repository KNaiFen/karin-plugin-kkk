import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

import { setUnicodeEmojiSrcResolver } from '@kkk/richtext'

const appleEmojiDir = join(dirname(createRequire(import.meta.url).resolve('emoji-datasource-apple/package.json')), 'img', 'apple', '64')
const cache = new Map<string, string | null>()

setUnicodeEmojiSrcResolver(filename => {
  if (!/^[0-9a-f]+(?:-[0-9a-f]+)*\.png$/.test(filename)) return null
  const cached = cache.get(filename)
  if (cached !== undefined) return cached

  let src: string | null = null
  try {
    const png = readFileSync(join(appleEmojiDir, filename))
    src = `data:image/png;base64,${png.toString('base64')}`
  } catch {
    // 并非所有 Unicode 序列都有对应图片，保留原文。
  }
  cache.set(filename, src)
  return src
})
