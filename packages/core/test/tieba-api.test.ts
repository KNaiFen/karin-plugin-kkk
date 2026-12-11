import { expect, it, vi } from 'vitest'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('node-karin/axios', () => ({ default: { post } }))
vi.mock('@/module/utils/Config', () => ({ Config: { cookies: { tieba: '' }, tieba: { numcomment: 5 } } }))

const { getPbPageResType } = await import('../src/platform/tieba/protobuf')
const { getTiebaPostDetail } = await import('../src/platform/tieba/api')

it('deduplicates Tieba type 3 and type 20 images within a post without merging signed URLs', async () => {
  const first = 'https://imgsa.baidu.com/post.jpg?sign=abc'
  const second = 'https://imgsa.baidu.com/post.jpg?sign=def'
  const response = getPbPageResType()
  post.mockResolvedValue({
    data: response.encode(response.create({
      data: {
        postList: [{ content: [
          { type: 3, originSrc: first },
          { type: 0, text: '正文' },
          { type: 20, originSrc: first + '#duplicate' },
          { type: 20, originSrc: second }
        ] }]
      }
    })).finish()
  })
  const detail = await getTiebaPostDetail('123')
  expect(detail.content).toEqual([
    { type: 'image', url: first },
    { type: 'text', text: '正文' },
    { type: 'image', url: second }
  ])
})
