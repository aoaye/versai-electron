import { inspectAssets } from '../../src/main/libraryReview'
import { usage, similarSongs } from '../../src/shared/libraryReview'
import type { ServiceEvent } from '../../src/shared/serviceEvents'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('checks entire matching files and distinguishes missing assets', async () => {
  const root = await mkdtemp(join(tmpdir(), 'versai-review-'))
  try {
    const files = ['one', 'two', 'three', 'missing'].map((id) => ({
      id,
      title: id,
      filePath: join(root, id)
    }))
    for (const item of files.slice(0, 3))
      await writeFile(item.filePath, 'x'.repeat(70000) + (item.id === 'two' ? 'y' : 'z'))
    const results = await inspectAssets(files)
    expect(results[1].duplicateOf).toBeUndefined()
    expect(results[2].duplicateOf).toBe(files[0].filePath)
    expect(results[3].state).toBe('missing')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
test('compares titles without merging artists', () => {
  expect(
    similarSongs([
      { id: '1', artist: 'X', title: 'Prayer' },
      { id: '2', artist: 'Y', title: ' PRAYER ' }
    ])
  ).toEqual(['Prayer · X · 1 /  PRAYER  · Y · 2'])
})
test('excludes superseded events and counts repeated displays without counting slides', () => {
  const event = {
    id: 'a',
    eventType: 'AGENDA_ITEM_DISPLAYED',
    payload: { itemType: 'song', itemId: 'id', title: 'Grace' },
    startMs: 1000
  }
  expect(
    usage([
      event,
      { ...event, id: 'b', supersedesEventId: 'a', startMs: 3000 },
      { ...event, id: 'c', startMs: 5000 },
      { ...event, id: 'd', eventType: 'SLIDE_DISPLAYED' }
    ] as ServiceEvent[])
  ).toMatchObject([{ starts: 2, firstMs: 3000 }])
})
