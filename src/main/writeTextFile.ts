import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

// Stage on the destination filesystem. A failed write must never truncate the
// user's previous plan, export, or recovery index.
export async function writeTextFile(target: string, content: string): Promise<void> {
  let destination = target
  let mode = 0o600
  try {
    destination = await fs.realpath(target)
    const stat = await fs.stat(destination)
    if (!stat.isFile()) throw new Error('Choose a regular file.')
    mode = stat.mode & 0o777
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const staging = path.join(path.dirname(destination), '.versai-' + randomUUID() + '.tmp')
  try {
    await fs.writeFile(staging, content, { encoding: 'utf8', mode, flag: 'wx', flush: true })
    await fs.rename(staging, destination)
  } finally {
    await fs.rm(staging, { force: true }).catch(() => undefined)
  }
}
