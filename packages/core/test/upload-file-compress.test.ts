import fs from 'node:fs'

import type { Message } from 'node-karin'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join, sep } = await import('node:path')
  return {
    tempDir: `${mkdtempSync(join(tmpdir(), 'kkk-upload-file-test-'))}${sep}`,
    app: { removeCache: false, parseTip: true },
    upload: {
      compress: true,
      compressCustomArgs: '',
      compressPreset: 'cpu',
      compresstrigger: 1,
      compressvalue: 8,
      groupfilevalue: 100,
      usegroupfile: false,
      videoSendMode: 'file'
    },
    calculateBitrate: vi.fn(),
    compressVideo: vi.fn(),
    getVideoFileSize: vi.fn(),
    getMediaDuration: vi.fn(),
    getVideoCodecName: vi.fn(),
    transcodeVideoToH264: vi.fn(),
    registerPreview: vi.fn(() => ({ token: 'preview-token' })),
    removeFile: vi.fn(async (_path: string, _force?: boolean) => true),
    karinSendMsg: vi.fn(),
    contactGroup: vi.fn(),
    getBot: vi.fn(),
    loggerError: vi.fn(),
    loggerMark: vi.fn(),
    loggerWarn: vi.fn()
  }
})

vi.mock('node-karin', () => ({
  default: {
    sendMsg: state.karinSendMsg,
    contactGroup: state.contactGroup,
    getBot: state.getBot
  },
  logger: {
    blue: (text: string) => text,
    debug: vi.fn(),
    error: state.loggerError,
    green: (text: string) => text,
    info: vi.fn(),
    mark: state.loggerMark,
    warn: state.loggerWarn,
    yellow: (text: string) => text,
    chalk: {
      rgb: () => (text: string) => text
    }
  },
  Message: class {},
  segment: {
    reply: (messageId: string) => ({ type: 'reply', messageId }),
    text: (text: string) => ({ type: 'text', text }),
    video: (file: string) => ({ type: 'video', file })
  }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    app: state.app,
    upload: state.upload
  }
}))

vi.mock('@/module/utils', () => ({
  baseHeaders: {},
  Common: {
    calculateBitrate: (...args: unknown[]) => state.calculateBitrate(...args),
    getVideoFileSize: (...args: unknown[]) => state.getVideoFileSize(...args),
    markVideoPreviewRemoved: vi.fn(),
    registerVideoPreview: vi.fn(() => ({ token: 'preview-token' })),
    removeFile: vi.fn(async () => true),
    tempDri: {
      video: state.tempDir
    }
  },
  compressVideo: (...args: unknown[]) => state.compressVideo(...args),
  extractTotalBytesFromHeaders: vi.fn(),
  getMediaDuration: (...args: unknown[]) => state.getMediaDuration(...args),
  Networks: class {}
}))

vi.mock('@/module/utils/Common', () => ({
  Common: {
    calculateBitrate: (...args: unknown[]) => state.calculateBitrate(...args),
    getVideoFileSize: (...args: unknown[]) => state.getVideoFileSize(...args),
    markVideoPreviewRemoved: vi.fn(),
    registerVideoPreview: state.registerPreview,
    removeFile: state.removeFile,
    tempDri: {
      video: state.tempDir
    }
  }
}))

vi.mock('@/module/utils/FFmpeg', () => ({
  compressVideo: (...args: unknown[]) => state.compressVideo(...args),
  getMediaDuration: (...args: unknown[]) => state.getMediaDuration(...args),
  getVideoCodecName: state.getVideoCodecName,
  transcodeVideoToH264: state.transcodeVideoToH264
}))

vi.mock('@/module/utils/Network/constants', () => ({
  BASE_HEADERS: {}
}))

vi.mock('@/module/utils/Network/helpers', () => ({
  extractTotalBytesFromHeaders: vi.fn()
}))

