import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const supported = new Set([
  '.mp4',
  '.m4v',
  '.mov',
  '.mkv',
  '.webm',
  '.mp3',
  '.wav',
  '.aiff',
  '.ogg',
  '.opus',
  '.aac',
  '.flac',
  '.m4a',
  '.srt',
  '.vtt'
])
const maxBytes = 64 * 1024 * 1024

export async function withLinkedRecording<T>(
  value: string,
  signal: AbortSignal,
  read: (file: string) => Promise<T>
): Promise<T> {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Error('Use an HTTPS media link without embedded credentials.')
  const ext = path.extname(url.pathname).toLowerCase()
  if (!supported.has(ext))
    throw new Error('Use a direct link ending in an audio, video, SRT or VTT file extension.')
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    redirect: 'error',
    credentials: 'omit'
  })
  if (!response.ok || !response.body) throw new Error('Could not download the linked recording.')
  const reader = response.body.getReader()
  let dir: string | undefined
  try {
    if (Number(response.headers.get('content-length')) > maxBytes)
      throw new Error('Choose a recording under 64 MiB.')
    dir = await mkdtemp(path.join(tmpdir(), 'versai-media-link-'))
    const file = path.join(dir, 'source' + ext)
    const handle = await open(file, 'wx')
    try {
      let size = 0
      for (;;) {
        const { value: chunk, done } = await reader.read()
        if (done) break
        size += chunk.byteLength
        if (size > maxBytes) throw new Error('Choose a recording under 64 MiB.')
        await handle.writeFile(chunk)
      }
    } finally {
      await handle.close()
    }
    return await read(file)
  } finally {
    await reader.cancel().catch(() => {})
    if (dir) await rm(dir, { recursive: true, force: true })
  }
}
