import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { downloadFile } from '../../src/main/downloadFile'

describe('downloadFile throttling and abort (refinement 34)', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('coalesces rapid tiny progress chunks instead of emitting every chunk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'versai-dl-throttle-'))
    const dest = join(dir, 'file.bin')
    const totalChunks = 500
    const chunk = new Uint8Array(10)
    global.fetch = jest.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (let i = 0; i < totalChunks; i++) controller.enqueue(chunk)
          controller.close()
        }
      })
      return new Response(stream, {
        status: 200,
        headers: { 'content-length': String(totalChunks * chunk.byteLength) }
      })
    }) as typeof fetch

    const ratios: number[] = []
    try {
      await downloadFile('https://example.invalid/file.bin', dest, (ratio) => {
        ratios.push(ratio)
      })
      expect(ratios[ratios.length - 1]).toBe(1)
      expect(ratios.length).toBeLessThan(totalChunks / 2)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('forwards AbortSignal to fetch and rejects when aborted', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'versai-dl-abort-'))
    const dest = join(dir, 'file.bin')
    const controller = new AbortController()
    controller.abort()
    global.fetch = jest.fn(async (_url, init) => {
      if (init?.signal?.aborted) throw new Error('AbortError')
      return new Response('ok', { status: 200 })
    }) as typeof fetch

    try {
      await expect(
        downloadFile('https://example.invalid/file.bin', dest, undefined, controller.signal)
      ).rejects.toThrow(/AbortError/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
