import { createHash } from 'node:crypto'
import { open, lstat, type FileHandle } from 'node:fs/promises'
import { packageLimits, serviceManifest, type ServiceManifest } from '../../shared/servicePackage'

const magic = Buffer.from('VERSAI01')
const headerSize = magic.length + 4 + 32
const sha = (data: Buffer): Buffer => createHash('sha256').update(data).digest()

function verifySize(manifest: ServiceManifest, length: number): number {
  const total = manifest.assets.reduce((n, asset) => n + asset.bytes, headerSize + length)
  if (total > packageLimits.total) throw new Error('Package exceeds size limit.')
  return total
}

export function packagePrefix(input: ServiceManifest): Buffer {
  const manifest = serviceManifest.parse(input)
  const json = Buffer.from(JSON.stringify(manifest))
  if (json.length > packageLimits.manifest) throw new Error('Manifest exceeds size limit.')
  verifySize(manifest, json.length)
  const size = Buffer.alloc(4)
  size.writeUInt32BE(json.length)
  return Buffer.concat([magic, size, sha(json), json])
}

async function readExactly(file: FileHandle, buffer: Buffer, position: number): Promise<void> {
  let offset = 0
  while (offset < buffer.length) {
    const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, position + offset)
    if (!bytesRead) throw new Error('Truncated service package.')
    offset += bytesRead
  }
}

/** Inspection never extracts files. Consumers must verify bytes again when copying. */
export async function inspectServicePackage(
  filename: string,
  signal?: AbortSignal
): Promise<{ manifest: ServiceManifest; payloadOffset: number }> {
  signal?.throwIfAborted()
  const entry = await lstat(filename)
  if (!entry.isFile()) throw new Error('Choose a regular service package file.')
  const file = await open(filename, 'r')
  try {
    const stat = await file.stat()
    if (
      !stat.isFile() ||
      entry.dev !== stat.dev ||
      entry.ino !== stat.ino ||
      stat.size > packageLimits.total
    )
      throw new Error('Invalid or oversized service package.')
    const header = Buffer.alloc(headerSize)
    await readExactly(file, header, 0)
    if (!header.subarray(0, magic.length).equals(magic))
      throw new Error('Unsupported service package format.')
    const length = header.readUInt32BE(magic.length)
    if (length > packageLimits.manifest || headerSize + length > stat.size)
      throw new Error('Invalid manifest size.')
    const json = Buffer.alloc(length)
    await readExactly(file, json, headerSize)
    if (!sha(json).equals(header.subarray(magic.length + 4)))
      throw new Error('Damaged service manifest.')
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json))
    const manifest = serviceManifest.parse(parsed)
    if (!Buffer.from(JSON.stringify(parsed)).equals(json))
      throw new Error('Non-canonical manifest or duplicate fields.')
    if (verifySize(manifest, length) !== stat.size)
      throw new Error('Service package size mismatch.')
    let offset = headerSize + length
    const buffer = Buffer.alloc(512 * 1024)
    for (const asset of manifest.assets) {
      const hash = createHash('sha256')
      const end = offset + asset.bytes
      while (offset < end) {
        signal?.throwIfAborted()
        const chunk = buffer.subarray(0, Math.min(buffer.length, end - offset))
        await readExactly(file, chunk, offset)
        hash.update(chunk)
        offset += chunk.length
      }
      if (hash.digest('hex') !== asset.sha256) throw new Error('Damaged package asset.')
    }
    const final = await file.stat()
    if (final.size !== stat.size || final.mtimeMs !== stat.mtimeMs)
      throw new Error('Package changed during inspection.')
    return { manifest, payloadOffset: headerSize + length }
  } finally {
    await file.close()
  }
}
