import { exec, execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  ffmpeg: vi.fn(),
  ffprobe: vi.fn()
}))

vi.mock('node-karin', () => ({
  ffmpeg: (...args: unknown[]) => state.ffmpeg(...args),
  ffprobe: (...args: unknown[]) => state.ffprobe(...args),
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn()
  }
}))

vi.mock('../src/module/utils/Common', () => ({
  Common: {
    removeFile: vi.fn()
  }
}))

const { compressVideo, getVideoCodecName, transcodeVideoToH264 } = await import('../src/module/utils/FFmpeg')
const run = promisify(exec)

describe('compressVideo ffmpeg command', () => {
  it('uses strict bitrate caps, H.265 GPU encoding, and bounded audio bitrate', async () => {
    state.ffmpeg.mockResolvedValue({ status: true })

    await compressVideo({
      inputPath: '/tmp/input.mp4',
      outputPath: '/tmp/output.mp4',
      targetBitrate: 2000,
      audioBitrate: 80,
      encodePreset: 'nvidia',
      removeSource: false
    })

    const command = state.ffmpeg.mock.calls[0][0] as string
    expect(command).toContain('-b:v 2000k -maxrate 2000k -bufsize 2000k')
    expect(command).toContain('-c:v hevc_nvenc -preset p5 -rc vbr -cq 19')
    expect(command).toContain('-c:a aac -b:a 80k')
    expect(command).not.toContain('h264_nvenc')
  })

  it('把实际 HEVC 压缩或转码成 H.264，并在独立转码时保留尺寸', async () => {
    const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' })
    const hasFfmpeg = encoders.status === 0 && /\blibx264\b/.test(encoders.stdout) && /\blibx265\b/.test(encoders.stdout) &&
      spawnSync('ffprobe', ['-version'], { stdio: 'ignore' }).status === 0
    const dir = await mkdtemp(join(tmpdir(), 'kkk-h264-test-'))
    try {
      const inputPath = join(dir, 'hevc.mp4')
      const compressed = join(dir, 'compressed.mp4')
      const transcoded = join(dir, 'transcoded.mp4')
      if (hasFfmpeg) {
        execFileSync('ffmpeg', [
          '-v', 'error', '-f', 'lavfi', '-i', 'color=size=64x48:duration=0.2',
          '-c:v', 'libx265', '-x265-params', 'pools=1:frame-threads=1:log-level=error', inputPath
        ])
        state.ffmpeg.mockImplementation(async (args: string) => ({ ...(await run(`ffmpeg ${args}`)), status: true }))
        state.ffprobe.mockImplementation(async (args: string) => ({ ...(await run(`ffprobe ${args}`)), status: true }))
        expect(await getVideoCodecName(inputPath)).toBe('hevc')
      } else {
        state.ffmpeg.mockResolvedValue({ status: true })
      }
      state.ffmpeg.mockClear()
      await expect(compressVideo({
        inputPath, outputPath: compressed, targetBitrate: 500, audioBitrate: 64, removeSource: false,
        encodePreset: 'custom', customEncodeArgs: '-c:v libx265', compatibleOutput: true
      })).resolves.toBe(true)
      await expect(transcodeVideoToH264({ inputPath, outputPath: transcoded })).resolves.toBe(true)
      const [compress, transcode] = state.ffmpeg.mock.calls.map(([args]) => String(args))
      for (const args of [compress, transcode]) {
        expect(args).toContain('-map 0:v:0 -map "0:a?" -c:v libx264 -pix_fmt yuv420p -tag:v avc1 -c:a aac -profile:a aac_low')
        expect(args).not.toContain('libx265')
      }
      expect(compress).toContain('-b:a 64k -movflags +faststart')
      expect(transcode).toContain('-preset medium -crf 23 -b:a 128k -movflags +faststart')
      expect(transcode).not.toContain('scale=')
      if (hasFfmpeg) {
        expect(await getVideoCodecName(compressed)).toBe('h264')
        expect(await getVideoCodecName(transcoded)).toBe('h264')
        expect(execFileSync('ffprobe', [
          '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', transcoded
        ], { encoding: 'utf8' }).trim()).toBe('64,48')
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 15_000)
})
