import type { Message } from 'node-karin'

import { type PlainVideoTitleContext, replyPlainVideoTitle } from '@/module'
import { replyAndRecordLongTaskCompletionAnchor } from '@/module/utils/LongTaskCompletionNotify'
import type { externalRenderCardConfig } from '@/types/config/externalRenderCard'

import { renderExternalPostCard } from './externalPostCard'
import type { ParsedPost } from './parsedPost'
import {
  buildExternalPostCardFromParsedPost,
  buildParsedPostImageReplyElements,
  buildParsedPostInfoText
} from './parsedPostAdapters'

export const dispatchExternalPostInfo = async (
  event: Message,
  post: ParsedPost,
  plainTitle: PlainVideoTitleContext,
  sendContent: readonly string[],
  renderCard?: Partial<externalRenderCardConfig>
): Promise<boolean> => {
  const hasVideo = post.platform === 'tieba' ? post.videos.length > 0 : Boolean(post.primaryVideo)
  await replyPlainVideoTitle(
    event,
    plainTitle,
    post.title,
    post.platform === 'github' ? undefined : post.author?.name,
    hasVideo ? 'video' : post.images.length > 0 ? 'image' : 'text'
  )

  if (!sendContent.includes('info')) return false

  if (renderCard?.enable !== false) {
    const extraImages = renderCard?.includeImages === true && sendContent.includes('image')
      ? await buildParsedPostImageReplyElements(post)
      : []
    if (await renderExternalPostCard(event, buildExternalPostCardFromParsedPost(post), { extraImages })) return true
  }

  await replyAndRecordLongTaskCompletionAnchor(event, buildParsedPostInfoText(post))
  return false
}

export const dispatchExternalPostImages = async (
  event: Message,
  post: ParsedPost,
  sendContent: readonly string[],
  infoCardSent: boolean
): Promise<void> => {
  if (infoCardSent || !sendContent.includes('image')) return

  const images = await buildParsedPostImageReplyElements(post)
  if (post.platform === 'x' || post.platform === 'zhihu') {
    for (const image of images) await replyAndRecordLongTaskCompletionAnchor(event, image)
  } else if (images.length > 0) {
    await replyAndRecordLongTaskCompletionAnchor(event, images)
  }
}
