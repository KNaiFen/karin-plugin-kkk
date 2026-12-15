import type { Message } from 'node-karin'
import { beforeEach, expect, it, vi } from 'vitest'

const ctx = vi.hoisted(() => vi.fn<(event: Message) => Promise<{ msg: string } | null>>())
vi.mock('node-karin', () => ({
  default: { ctx },
  segment: {
    at: (userId: string) => ({ type: 'at', userId }),
    text: (text: string) => ({ type: 'text', text })
  }
}))

const { parseEpisodeSelectionNumber, waitForEpisodeSelection } = await import('../src/module/utils/EpisodeSelection')

const message = (userId: string, isGroup = true) => ({
  event: { sender: { userId }, contact: { peer: 'room', subPeer: 'topic' }, isGroup, reply: vi.fn() } as unknown as Message
})

beforeEach(() => {
  ctx.mockReset()
})

it.each(['第12集', '12', '12集', '十二', '第十二集', ' 十二集 '])('accepts %s as episode 12', input => {
  expect(parseEpisodeSelectionNumber(input, 12)).toBe(12)
  expect(parseEpisodeSelectionNumber(input, 11)).toBeNull()
})

it('handles Chinese place values and rejects incomplete, negative, and non-numeric replies', () => {
  expect(parseEpisodeSelectionNumber('第一百零一集', 120)).toBe(101)
  expect(parseEpisodeSelectionNumber('第十集', 10)).toBe(10)
  for (const invalid of ['0', '零', '-12', '12.5', '第12', '第12集谢谢', '一百百', '第一2集', '']) {
    expect(parseEpisodeSelectionNumber(invalid, 1000)).toBeNull()
  }
})

it('keeps two users isolated and refuses to replace the same user’s pending context', async () => {
  const first = message('alice').event
  const second = message('bob').event
  const repeated = message('alice').event
  const alice = Promise.withResolvers<{ msg: string }>()
  const bob = Promise.withResolvers<{ msg: string }>()
  ctx.mockImplementation(event => event.sender.userId === 'alice' ? alice.promise : bob.promise)
  const prompt = vi.fn(async () => {})
  const options = { timeoutSeconds: 120, prompt }

  const firstWait = waitForEpisodeSelection(first, options)
  const secondWait = waitForEpisodeSelection(second, options)
  expect(await waitForEpisodeSelection(repeated, options)).toEqual({ status: 'already_waiting' })
  expect(prompt).toHaveBeenCalledTimes(2)
  expect(ctx).toHaveBeenCalledTimes(2)
  expect(ctx).toHaveBeenCalledWith(first, { reply: false, time: 120, throwOnTimeout: false })
  expect(ctx).toHaveBeenCalledWith(second, { reply: false, time: 120, throwOnTimeout: false })
  expect(repeated.reply).toHaveBeenCalledExactlyOnceWith('你已有一个待选集的请求，请先回复集数', { reply: true })

  bob.resolve({ msg: '2' })
  expect(await secondWait).toEqual({ status: 'replied', message: '2' })
  alice.resolve({ msg: '十二' })
  expect(await firstWait).toEqual({ status: 'replied', message: '十二' })
})

it('quotes and mentions only on group timeouts, and releases the slot for another attempt', async () => {
  const group = message('alice').event
  const dm = message('bob', false).event
  const options = { timeoutSeconds: 1, prompt: async () => {} }
  ctx.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ msg: '12' })

  expect(await waitForEpisodeSelection(group, options)).toEqual({ status: 'timeout' })
  expect(group.reply).toHaveBeenCalledExactlyOnceWith([
    { type: 'at', userId: 'alice' }, { type: 'text', text: '选集已超时，请重新发送链接' }
  ], { reply: true })
  expect(await waitForEpisodeSelection(dm, options)).toEqual({ status: 'timeout' })
  expect(dm.reply).toHaveBeenCalledExactlyOnceWith('选集已超时，请重新发送链接', { reply: true })
  expect(await waitForEpisodeSelection(group, options)).toEqual({ status: 'replied', message: '12' })
})
