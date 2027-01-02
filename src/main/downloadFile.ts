import { createWriteStream } from 'node:fs'
import { pipeline as streamPipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

export async function downloadFile(
  url: string,
  destPath: string,
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(url, signal ? { signal } : undefined)
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status}) for ${url}`)
  }
  const total = Number(response.headers.get('content-length') ?? 0)
  let received = 0
  let lastEmitAt = 0
  let lastRatio = -1
  const nodeReadable = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream)
  const file = createWriteStream(destPath)
  nodeReadable.on('data', (chunk: Buffer) => {
    received += chunk.byteLength
    if (total > 0 && onProgress) {
      const ratio = Math.min(1, received / total)
      const now = Date.now()
      if (ratio >= 1 || ratio - lastRatio >= 0.01 || now - lastEmitAt >= 100) {
        lastEmitAt = now
        lastRatio = ratio
        onProgress(ratio)
      }
    }
  })
  if (signal) {
    await streamPipeline(nodeReadable, file, { signal })
  } else {
    await streamPipeline(nodeReadable, file)
  }
  onProgress?.(1)
}
