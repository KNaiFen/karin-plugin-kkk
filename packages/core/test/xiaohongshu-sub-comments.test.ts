import type { NoteComments, SubComments } from '@ikenxuan/amagi'
import { beforeEach, expect, it, vi } from 'vitest'

const settings = vi.hoisted(() => ({ numcomment: 2, subCommentCount: 0 }))
vi.mock('@/module/utils/Config', () => ({ Config: { xiaohongshu: settings } }))
vi.mock('node-karin', () => ({ logger: { warn: vi.fn() } }))

const { xiaohongshuComments } = await import('../src/platform/xiaohongshu/comments')

type Comment = NoteComments['data']['comments'][number]
const user = { nickname: 'test', user_id: 'user', xsec_token: 'test', image: '' }
const commentFields = { at_users: [], content: '', create_time: 1, ip_location: '', like_count: '0', liked: false, note_id: 'note', pictures: [], status: 0, user_info: user }
const replies = (...ids: string[]): SubComments['data']['comments'] => ids.map(id => ({
  ...commentFields, id, show_tags: [], target_comment: { id: 'parent', user_info: user }
}))
const floor = (id: string, preview: string[], options: Partial<Comment> = {}): Comment => ({
  ...commentFields,
  id,
  show_tags: [],
  sub_comment_count: '30',
  sub_comment_cursor: `${id}-cursor`,
  sub_comment_has_more: true,
  sub_comments: replies(...preview),
  ...options
})
const root = (...comments: Comment[]): NoteComments => ({
  code: 0, msg: '', success: true, data: { comments, cursor: '', has_more: false, time: 0, user_id: 'user', xsec_token: 'test' }
})
const page = (ids: string[], cursor = '', has_more = false) => ({
  success: true as const,
  code: 200,
  message: 'OK',
  data: { code: 0, msg: '', success: true, data: { comments: replies(...ids), cursor, has_more, time: 0, user_id: 'user', xsec_token: 'test' } }
})
const source = () => ({
  note_id: 'note',
  xsec_token: 'test',
  fetchSubComments: vi.fn<Parameters<typeof xiaohongshuComments>[2]['fetchSubComments']>()
})
const ids = (comments: Awaited<ReturnType<typeof xiaohongshuComments>>) =>
  comments.map(comment => [comment.id, comment.sub_comments.map(sub => sub.id)])

beforeEach(() => Object.assign(settings, { numcomment: 2, subCommentCount: 0 }))

it('keeps the preview and performs zero additional requests when disabled', async () => {
  const fetcher = source()
  const result = await xiaohongshuComments(root(floor('normal', ['p1']), floor('pinned', ['p2'], { show_tags: ['user_top'] })), [], fetcher)
  expect(ids(result)).toEqual([['pinned', ['p2']], ['normal', ['p1']]])
  expect(fetcher.fetchSubComments).not.toHaveBeenCalled()
})

it('only fetches eligible rendered floors, follows cursors, deduplicates and respects the requested count', async () => {
  settings.subCommentCount = 11
  const fetcher = source()
  fetcher.fetchSubComments
    .mockResolvedValueOnce(page(['preview', 'pinned', 'hidden', 'x'], 'next', true))
    .mockResolvedValueOnce(page(Array.from({ length: 12 }, (_, i) => String(i)), 'extra', true))
  const result = await xiaohongshuComments(root(
    floor('normal', ['n'], { sub_comment_count: '1' }),
    floor('hidden', ['h']),
    floor('pinned', ['preview', 'preview'], { show_tags: ['user_top'], sub_comment_has_more: false })
  ), [], fetcher)

  expect(fetcher.fetchSubComments.mock.calls).toEqual([
    [{ note_id: 'note', xsec_token: 'test', root_comment_id: 'pinned', cursor: 'pinned-cursor', typeMode: 'strict' }],
    [{ note_id: 'note', xsec_token: 'test', root_comment_id: 'pinned', cursor: 'next', typeMode: 'strict' }]
  ])
  expect(ids(result)).toEqual([['pinned', ['preview', 'x', '0', '1', '2', '3', '4', '5', '6', '7', '8']], ['normal', ['n']]])
})

it.each([461, 471])('stops all remaining requests on %d and keeps fetched replies and previews', async code => {
  settings.subCommentCount = 20
  const fetcher = source()
  fetcher.fetchSubComments.mockResolvedValueOnce(page(['fetched'], 'page-two', true)).mockRejectedValueOnce({ code })

  const result = await xiaohongshuComments(root(floor('first', ['preview-1']), floor('second', ['preview-2'])), [], fetcher)

  expect(fetcher.fetchSubComments).toHaveBeenCalledTimes(2)
  expect(ids(result)).toEqual([['first', ['preview-1', 'fetched']], ['second', ['preview-2']]])
})

it('caps the total request budget across all rendered floors', async () => {
  Object.assign(settings, { numcomment: 6, subCommentCount: 50 })
  const fetcher = source()
  let requestCount = 0
  fetcher.fetchSubComments.mockImplementation(async () => page([], `more-${++requestCount}`, true))
  const result = await xiaohongshuComments(root(...Array.from({ length: 6 }, (_, i) => floor(String(i), [`preview-${i}`]))), [], fetcher)
  expect(fetcher.fetchSubComments).toHaveBeenCalledTimes(20)
  expect(fetcher.fetchSubComments.mock.calls.map(([params]) => params.root_comment_id))
    .toEqual(['0', '1', '2', '3'].flatMap(id => Array.from({ length: 5 }, () => id)))
  expect(result).toHaveLength(6)
})
