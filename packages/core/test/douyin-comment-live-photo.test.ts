import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

import { DouyinComment } from '../../template/src/components/platforms/douyin/Comment'
import { douyinComments } from '../src/platform/douyin/comments'

const { fetchCommentReplies } = vi.hoisted(() => ({ fetchCommentReplies: vi.fn() }))
vi.mock('@/module/utils/amagiClient', () => ({ douyinFetcher: { fetchCommentReplies } }))
vi.mock('@/module/utils/Config', () => ({ Config: { douyin: { comment: { subLimit: 30 } } } }))
vi.mock('node-karin', () => ({ logger: { warn: vi.fn() } }))

it('只有明确带视频的有效评论图片才在主评和回复中渲染实况角标', async () => {
  const image = 'https://example.test/comment.jpg'
  const sticker = 'https://example.test/sticker.png'
  const video = 'https://example.test/motion.mp4'
  const still = { origin_url: { url_list: [image] } }
  const direct = { ...still, live_video: { url_list: [video] } }
  const nested = { ...still, live_video: { play_addr: { url_list: [video] } } }
  const failed = { ...nested, origin_url: { url_list: [] } }
  const comment = {
    aweme_id: 'aweme', text: '评论', text_extra: [], ip_label: '',
    user: { nickname: '读者', avatar_thumb: { url_list: [image] } },
    create_time: 0, digg_count: 0
  }
  const reply = { ...comment, reply_to_reply_id: '0', reply_to_username: '' }
  fetchCommentReplies.mockResolvedValueOnce({ data: { comments: [
    { ...reply, cid: 'reply-live', image_list: [nested] },
    { ...reply, cid: 'reply-still', image_list: [still] },
    { ...reply, cid: 'reply-sticker', image_list: [failed], sticker: { animate_url: { url_list: [sticker] } } }
  ] } }).mockResolvedValue({ data: { comments: [] } })
  const source = { data: { comments: [
    { ...comment, cid: 'live', image_list: [direct] },
    { ...comment, cid: 'still', image_list: [{ ...still, live_video: { url_list: ['', ' '] }, video_list: [video] }, nested] },
    { ...comment, cid: 'sticker', image_list: [failed], sticker: { animate_url: { url_list: [sticker] } } }
  ] } }
  const { CommentsData } = await douyinComments(source as unknown as Parameters<typeof douyinComments>[0], [])

  expect(CommentsData.map(value => value.isLivePhoto)).toEqual([true, undefined, undefined])
  expect(CommentsData[0].replyComment?.map(value => value.isLivePhoto)).toEqual([true, undefined, undefined])
  expect(CommentsData[0].replyComment?.[2].image_list).toEqual([sticker])
  expect(CommentsData[2].sticker).toBe(sticker)

  const markup = renderToStaticMarkup(createElement(DouyinComment, {
    qrCodeDataUrl: '',
    data: {
      Type: '图集', CommentsData, CommentLength: 3, share_url: '', Author: '作者', AuthorAvatar: image,
      Region: '', suggestWrod: [], Resolution: null, CreateTime: 0,
      Statistics: { digg_count: 0, collect_count: 0, comment_count: 3, share_count: 0 }
    }
  }))
  expect(markup.match(/Live Photo/g)).toHaveLength(2)
})
