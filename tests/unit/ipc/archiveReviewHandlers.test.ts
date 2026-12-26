import { BrowserWindow, ipcMain } from 'electron'
import { registerServiceArchiveHandlers } from '../../../src/main/ipc/handlers/serviceArchive'
import {
  type ArchivedService,
  type ArchivedServiceSummary,
  archiveService,
  finalizeArchive,
  tombstoneArchive,
  deleteArchive
} from '../../../src/shared/serviceArchive'
import {
  getArchivedServiceSummary,
  listArchivedServiceSummaries,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import { startRun, endRun } from '../../../src/db/repositories/serviceEventRepository'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'

jest.mock('electron', () => ({ ipcMain: { handle: jest.fn() }, BrowserWindow: jest.fn() }))
jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => ({ isDestroyed: () => false, webContents: mockSender })
}))
jest.mock('../../../src/main/serviceArchive/ipcFacade', () => ({}))
jest.mock('../../../src/main/serviceArchive/archiveMaintenanceHost', () => ({}))

const mockSender = { id: 1, mainFrame: {} }
const operator = { sender: mockSender, senderFrame: mockSender.mainFrame }
const child = { sender: mockSender, senderFrame: {} }
const contents = {
  on: jest.fn(),
  setWindowOpenHandler: jest.fn(),
  loadURL: jest.fn().mockResolvedValue(undefined),
  printToPDF: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4'))
}
const destroy = jest.fn()
const handlers = new Map<string, (event: unknown, input: unknown) => Promise<unknown>>()
const update = (input: unknown, event = operator): Promise<unknown> =>
  handlers.get('serviceArchive:updateMetadata')!(event, input)
const print = (input: unknown, event = operator): Promise<unknown> =>
  handlers.get('serviceArchive:printGuide')!(event, input)

beforeAll(() => {
  registerServiceArchiveHandlers()
  for (const [channel, handler] of (ipcMain.handle as jest.Mock).mock.calls)
    handlers.set(channel, handler)
  ;(BrowserWindow as unknown as jest.Mock).mockImplementation(() => ({
    webContents: contents,
    destroy,
    isDestroyed: () => false
  }))
})
beforeEach(() => {
  jest.clearAllMocks()
  createTestDatabase({ seedCanonical: false })
})
afterEach(closeActiveTestDatabase)

async function fixture(ended = true, mayExport = true): Promise<ArchivedService> {
  const { id: serviceRunId } = await startRun({
    title: 'Sunday',
    startSource: 'EXPLICIT',
    startedAt: new Date('2026-01-01T10:00:00Z')
  })
  if (ended) await endRun(serviceRunId, new Date('2026-01-01T10:02:00Z'))
  const archive = finalizeArchive(
    archiveService({ serviceRunId, retentionMode: 'SAVE_LOCAL', visibility: { mayExport } })
  )
  upsertArchivedService(archive)
  return archive
}

it('persists service milliseconds together across catalogue and detail, preserves omitted trim and clears both', async () => {
  const { serviceRunId } = await fixture()
  const detail = (): ArchivedServiceSummary | undefined =>
    getArchivedServiceSummary(serviceRunId)?.summary
  expect(detail()).toMatchObject({ trimStartMs: null, trimEndMs: null })
  expect(await update({ serviceRunId, trim: { startMs: 1501, endMs: 95000 } })).toEqual({
    success: true,
    data: { updated: true }
  })
  await update({ serviceRunId, series: 'Acts' })
  expect(detail()).toMatchObject({ series: 'Acts', trimStartMs: 1501, trimEndMs: 95000 })
  expect(listArchivedServiceSummaries()[0]).toEqual(detail())
  await update({ serviceRunId, trim: { startMs: null, endMs: 45000 } })
  expect(detail()).toMatchObject({ trimStartMs: null, trimEndMs: 45000 })
  await update({ serviceRunId, trim: { startMs: 1501, endMs: null } })
  expect(detail()).toMatchObject({ trimStartMs: 1501, trimEndMs: null })
  await update({ serviceRunId, trim: { startMs: null, endMs: null } })
  expect(detail()).toMatchObject({ trimStartMs: null, trimEndMs: null })
})

it('rejects partial, malformed, empty, reversed and out-of-range trims without changing other metadata', async () => {
  const { serviceRunId } = await fixture()
  for (const trim of [
    { startMs: 100 },
    { startMs: 0.1, endMs: 500 },
    { startMs: -1, endMs: null },
    { startMs: NaN, endMs: null }
  ]) {
    expect(await update({ serviceRunId, trim, title: 'Bad' })).toMatchObject({ success: false })
  }
  for (const trim of [
    { startMs: 100, endMs: 100 },
    { startMs: 200, endMs: 100 },
    { startMs: null, endMs: 125000 },
    { startMs: 130000, endMs: null }
  ]) {
    expect(await update({ serviceRunId, trim, title: 'Bad' })).toEqual({
      success: true,
      data: { updated: false }
    })
  }
  expect(getArchivedServiceSummary(serviceRunId)?.summary).toMatchObject({
    title: 'Sunday',
    trimStartMs: null,
    trimEndMs: null
  })
})

