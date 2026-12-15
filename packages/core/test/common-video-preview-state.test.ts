import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  existsSync: vi.fn(() => true)
}))

vi.mock('node:fs', () => ({
  default: {
    existsSync: (...args: unknown[]) => state.existsSync(...args)
  }
}))

const { VideoPreviewStore } = await import('../src/module/utils/commonTools/videoPreviewState')

describe('VideoPreviewStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    state.existsSync.mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('registers each token independently and marks all previews sharing a filename or path', () => {
    const store = new VideoPreviewStore()
    const info = store.register('/tmp/demo.mp4', true, 1000)
    const samePath = store.register('/tmp/demo.mp4', true, 1000)
    const sameName = store.register('/other/demo.mp4', true, 1000)

    expect(info).toMatchObject({
      filename: 'demo.mp4',
      filePath: '/tmp/demo.mp4',
      removeCache: true
    })
    expect(info.token).toMatch(/^[\w-]{22}$/)
    expect(new Set([info.token, samePath.token, sameName.token]).size).toBe(3)
    expect(store.get('demo.mp4')).toBeNull()
    expect(store.get(info.token)).toMatchObject({
      filename: 'demo.mp4'
    })

    const removed = store.markRemoved(info.token)
    expect(removed?.removedAt).toBe(Date.now())
    expect(removed?.cleanupAt).toBe(Date.now() + 5 * 60 * 1000)
    expect(store.get(samePath.token)?.removedAt).toBeUndefined()

    store.markRemoved('/tmp/demo.mp4')
    expect(store.get(samePath.token)?.removedAt).toBe(Date.now())
    expect(store.get(sameName.token)?.removedAt).toBeUndefined()

    store.markRemoved('demo.mp4')
    expect(store.get(sameName.token)?.removedAt).toBe(Date.now())
  })

  it('keeps removed previews briefly, then prunes them', () => {
    const store = new VideoPreviewStore()
    const { token } = store.register('/tmp/expired.mp4', true, 1000)

    state.existsSync.mockReturnValue(false)
    vi.setSystemTime(new Date('2026-01-01T00:00:01.001Z'))

    expect(store.get(token)).toMatchObject({
      filename: 'expired.mp4',
      removedAt: Date.now()
    })

    vi.setSystemTime(new Date(Date.now() + 5 * 60 * 1000 + 1))
    expect(store.get(token)).toBeNull()
  })
})
