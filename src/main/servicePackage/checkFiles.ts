import { createHash } from 'node:crypto'
import { stat, open } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { FileCheck } from '../../shared/servicePackage'

export async function checkFiles(input: string[]): Promise<FileCheck[]> {
  const result: FileCheck[] = []
  for (const file of z.array(z.string().max(4096)).max(4096).parse(input)) {
    const expected = /^([a-f0-9]{64})\.[a-z0-9]+$/i.exec(path.basename(file))?.[1]
    if (!path.isAbsolute(file) || /^[\\/]{2}/.test(file)) {
      result.push({ file, status: 'unavailable' })
      continue
    }
    try {
      const before = await stat(file)
      if (!before.isFile() || !before.size) {
        result.push({ file, status: 'missing' })
        continue
      }
      if (expected) {
        const hash = createHash('sha256')
        const inputFile = await open(file, 'r')
        try {
          for await (const chunk of inputFile.createReadStream({ autoClose: false }))
            hash.update(chunk)
        } finally {
          await inputFile.close()
        }
        if (hash.digest('hex') !== expected.toLowerCase()) {
          result.push({ file, status: 'changed' })
          continue
        }
      } else {
        const handle = await open(file, 'r')
        await handle.close()
      }
      const after = await stat(file)
      result.push({
        file,
        status:
          before.mtimeMs !== after.mtimeMs || before.ino !== after.ino || before.size !== after.size
            ? 'changed'
            : expected
              ? 'verified'
              : 'present',
        bytes: after.size,
        modified: after.mtimeMs
      })
    } catch (error) {
      result.push({
        file,
        status: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unavailable'
      })
    }
  }
  return result
}
