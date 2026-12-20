import { stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import type { AssetReview } from '../shared/libraryReview'

export async function inspectAssets(
  items: Pick<AssetReview, 'id' | 'title' | 'filePath'>[]
): Promise<AssetReview[]> {
  const rows: AssetReview[] = []
  const sizes = new Map<number, AssetReview[]>()
  for (const { id, title, filePath } of items) {
    const row: AssetReview = { id, title, filePath, size: null, state: 'unreadable' }
    rows.push(row)
    try {
      const info = await stat(filePath)
      if (!info.isFile()) continue
      row.size = info.size
      row.state = 'available'
      const same = sizes.get(info.size) ?? []
      same.push(row)
      sizes.set(info.size, same)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') row.state = 'missing'
    }
  }
  for (const group of sizes.values()) {
    if (group.length < 2) continue
    const seen = new Map<string, string>()
    for (const row of group) {
      try {
        const hash = createHash('sha256')
        for await (const chunk of createReadStream(row.filePath)) hash.update(chunk)
        const digest = hash.digest('hex')
        const original = seen.get(digest)
        if (original) row.duplicateOf = original
        else seen.set(digest, row.filePath)
      } catch {
        row.state = 'unreadable'
      }
    }
  }
  return rows
}
