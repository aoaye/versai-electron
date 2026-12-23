import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, lstat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { downloadFile } from './downloadFile'

export interface ModelFile {
  path: string
  bytes: number
  sha256: string
  url: string
}
export function packProgress(dir: string): number | null {
  return active.get(dir)?.progress ?? null
}

const active = new Map<string, { progress: number; done: Promise<void> }>()

async function verified(path: string, file: ModelFile): Promise<boolean> {
  const current = await lstat(path)
  if (!current.isFile() || current.size !== file.bytes) return false
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex') === file.sha256
}

export async function packComplete(
  dir: string,
  files: ModelFile[],
  verify = false
): Promise<boolean> {
  try {
    if (!(await lstat(dir)).isDirectory()) return false
    for (const file of files) {
      const path = join(dir, file.path)
      if (verify) {
        if (!(await verified(path, file))) return false
      } else {
        const current = await lstat(path)
        if (!current.isFile() || current.size !== file.bytes) return false
      }
    }
    return true
  } catch {
    return false
  }
}

export async function installModelFiles(
  dest: string,
  files: ModelFile[],
  download = downloadFile,
  verifyExisting = false
): Promise<void> {
  const pending = active.get(dest)
  if (pending) return pending.done
  const job = { progress: 0, done: Promise.resolve() }
  job.done = (async () => {
    if (await packComplete(dest, files, verifyExisting)) return
    const base = dirname(dest)
    await mkdir(base, { recursive: true })
    const staging = await mkdtemp(join(base, '.install-'))
    try {
      const total = files.reduce((sum, file) => sum + file.bytes, 0)
      let finished = 0
      for (const file of files) {
        const path = join(staging, file.path)
        await mkdir(dirname(path), { recursive: true })
        await download(file.url, path, (ratio) => {
          job.progress = (finished + ratio * file.bytes) / total
        })
        if (!(await verified(path, file))) {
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
        if (await packComplete(dest, files, verifyExisting)) return
        if (!(await lstat(dest)).isDirectory()) throw reason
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
