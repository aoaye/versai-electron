import { createWriteStream } from 'node:fs'
import { pipeline as streamPipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

export async function downloadFile(
  url: string,
  destPath: string,
  onProgress?: (ratio: number) => void
): Promise<void> {
  const response = await fetch(url)
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status}) for ${url}`)
  }
  const total = Number(response.headers.get('content-length') ?? 0)
  let received = 0
  const nodeReadable = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream)
  const file = createWriteStream(destPath)
  nodeReadable.on('data', (chunk: Buffer) => {
    received += chunk.byteLength
    if (total > 0) onProgress?.(Math.min(1, received / total))
  })
  await streamPipeline(nodeReadable, file)
  onProgress?.(1)
}
