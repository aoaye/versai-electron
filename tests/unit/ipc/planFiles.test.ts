import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import type { ProjectData } from '../../../src/shared/types'
import { registerProjectHandlers, isValidProjectData } from '../../../src/main/ipc/handlers/project'

type Handler = (
  event: object,
  ...args: unknown[]
) => Promise<{ success: boolean; data?: ProjectData; error?: { message: string } }>
const handlers = new Map<string, Handler>()
jest.mock('electron', () => ({
  ipcMain: { handle: (name: string, handler: Handler) => handlers.set(name, handler) },
  dialog: {},
  app: { getPath: () => dir }
}))
jest.mock('../../../src/main/store', () => ({ getAppSettings: () => ({}) }))
jest.mock('../../../src/main/diagnostics/logger', () => ({ log: {} }))
let dir: string
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-plan-files-'))
  registerProjectHandlers()
})
afterEach(async () => fs.rm(dir, { recursive: true, force: true }))
const create = (): ReturnType<Handler> =>
  handlers.get('project:create')!({}, 'Sunday', dir, undefined, undefined)
const open = (target: string): ReturnType<Handler> => handlers.get('project:open')!({}, target)
it('does not silently replace an existing plan when creating one with the same name', async () => {
  expect((await create()).success).toBe(true)
  const file = path.join(dir, 'Sunday.json')
  const contents = await fs.readFile(file, 'utf8')
  expect((await create()).error?.message).toContain('already exists')
  expect(await fs.readFile(file, 'utf8')).toBe(contents)
})
it('never overwrites the only damaged document in a folder when opening it', async () => {
  const file = path.join(dir, path.basename(dir) + '.json')
  await fs.writeFile(file, '{damaged')
  expect((await open(dir)).success).toBe(false)
  expect(await fs.readFile(file, 'utf8')).toBe('{damaged')
})
it('accepts a legacy file with no slides, ignores embedded paths and skips newer invalid candidates', async () => {
  const file = path.join(dir, 'Sunday.JSON')
  await fs.writeFile(
    file,
    '\ufeff' +
      JSON.stringify({ metadata: { id: 's', name: 'Sunday', path: 'elsewhere.json' }, items: [] })
  )
  await fs.utimes(file, 10, 10)
  await fs.writeFile(path.join(dir, 'broken.json'), JSON.stringify({ metadata: null, items: [] }))
  const result = await open(dir)
  expect(result.data).toMatchObject({ metadata: { path: file }, slidesData: {} })
})
it('rejects malformed or duplicate agenda entries and preserves the previous save', async () => {
  const { data } = await create()
  const item = {
    id: 'a',
    title: 'Title',
    type: 'song',
    librarySongId: 'song',
    serviceLyrics: 'Our chorus'
  }
  expect(isValidProjectData({ ...data, items: [null] })).toBe(false)
  expect(isValidProjectData({ ...data, items: [{ ...item, serviceLyrics: 1 }] })).toBe(false)
  expect(isValidProjectData({ ...data, items: [item, item] })).toBe(false)
  const save = handlers.get('project:save')!
  expect((await save({}, data!.metadata, [item], {})).success).toBe(true)
  expect((await save({}, data!.metadata, [item], { a: [null] })).success).toBe(false)
  expect((await open(data!.metadata.path)).data?.items).toEqual([item])
  expect(await fs.readdir(dir)).toEqual(['Sunday.json'])
})

it('saves and reopens the pre-template Agenda after undo', async () => {
  const { data } = await create()
  const draft = {
    items: [{ id: 'a', title: 'Reading', type: 'scripture' as const, notes: 'Read slowly' }],
    slidesByItemId: { a: [{ id: 'one', text: 'Opening' }] },
    activeId: 'a'
  }
  const store = useServiceFlowStore.getState()
  store.loadDraft(draft)
  store.commitDraft({
    items: [{ id: 'b', title: 'Title', type: 'other' }],
    slidesByItemId: { b: [{ id: 'two', text: 'Template' }] },
    activeId: 'b'
  })
  store.undo()
  const current = useServiceFlowStore.getState()
  expect(
    (await handlers.get('project:save')!({}, data!.metadata, current.items, current.slidesByItemId))
      .success
  ).toBe(true)
  const reopened = (await open(data!.metadata.path)).data!
  expect(reopened.items).toEqual(draft.items)
  expect(reopened.slidesData).toEqual(draft.slidesByItemId)
})

