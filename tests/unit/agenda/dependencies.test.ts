import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { checkFiles } from '../../../src/main/servicePackage/checkFiles'
import {
  filesToCheck,
  inspectDependencies,
  replaceInDraft
} from '../../../src/renderer/src/agenda/dependencies'
import type { AgendaSnapshot } from '../../../src/renderer/src/stores/serviceFlowStore'
import { toLocalFileUrl } from '../../../src/shared/utils'
const plan: AgendaSnapshot = {
  activeId: 'a',
  items: [
    { id: 'a', title: 'Clip', type: 'media', filePath: '/old.mp4', libraryMediaId: 'clip' },
    { id: 'b', title: 'Deck', type: 'presentation' },
    {
      id: 'c',
      title: 'Reading',
      type: 'scripture',
      scriptureSelection: { translationId: 'ABC', segments: [] }
    }
  ],
  slidesByItemId: {
    b: [
      {
        id: 's',
        text: 'Hi',
        elements: [
          {
            type: 'video',
            x: 0,
            y: 0,
            w: 1,
            h: 1,
            videoPath: toLocalFileUrl('/old.mp4'),
            fontFamily: 'Unavailable'
          }
        ]
      }
    ]
  }
}
const inventory = {
  templates: new Set<string>(),
  assignments: { defaults: { presentation: 'missing' } },
  font: () => false
}
test('checks repeated resources once and distinguishes missing from unavailable', () => {
  const refs = inspectDependencies(plan, inventory)
  expect(filesToCheck(refs, new Map())).toEqual(['/old.mp4'])
  expect(refs).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'translation', status: 'unavailable', blocking: true }),
      expect.objectContaining({ kind: 'font', status: 'missing', slide: 1 }),
      expect.objectContaining({ kind: 'template', status: 'missing' })
    ])
  )
  expect(
    inspectDependencies(plan, { ...inventory, translations: new Set<string>() })
  ).toContainEqual(expect.objectContaining({ kind: 'translation', status: 'missing' }))
})
test('one or all repairs use immutable draft edits and recheck only the new path', () => {
  const ref = inspectDependencies(plan, inventory)[0]
  const single = replaceInDraft(plan, ref, '/new.mp4', false)
  expect(single.items[0].filePath).toBe('/new.mp4')
  expect(single.items[0].libraryMediaId).toBeNull()
  expect(single.slidesByItemId.b).toBe(plan.slidesByItemId.b)
  expect(
    filesToCheck(
      inspectDependencies(single, inventory),
      new Map([['/old.mp4', { file: '/old.mp4', status: 'missing' }]])
    )
  ).toEqual(['/new.mp4'])
  const all = replaceInDraft(plan, ref, '/new.mp4', true)
  expect(all.slidesByItemId.b[0].elements![0].videoPath).toBe(toLocalFileUrl('/new.mp4'))
  expect(plan.items[0].filePath).toBe('/old.mp4')
  expect(() => replaceInDraft(plan, ref, '/new.jpg', true)).toThrow()
})
test('detects changed bytes even at the same file length', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'plan-check-'))
  try {
    const file = path.join(root, createHash('sha256').update('good').digest('hex') + '.jpg')
    await writeFile(file, 'good')
    expect((await checkFiles([file]))[0].status).toBe('verified')
    await writeFile(file, 'evil')
    expect((await checkFiles([file, file + '.gone', 'relative.jpg'])).map((r) => r.status)).toEqual(
      ['changed', 'missing', 'unavailable']
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