vi.mock('@/module/utils/Network/Network', () => ({
  Network: class {}
}))

vi.mock('../src/module/utils/amagiClient', () => ({
  amagiClient: {}
}))

const { Count, uploadFile } = await import('../src/module/utils/Base')

describe('uploadFile compression handling', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    state.app.parseTip = true
    Object.assign(state.upload, { compress: true, usegroupfile: false, groupfilevalue: 100 })
    state.removeFile.mockResolvedValue(true)
    await fs.promises.rm(state.tempDir, { recursive: true, force: true })
    await fs.promises.mkdir(state.tempDir, { recursive: true })
    state.karinSendMsg.mockResolvedValue({ messageId: 'compress-message' })
    state.contactGroup.mockImplementation((groupId: string) => ({ type: 'group', groupId }))
    state.getBot.mockReturnValue({ uploadFile: vi.fn() })
    state.calculateBitrate.mockReturnValue(800)
    state.getMediaDuration.mockResolvedValue(10)
  })

  afterEach(async () => {
    vi.useRealTimers()
    await fs.promises.rm(state.tempDir, { recursive: true, force: true })
  })

  const setupCompatibleSend = async () => {
    const original = `${state.tempDir}hevc.mp4`
    await fs.promises.writeFile(original, 'source')
    state.upload.compress = false
    state.getVideoCodecName.mockResolvedValue('hevc')
    state.getVideoFileSize.mockResolvedValue(20)
    state.transcodeVideoToH264.mockImplementation(async ({ outputPath }: { outputPath: string }) => {
      await fs.promises.writeFile(outputPath, 'h264')
      return true
    })
    state.removeFile.mockImplementation(async (path, force) => {
      if (force) await fs.promises.rm(path, { force: true })
      return Boolean(force)
    })
    const reply = vi.fn(async (_segment: unknown): Promise<{ messageId?: string }> => ({ messageId: 'video-message' }))
    const upload = vi.fn(async () => ({ fileId: 'file-1' }))
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      bot: { uploadFile: upload },
      reply
    } as unknown as Message
    return { original, reply, upload, send: async () => await uploadFile(event, { filepath: original, totalBytes: 2 }, '', { forceH264: true }) }
  }

  it('适配器明确拒绝时最多回退一次，删除拒绝的产物并预览实际发送文件', async () => {
    const { original, reply, send } = await setupCompatibleSend()
    const refusal = new Error('OneBot 拒绝视频', { cause: { status: 'failed', retcode: 1400 } })
    reply.mockRejectedValueOnce(refusal)
    await expect(send()).resolves.toBe(true)
    expect(reply).toHaveBeenCalledTimes(2)
    expect(reply).toHaveBeenNthCalledWith(2, { type: 'video', file: `file://${original}` })
    const outputPath = state.transcodeVideoToH264.mock.calls[0][0].outputPath
    expect(fs.existsSync(outputPath)).toBe(false)
    expect(state.registerPreview).toHaveBeenCalledWith(original, false, 30 * 60 * 1000)
  })

  it.each([
    ['QQNT 1200', new Error('adapter failed', { cause: { status: 'failed', retcode: 1200 } }), true],
    ['请求超时', Object.assign(new Error('request timeout'), { code: 'ETIMEDOUT' }), true],
    ['连接中断', Object.assign(new Error('connection closed'), { code: 'ECONNRESET' }), true],
    ['缺少 messageId', undefined, false],
    ['适配器给出不明确的失败状态', new Error('failed', { cause: { status: 'failed', retcode: 100 } }), undefined],
    ['不明的适配器错误', new Error('unexpected adapter error'), undefined]
  ] as const)('%s 不回退原片', async (_, error, expected) => {
    const { reply, send } = await setupCompatibleSend()
    if (error) reply.mockRejectedValueOnce(error)
    else reply.mockResolvedValueOnce({})
    if (expected === undefined) await expect(send()).rejects.toBe(error)
    else await expect(send()).resolves.toBe(expected)
    expect(reply).toHaveBeenCalledTimes(1)
    expect(state.registerPreview).toHaveBeenCalledWith(state.transcodeVideoToH264.mock.calls[0][0].outputPath, false, 30 * 60 * 1000)
  })

  it('按转码后的实际文件大小重新选择群文件', async () => {
    const { reply, upload, send } = await setupCompatibleSend()
    state.upload.usegroupfile = true
    state.upload.groupfilevalue = 10
    await expect(send()).resolves.toBe(true)
    expect(reply).not.toHaveBeenCalled()
    expect(upload).toHaveBeenCalledExactlyOnceWith(
      expect.anything(), state.transcodeVideoToH264.mock.calls[0][0].outputPath, expect.stringMatching(/\.mp4$/)
    )
  })

  it('兼容转码失败时保留并发送原片', async () => {
    const { original, reply, send } = await setupCompatibleSend()
    state.transcodeVideoToH264.mockResolvedValueOnce(false)
    await expect(send()).resolves.toBe(true)
    expect(reply).toHaveBeenCalledExactlyOnceWith({ type: 'video', file: `file://${original}` })
    expect(await fs.promises.readFile(original, 'utf8')).toBe('source')
  })

  it('已有 H.264 时不重编码，需要压缩时只执行一次兼容压缩', async () => {
    const { original, reply, send } = await setupCompatibleSend()
    state.getVideoCodecName.mockResolvedValue('h264')
    await expect(send()).resolves.toBe(true)
    expect(state.transcodeVideoToH264).not.toHaveBeenCalled()
    expect(reply).toHaveBeenCalledWith({ type: 'video', file: `file://${original}` })
    state.upload.compress = true
    state.compressVideo.mockImplementation(async ({ outputPath }: { outputPath: string }) => {
      await fs.promises.writeFile(outputPath, 'compatible compressed')
      return true
    })
    await expect(send()).resolves.toBe(true)
    expect(state.compressVideo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ compatibleOutput: true, removeSource: false }))
    expect(state.transcodeVideoToH264).not.toHaveBeenCalled()
  })

  it('falls back to the original file when compression does not produce an output file', async () => {
    const originalPath = `${state.tempDir}original.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockImplementation(async (path: string) => {
      if (path !== originalPath) throw new Error(`unexpected compressed path: ${path}`)
      return 20
    })
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => ({ messageId: 'video-message' }))
    } as any

    await expect(uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '')).resolves.toBe(true)

    expect(event.reply).toHaveBeenCalledWith({
      type: 'video',
      file: `file://${originalPath}`
    })
    expect(state.loggerMark).toHaveBeenCalledWith(expect.stringContaining('/api/kkk/video/preview-token'))
    const sentText = state.karinSendMsg.mock.calls
      .flatMap(call => Array.isArray(call[2]) ? call[2] : [call[2]])
      .map((item: any) => item?.text ?? '')
      .join('\n')
    expect(sentText).toContain('压缩失败')
  })

  it.each(['normal', 'silent', 'synthetic', 'active', 'failed-start-tip', 'failed-finish-tip'] as const)(
    'uploads the compressed output when compression succeeds (%s)', async scenario => {
      state.app.parseTip = scenario !== 'silent'
      if (scenario === 'failed-start-tip') state.karinSendMsg.mockRejectedValueOnce(new Error('start tip failed'))
      if (scenario === 'failed-finish-tip') {
        state.karinSendMsg.mockResolvedValueOnce({ messageId: 'start' }).mockRejectedValueOnce(new Error('finish tip failed'))
      }
      const originalPath = `${state.tempDir}original-success.mp4`
      await fs.promises.writeFile(originalPath, 'original')
      state.compressVideo.mockImplementation(async ({ outputPath }: { outputPath: string }) => {
        await fs.promises.writeFile(outputPath, 'compressed')
        return true
      })
      state.getVideoFileSize.mockResolvedValue(6)
      const event = {
        selfId: 'bot-1',
        contact: { type: 'group', groupId: '10000' },
        __kkkSuppressUploadTips: scenario === 'synthetic',
        reply: vi.fn(async () => ({ messageId: 'video-message' }))
      } as any

      await expect(uploadFile(event, {
        filepath: originalPath,
        totalBytes: 20
      }, '', scenario === 'active' ? { active: true, activeOption: { uin: 'bot-1', group_id: '10000' } } : undefined)).resolves.toBe(true)

      const uploadedVideo = scenario === 'active'
        ? state.karinSendMsg.mock.calls[0]?.[2][0]
        : event.reply.mock.calls.at(-1)?.[0]
      expect(uploadedVideo.file).toContain(`file://${state.tempDir}tmp_`)
      expect(uploadedVideo.file).not.toBe(`file://${originalPath}`)
      if (scenario === 'silent' || scenario === 'synthetic') expect(state.karinSendMsg).not.toHaveBeenCalled()
      if (scenario === 'active') expect(state.karinSendMsg).toHaveBeenCalledOnce()
      if (scenario === 'failed-start-tip') {
        expect(state.karinSendMsg.mock.calls[1]?.[2]).toEqual([
          { type: 'text', text: expect.stringContaining('压缩后最终视频大小') }
        ])
      }
    }
  )

  it('calculates compression bitrate from the target compressed size', async () => {
    const originalPath = `${state.tempDir}original-bitrate.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockResolvedValue(20)
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => ({ messageId: 'video-message' }))
    } as any

    await uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '')

    expect(state.calculateBitrate).toHaveBeenCalledWith(8, 10)
    expect(state.compressVideo).toHaveBeenCalledWith(expect.objectContaining({
      audioBitrate: expect.any(Number),
      targetBitrate: expect.any(Number)
    }))
  })

  it('formats invalid counts as unavailable', () => {
    expect(Count(Number.NaN)).toBe('无法获取')
    expect(Count(Number.POSITIVE_INFINITY)).toBe('无法获取')
  })

  it('treats qqnt video send timeout as a soft success', async () => {
    const originalPath = `${state.tempDir}original-timeout.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockResolvedValue(20)
    const timeoutError = new Error(`[3107069495][sendApi] 请求错误:
  action: send_group_msg
  params: {"echo":"242","action":"send_group_msg","params":{"group_id":692617391,"message":[{"type":"video","data":{"file":"file://${originalPath}"}}],"auto_escape":false}}
  retcode: 1200
  message: Timeout: NTEvent serviceAndMethod:NodeIKernelMsgService/sendMsg ListenerName:NodeIKernelMsgListener/onMsgInfoListUpdate EventRet:
{}
`)
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => {
        throw timeoutError
      })
    } as any

    await expect(uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '')).resolves.toBe(true)

    expect(state.loggerWarn).toHaveBeenCalledWith(expect.stringContaining('视频发送回执超时，按疑似已发送处理'))
    expect(state.loggerError).not.toHaveBeenCalledWith(expect.stringContaining('视频文件上传错误'))
  })

  it('treats node-karin wrapped qqnt timeout errors as a soft success', async () => {
    const originalPath = `${state.tempDir}original-wrapped-timeout.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockResolvedValue(20)
    const timeoutCause = new Error(`[3107069495][sendApi] 请求错误:
  action: send_group_msg
  params: {"echo":"242","action":"send_group_msg","params":{"group_id":692617391,"message":[{"type":"video","data":{"file":"file://${originalPath}"}}],"auto_escape":false}}
  retcode: 1200
  message: Timeout: NTEvent serviceAndMethod:NodeIKernelMsgService/sendMsg ListenerName:NodeIKernelMsgListener/onMsgInfoListUpdate EventRet:
{}
`)
    const wrappedError = new Error(`[3107069495][sendApi] 请求错误:
  action: send_group_msg
  params: {"echo":"242","action":"send_group_msg","params":{"group_id":692617391,"message":[{"type":"video","data":{"file":"file://${originalPath}"}}],"auto_escape":false}}`, { cause: timeoutCause })
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => {
        throw wrappedError
      })
    } as any

    await expect(uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '')).resolves.toBe(true)

    expect(state.loggerWarn).toHaveBeenCalledWith(expect.stringContaining('视频发送回执超时，按疑似已发送处理'))
    expect(state.loggerError).not.toHaveBeenCalledWith(expect.stringContaining('视频文件上传错误'))
  })

  it('treats node-karin response object qqnt timeouts as a soft success', async () => {
    const originalPath = `${state.tempDir}original-response-timeout.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockResolvedValue(20)
    const timeoutError = new Error(`[3107069495][sendApi] 请求错误:
  action: send_group_msg
  params: {"echo":"242","action":"send_group_msg","params":{"group_id":692617391,"message":[{"type":"video","data":{"file":"file://${originalPath}"}}],"auto_escape":false}}`, {
      cause: {
        status: 'failed',
        retcode: 1200,
        message: 'Timeout: NTEvent serviceAndMethod:NodeIKernelMsgService/sendMsg ListenerName:NodeIKernelMsgListener/onMsgInfoListUpdate EventRet: {}'
      }
    })
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => {
        throw timeoutError
      })
    } as any

    await expect(uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '')).resolves.toBe(true)

    expect(state.loggerWarn).toHaveBeenCalledWith(expect.stringContaining('视频发送回执超时，按疑似已发送处理'))
    expect(state.loggerError).not.toHaveBeenCalledWith(expect.stringContaining('视频文件上传错误'))
  })

  it.each([
    {
      description: 'retcode 1200 without QQNT timeout signatures',
      retcode: 1200,
      responseMessage: 'video upload rejected'
    },
    {
      description: 'QQNT timeout signatures without retcode 1200',
      retcode: 100,
      responseMessage: 'Timeout: NTEvent serviceAndMethod:NodeIKernelMsgService/sendMsg ListenerName:NodeIKernelMsgListener/onMsgInfoListUpdate EventRet: {}'
    }
  ])('still throws for $description', async ({ retcode, responseMessage }) => {
    const originalPath = `${state.tempDir}original-partial-timeout-${retcode}.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockResolvedValue(20)
    const sendError = new Error('[3107069495][sendApi] 请求错误:', {
      cause: {
        status: 'failed',
        retcode,
        message: responseMessage
      }
    })
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => {
        throw sendError
      })
    } as any

    await expect(uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '')).rejects.toThrow('[sendApi] 请求错误')

    expect(state.loggerWarn).not.toHaveBeenCalledWith(expect.stringContaining('视频发送回执超时，按疑似已发送处理'))
    expect(state.loggerError).toHaveBeenCalledWith(expect.stringContaining('视频文件上传错误'))
  })

  it('still throws for non-timeout video send failures', async () => {
    const originalPath = `${state.tempDir}original-hard-failure.mp4`
    await fs.promises.writeFile(originalPath, 'original')
    state.compressVideo.mockResolvedValue(false)
    state.getVideoFileSize.mockResolvedValue(20)
    const hardError = new Error('send_group_msg failed: invalid file')
    const event = {
      selfId: 'bot-1',
      contact: { type: 'group', groupId: '10000' },
      reply: vi.fn(async () => {
        throw hardError
      })
    } as any

    await expect(uploadFile(event, {
      filepath: originalPath,
      totalBytes: 20
    }, '', { active: false })).rejects.toThrow('invalid file')

    expect(state.loggerError).toHaveBeenCalledWith(expect.stringContaining('视频文件上传错误'))
    expect(event.reply).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'video' }))
  })
})
