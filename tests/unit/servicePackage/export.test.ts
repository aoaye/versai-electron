import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ProjectData } from '../../../src/shared/types'
import { collectService, publishService } from '../../../src/main/servicePackage/export'
import { inspectServicePackage } from '../../../src/main/servicePackage/container'

let dir: string, output: string, source: string, draft: ProjectData, controller: AbortController
const noop = (): void => {}
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'versai-share-'))
  output = path.join(dir, 'Sunday.versai')
  source = path.join(dir, 'video.mp4')
  const duplicate = path.join(dir, 'repeat.mp4')
  const bytes = Buffer.alloc(1024 * 1024, 27)
  await writeFile(source, bytes)
  await writeFile(duplicate, bytes)
  await writeFile(output, 'keep me')
  controller = new AbortController()
  draft = {
    metadata: { id: 'local', name: 'Sunday', path: path.join(dir, 'plan.json'), lastModified: 1 },
    items: [
      { id: 'one', type: 'media', title: 'Opening', filePath: source, notes: 'private note' },
      { id: 'two', type: 'presentation', title: 'Deck' },
      {
        id: 'three',
        type: 'scripture',
        title: 'Private reading',
        scriptureSelection: { translationId: 'ABC', segments: [] }
      }
    ],
    slidesData: {
      two: [
        {
          id: 'slide',
          text: 'Hi',
          elements: [
            {
              type: 'video',
              x: 0,
              y: 0,
              w: 1,
              h: 1,
              videoPath: duplicate,
              posterPath: path.join(dir, 'missing.png')
            }
          ]
        }
      ],
      three: [{ id: 'reading', text: 'restricted words', imagePath: source }]
    }
  }
})
afterEach(async () => rm(dir, { recursive: true, force: true }))
it('writes one verified payload for repeated files and excludes scripture and private state', async () => {
  const plan = await collectService(draft, controller.signal, noop)
  expect(plan.review.assets).toBe(1)
  expect(plan.review.cues.map((c) => c.files)).toEqual([['video.mp4'], ['repeat.mp4'], []])
  expect(plan.review.cues[1].dependencies[0].reason).toBe('missing')
  expect(plan.review.cues[2].dependencies[0].label).toBe('ABC')
  await publishService(plan, output, controller.signal, noop)
  const { manifest } = await inspectServicePackage(output)
  expect(manifest.cues[0].filePath).toBe(manifest.cues[1].slides[0].elements![0].videoPath)
  expect(manifest.cues[2].slides).toEqual([])
  expect(JSON.stringify(manifest)).not.toMatch(/private note|Private reading|restricted words/i)
  expect(JSON.stringify(manifest)).not.toContain(dir)
  expect((await readFile(output)).length).toBe(plan.review.bytes)
})
it.each(['cancel', 'change', 'full'])('preserves the prior package after %s', async (failure) => {
  const plan = await collectService(draft, controller.signal, noop)
  if (failure === 'change') await writeFile(source, Buffer.alloc(1024 * 1024, 99))
  await expect(
    publishService(plan, output, controller.signal, () => {
      if (failure === 'cancel') controller.abort()
      if (failure === 'full') throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    })
  ).rejects.toThrow()
  expect(await readFile(output, 'utf8')).toBe('keep me')
  expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([])
})