it('duplicates template songs without inventing a library link and keeps legacy song links', async () => {
  const { data } = await create()
  const ids = ['song-1735000000000-1', 'song-old-1735000000000']
  const plan: ProjectData = {
    metadata: data!.metadata,
    items: ids.map((id) => ({ id, title: 'Hymn', type: 'song' })),
    slidesData: Object.fromEntries(ids.map((id) => [id, [{ id: id + '-1', text: 'Verse' }]]))
  }
  const { data: copy } = await handlers.get('project:duplicate')!({}, plan, 'Copied', '2026-12-27')
  expect(copy!.items.map((i) => i.librarySongId)).toEqual([undefined, 'old'])
})

it('duplicates repeated songs with independent recovery, identity and slide mappings', async () => {
  const { data } = await create()
  const original: ProjectData = {
    metadata: { ...data!.metadata, checkpointId: 'previous' },
    items: ['a', 'b'].map((id) => ({
      id,
      title: 'Same song',
      type: 'song',
      librarySongId: 'song'
    })),
    slidesData: { a: [{ id: 'a1', text: 'Verse' }], b: [{ id: 'b1', text: 'Reprise' }] }
  }
  const duplicate = handlers.get('project:duplicate')!
  const { data: copy } = await duplicate({}, original, 'Sunday', '2026-12-27')
  expect(copy!.metadata.id).not.toBe(original.metadata.id)
  expect(copy!.metadata.serviceDate).toBe('2026-12-27')
  expect(copy!.metadata.checkpointId).toBeUndefined()
  expect(copy!.items.map((i) => i.id)).not.toEqual(['a', 'b'])
  expect(copy!.items.map((i) => copy!.slidesData[i.id][0].text)).toEqual(['Verse', 'Reprise'])
  expect(copy!.items.map((i) => i.librarySongId)).toEqual(['song', 'song'])
  expect((await duplicate({}, original, 'Sunday', '2026-12-27')).success).toBe(false)
  expect((await duplicate({}, original, 'Sunday', '2026-02-31')).success).toBe(false)
  const { resolveAutosaveDir } = await import('../../../src/main/autosaveService')
  expect(resolveAutosaveDir(copy!.metadata)).not.toBe(resolveAutosaveDir(original.metadata))
  expect((await open(copy!.metadata.path)).data).toEqual(copy)
  expect((await open(original.metadata.path)).data?.items).toEqual([])
})

it('preserves frozen lyrics, provenance and missing asset warnings across named revisions', async () => {
  const { saveRevision, listRevisions, previewRevision } =
    await import('../../../src/main/planCheckpoints')
  const { data } = await create()
  const asset = path.join(dir, 'photo.jpg')
  await fs.writeFile(asset, 'fixture')
  const draft: ProjectData = {
    metadata: data!.metadata,
    items: [{ id: 'one', title: 'Song', type: 'song', songVersionId: 'v1', librarySongId: 's' }],
    slidesData: { one: [{ id: 'a', text: 'Before', backgroundImage: asset }] }
  }
  const first = await saveRevision(draft, 'Rehearsal')
  expect(first.parentId).toBeNull()
  expect((await previewRevision(draft.metadata, first.id)).missing).toEqual([])
  await fs.unlink(asset)
  draft.metadata.checkpointId = first.id
  draft.items[0].songVersionId = 'v2'
  draft.slidesData.one[0].text = 'After'
  const second = await saveRevision(draft, 'Rehearsal')
  expect(second.parentId).toBe(first.id)
  expect(await listRevisions(draft.metadata)).toHaveLength(2)
  const previous = await previewRevision(draft.metadata, first.id)
  expect(previous.items[0].songVersionId).toBe('v1')
  expect(previous.slidesData.one[0].text).toBe('Before')
  expect(previous.missing).toEqual([asset])
  const other = { ...draft.metadata, id: 'other' }
  expect(await listRevisions(other)).toEqual([])
  await expect(previewRevision(other, first.id)).rejects.toThrow()
  await expect(previewRevision(draft.metadata, '../outside')).rejects.toThrow()
  await expect(saveRevision(draft, '   ')).rejects.toThrow()
})
