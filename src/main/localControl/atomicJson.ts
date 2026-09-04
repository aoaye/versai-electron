/**
 * Atomic JSON helper (VRS-186 pattern) for local-control credential/audit stores.
 */

import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await readFile(filePath)
    return true
  } catch {
    return false
  }
}

export async function atomicWriteJson(filePath: string, value: unknown): Promise<void> {
  const dir = path.dirname(filePath)
  await mkdir(dir, { recursive: true })
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(tempPath, JSON.stringify(value), 'utf8')
    JSON.parse(await readFile(tempPath, 'utf8'))
    if (await pathExists(filePath)) {
      await unlink(filePath)
    }
    await rename(tempPath, filePath)
  } catch (err) {
    try {
      await unlink(tempPath)
    } catch {
      // ignore cleanup
    }
    throw err
  }
}

export async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}
