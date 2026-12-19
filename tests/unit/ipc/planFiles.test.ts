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
  app: {}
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
