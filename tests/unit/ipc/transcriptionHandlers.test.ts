import { listAsrPacks } from '../../../src/main/transcription/packInstaller'
import { ipcMain } from 'electron'
import { registerTranscriptionHandlers } from '../../../src/main/ipc/handlers/transcription'
import {
  setTranscriptionHostForTests,
  TranscriptionHost
} from '../../../src/main/transcription/transcriptionHost'
import { getMainWindow } from '../../../src/main/windowManager'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import type { TranscriptionHypothesis } from '../../../src/shared/transcription'
import { setTranscriptStabilizerForTests } from '../../../src/main/transcription/transcriptStabilizer'
import { TranscriptionContextStack } from '../../../src/main/transcription/transcriptionContextStack'

jest.mock('electron', () => ({
  app: { getPath: () => '/test-profile' },
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

jest.mock('../../../src/main/transcription/packInstaller', () => ({
  ...jest.requireActual('../../../src/main/transcription/packInstaller'),
  listAsrPacks: jest.fn()
}))

jest.mock('../../../src/main/windowManager', () => {
  const send = jest.fn()
  return {
    getMainWindow: () => ({
      isDestroyed: () => false,
      webContents: { id: 1, send }
    })
  }
})

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

describe('transcription IPC handlers', () => {
  let emitHypothesis: ((h: TranscriptionHypothesis) => void) | undefined

  beforeEach(() => {
    jest.clearAllMocks()
    emitHypothesis = undefined
    setTranscriptStabilizerForTests(null)
    setTranscriptionHostForTests(
      new TranscriptionHost({
        inProcess: true,
        contextStack: new TranscriptionContextStack({
          listBookDisplayNames: () => ['John']
        }),
        createEngine: () => ({
          id: 'inject',
          capabilities: { languages: ['en'], contextPrompt: false },
          start: async () => undefined,
          pushAudio: () => undefined,
          onHypothesis: (cb) => {
            emitHypothesis = cb
            return () => undefined
          },
          stop: async () => undefined
        })
      })
    )
    registerTranscriptionHandlers()
  })

  afterEach(() => {
    setTranscriptionHostForTests(null)
    setTranscriptStabilizerForTests(null)
  })

  it('starts and reports status for the operator window', async () => {
    const start = registeredHandle('transcription:start')
    const status = registeredHandle('transcription:get-status')
    const operator = { sender: { id: 1 } }
    const result = await start(operator, defaultTranscriptionConfig({ windowMs: 500 }))
    expect(result).toEqual({
      success: true,
      data: expect.objectContaining({ phase: 'running', windowMs: 500 })
    })
    await expect(status(operator)).resolves.toEqual({
      success: true,
      data: expect.objectContaining({ phase: 'running' })
    })
    const stabilized = registeredHandle('transcription:get-stabilized')
    await expect(stabilized(operator)).resolves.toEqual({
      success: true,
      data: expect.objectContaining({
        display: expect.objectContaining({ committedText: '', provisionalTail: '' })
      })
    })
  })

  it('uses the installed English Quality pack, keeps Balanced and falls back when absent', async () => {
    const start = registeredHandle('transcription:start')
    const operator = { sender: { id: 1 } }
    const installed = jest.mocked(listAsrPacks)
    installed.mockResolvedValue([{ id: 'nemotron-en', installed: true, bytes: 42, progress: null }])
    const running = (backendId: string): { success: boolean; data: unknown } => ({
      success: true,
      data: expect.objectContaining({ phase: 'running', backendId })
    })
    await expect(start(operator, { performanceMode: 'quality' })).resolves.toEqual(
      running('nemotron-en')
    )
    await expect(start(operator, { performanceMode: 'balanced' })).resolves.toEqual(
      running('zipformer-en-sherpa')
    )
    installed.mockResolvedValue([])
    await expect(start(operator, { performanceMode: 'quality' })).resolves.toEqual(
      running('zipformer-en-sherpa')
    )
    await expect(start(operator, { backendId: 'qwen-mixed' })).resolves.toMatchObject({
      success: false
    })
  })

  it('validates the installed checkpoint language and discards a pending start after stop', async () => {
    const start = registeredHandle('transcription:start')
    const operator = { sender: { id: 1 } }
    const installed = jest.mocked(listAsrPacks)
    installed.mockResolvedValue([{ id: 'nemotron-en', installed: true, bytes: 42, progress: null }])
    await expect(
      start(operator, {
        backendId: 'nemotron-en',
        spokenLanguage: { mode: 'fixed', language: 'fr' }
      })
    ).resolves.toMatchObject({ success: false })
    let release!: () => void
    installed.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([])
        })
    )
    const pending = start(operator, { performanceMode: 'quality' })
    await registeredHandle('transcription:stop')(operator)
    release()
    await expect(pending).resolves.toMatchObject({ success: true, data: { phase: 'idle' } })
  })

  it('rejects non-operator callers', async () => {
    const start = registeredHandle('transcription:start')
    const stabilized = registeredHandle('transcription:get-stabilized')
    await expect(start({ sender: { id: 99 } })).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
    await expect(stabilized({ sender: { id: 99 } })).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
    const updateContext = registeredHandle('transcription:update-context')
    await expect(updateContext({ sender: { id: 99 } }, { mode: 'scripture' })).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
  })

  it('updates context for the operator without requiring an engine restart', async () => {
    const start = registeredHandle('transcription:start')
    const updateContext = registeredHandle('transcription:update-context')
    const getContext = registeredHandle('transcription:get-context')
    const operator = { sender: { id: 1 } }
    await start(operator)
    const result = await updateContext(operator, {
      mode: 'scripture',
      session: ['Easter']
    })
    expect(result.success).toBe(true)
    await expect(getContext(operator)).resolves.toEqual(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          vocabulary: expect.arrayContaining(['Easter', 'Bible scripture', 'John'])
        })
      })
    )
  })

  it('broadcasts a stabilized snapshot when the host emits a hypothesis', async () => {
    const start = registeredHandle('transcription:start')
    await start({ sender: { id: 1 } }, defaultTranscriptionConfig({ windowMs: 500 }))
    expect(emitHypothesis).toBeDefined()
    emitHypothesis!({
      text: 'hello there',
      kind: 'partial',
      audioTimeMs: 0,
      wallTimeMs: 0,
      backendId: 'inject'
    })
    expect(getMainWindow()?.webContents.send).toHaveBeenCalledWith(
      'transcription:stabilized',
      expect.objectContaining({
        display: expect.objectContaining({ provisionalTail: 'hello there' })
      })
    )
    const stop = registeredHandle('transcription:stop')
    await stop({ sender: { id: 1 } })
    const stabilized = registeredHandle('transcription:get-stabilized')
    await expect(stabilized({ sender: { id: 1 } })).resolves.toEqual({
      success: true,
      data: expect.objectContaining({
        display: expect.objectContaining({ committedText: '', provisionalTail: '' })
      })
    })
  })
})