it('blocks subframes and active, tombstoned or deleted runs', async () => {
  const archive = await fixture(false)
  const { serviceRunId } = archive
  const patch = { serviceRunId, trim: { startMs: 10, endMs: 20 } }
  const guide = { serviceRunId, text: 'Guide' }
  expect(await update(patch, child)).toMatchObject({ success: false })
  expect(await print(guide, child)).toMatchObject({ success: false })
  for (const state of [
    archive,
    tombstoneArchive(archive, { reason: 'removed' }),
    deleteArchive(archive)
  ]) {
    if (state.lifecycleState === 'TOMBSTONED') await endRun(serviceRunId)
    upsertArchivedService(state)
    expect(await update(patch)).toMatchObject({ data: { updated: false } })
    expect(await print(guide)).toMatchObject({ success: false })
  }
  expect(BrowserWindow).not.toHaveBeenCalled()
})

it('checks archive export permission and input bounds before allocating a window', async () => {
  const blocked = await fixture(true, false)
  expect(await print({ serviceRunId: blocked.serviceRunId, text: 'Guide' })).toMatchObject({
    success: false
  })
  const { serviceRunId } = await fixture()
  for (const text of [' ', 'x'.repeat(128001), 'a\n'.repeat(3001)]) {
    expect(await print({ serviceRunId, text })).toMatchObject({ success: false })
  }
  expect(BrowserWindow).not.toHaveBeenCalled()
})

it('prints escaped plain text in a sandbox and returns bytes, disposing on success and failure', async () => {
  const { serviceRunId } = await fixture()
  const guide = { serviceRunId, text: 'Study <Guide>\n<img src=x> & <script>' }
  expect(await print(guide)).toEqual({
    success: true,
    data: { pdf: new Uint8Array(Buffer.from('%PDF-1.4')) }
  })
  expect(BrowserWindow).toHaveBeenCalledWith(
    expect.objectContaining({
      show: false,
      webPreferences: expect.objectContaining({
        javascript: false,
        nodeIntegration: false,
        sandbox: true,
        contextIsolation: true
      })
    })
  )
  const html = Buffer.from(contents.loadURL.mock.calls[0][0].split(',')[1], 'base64').toString()
  expect(html).toContain("default-src 'none'")
  expect(html).toContain('Study &lt;Guide&gt;')
  expect(html).toContain('&lt;img src=x&gt; &amp; &lt;script&gt;')
  contents.loadURL.mockRejectedValueOnce(new Error('sensitive guide contents'))
  const failed = await print(guide)
  expect(failed).toMatchObject({ success: false })
  expect(JSON.stringify(failed)).not.toContain('sensitive')
  contents.printToPDF.mockResolvedValueOnce(Buffer.alloc(0))
  expect(await print(guide)).toMatchObject({ success: false })
  expect(destroy).toHaveBeenCalledTimes(3)
})

it('only lets the main operator frame search retained archive context', async () => {
  const search = handlers.get('serviceArchive:contextMatches')!
  const { serviceRunId } = await fixture()
  await update({ serviceRunId, series: 'Mercy' })
  expect(await search(child, 'Mercy')).toMatchObject({ success: false })
  expect(await search(operator, ' ')).toMatchObject({ success: false })
  expect(await search(operator, 'Mercy')).toMatchObject({
    success: true,
    data: [{ serviceRunId, kind: 'series', label: 'Mercy', startServiceUs: null }]
  })
})

it('guards learned pattern IPC handlers to the main operator frame and validates args', async () => {
  const list = handlers.get('serviceArchive:listLearnedPatterns')!
  const override = handlers.get('serviceArchive:overrideLearnedPattern')!
  const dismiss = handlers.get('serviceArchive:dismissLearnedPattern')!
  const hint = handlers.get('serviceArchive:evaluateLivePatternHint')!

  expect(await list(child)).toMatchObject({ success: false })
  expect(await override(child, 'p1', 'NIV')).toMatchObject({ success: false })
  expect(await dismiss(child, 'p1')).toMatchObject({ success: false })
  expect(
    await hint(child, {
      activeSpeakerPersonId: 'person-1',
      speakerVerified: true,
      installedTranslationIds: ['NIV']
    })
  ).toMatchObject({ success: false })

  // Zero-arg listLearnedPatterns() is accepted for main operator frame.
  expect(await list(operator)).toEqual({ success: true, data: [] })
  // Invalid Zod payload rejected cleanly.
  expect(await override(operator, '', 'NIV')).toMatchObject({ success: false })
  expect(
    await hint(operator, {
      activeSpeakerPersonId: null,
      speakerVerified: false,
      installedTranslationIds: ['NIV']
    })
  ).toEqual({ success: true, data: null })
})
