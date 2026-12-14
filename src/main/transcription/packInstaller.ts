import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  ASR_PACK_IDS,
  type AsrPackId,
  type AsrPackStatus
} from '../../shared/transcription/modelPacks'
import { downloadFile } from '../downloadFile'
import manifests from './packFiles.json'

const active = new Map<string, { progress: number; done: Promise<void> }>()

function manifest(id: AsrPackId): (typeof manifests)[number] {
  const descriptor = manifests.find((entry) => entry.id === id)
  if (!descriptor) throw new Error('Unknown transcription model')
  return descriptor
}

export function resolveAsrPackRoot(userDataPath: string): string {
  return join(userDataPath, 'models', 'asr')
}

export function asrPackDirectory(root: string, id: AsrPackId): string {
  return join(root, id, manifest(id).revision)
}

async function complete(root: string, id: AsrPackId): Promise<boolean> {
  const dir = asrPackDirectory(root, id)
  try {
    for (const file of manifest(id).files) {
      const current = await stat(join(dir, file.path))
      if (!current.isFile() || current.size !== file.bytes) return false
    }
    return true
  } catch {
    return false
  }
}

export async function listAsrPacks(root: string): Promise<AsrPackStatus[]> {
  return Promise.all(
    ASR_PACK_IDS.map(async (id) => ({
      id,
      bytes: manifest(id).files.reduce((sum, file) => sum + file.bytes, 0),
      installed: await complete(root, id),
      progress: active.get(asrPackDirectory(root, id))?.progress ?? null
    }))
  )
}

export async function installAsrPack(
  root: string,
  id: AsrPackId,
  download = downloadFile
): Promise<void> {
  const dest = asrPackDirectory(root, id)
  const pending = active.get(dest)
  if (pending) return pending.done
  const job = { progress: 0, done: Promise.resolve() }
  job.done = (async () => {
    if (await complete(root, id)) return
    const base = dirname(dest)
    await mkdir(base, { recursive: true })
    const staging = await mkdtemp(join(base, '.install-'))
    try {
      const { files, repo, revision } = manifest(id)
      const total = files.reduce((sum, file) => sum + file.bytes, 0)
      let finished = 0
      for (const file of files) {
        const path = join(staging, file.path)
        await mkdir(dirname(path), { recursive: true })
        await download(
          `https://huggingface.co/${repo}/resolve/${revision}/${file.path}`,
          path,
          (ratio) => {
            job.progress = (finished + ratio * file.bytes) / total
          }
        )
        const hash = createHash('sha256')
        for await (const chunk of createReadStream(path)) hash.update(chunk)
        if ((await stat(path)).size !== file.bytes || hash.digest('hex') !== file.sha256) {
          throw new Error(`Incomplete or unexpected model file: ${file.path}`)
        }
        finished += file.bytes
      }
      try {
        await rename(staging, dest)
      } catch (reason) {
        const code = (reason as NodeJS.ErrnoException).code
        if (code !== 'EEXIST' && code !== 'ENOTEMPTY' && code !== 'EPERM') throw reason
        // Another process may have published the same verified revision during the download.
        if (await complete(root, id)) return
        // Repair a previously truncated installation without deleting a concurrently published pack.
        for (const file of files) {
          const path = join(dest, file.path)
          await mkdir(dirname(path), { recursive: true })
          await rename(join(staging, file.path), path)
        }
      }
    } finally {
      await rm(staging, { recursive: true, force: true })
    }
  })().finally(() => active.delete(dest))
  active.set(dest, job)
  return job.done
}
