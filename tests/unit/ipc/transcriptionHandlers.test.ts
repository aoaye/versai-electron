import { listAsrPacks } from '../../../src/main/transcription/packInstaller'
import { ipcMain } from 'electron'
import { registerTranscriptionHandlers } from '../../../src/main/ipc/handlers/transcription'
import {
  getTranscriptionHost,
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

jest.mock('../../../src/main/store', () => ({
  getAppSettings: jest.fn(() => ({
    performanceMode: 'basic',
    spokenLanguage: { mode: 'fixed', language: 'en' }
  }))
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

  it('broadcasts the empty stabilized snapshot when worship capture pauses transcription', async () => {
    await registeredHandle('transcription:start')(
      { sender: { id: 1 } },
      defaultTranscriptionConfig({ windowMs: 500 })
    )
    const host = getTranscriptionHost()
    host.setCapturePaused(true)
    emitHypothesis!({
      text: 'Psalm 23',
      kind: 'partial',
      audioTimeMs: 0,
      wallTimeMs: 0,
      backendId: 'inject'
    })
    expect(getMainWindow()?.webContents.send).not.toHaveBeenCalledWith(
      'transcription:hypothesis',
      expect.anything()
    )
    expect(getMainWindow()?.webContents.send).toHaveBeenCalledWith(
      'transcription:stabilized',
      expect.objectContaining({
        retrieval: { committedText: '' },
        display: { committedText: '', provisionalTail: '' }
      })
    )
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

  it('routes basic/standard/high/ultra tiers automatically and falls back cleanly when optional packs are absent', async () => {
    const start = registeredHandle('transcription:start')
    const operator = { sender: { id: 1 } }
    const installed = jest.mocked(listAsrPacks)
    installed.mockResolvedValue([
      { id: 'nemotron-en', installed: true, bytes: 42, progress: null },
      { id: 'parakeet-tdt-en', installed: true, bytes: 661288526, progress: null }
    ])
    const running = (backendId: string): { success: boolean; data: unknown } => ({
      success: true,
      data: expect.objectContaining({ phase: 'running', backendId })
    })
    await expect(start(operator, { performanceMode: 'standard' })).resolves.toEqual(
      running('nemotron-en')
    )
    await expect(start(operator, { performanceMode: 'high' })).resolves.toEqual(
      running('parakeet-tdt-en')
    )
    await expect(start(operator, { performanceMode: 'basic' })).resolves.toEqual(
      running('zipformer-en-sherpa')
    )
    // Legacy 'balanced' / 'quality' values normalize cleanly
    await expect(start(operator, { performanceMode: 'balanced' })).resolves.toEqual(
      running('nemotron-en')
    )
    await expect(start(operator, { performanceMode: 'quality' })).resolves.toEqual(
      running('parakeet-tdt-en')
    )
    // Uninstalled optional packs fall back to Basic built-in without failing capture
    installed.mockResolvedValue([])
    await expect(start(operator, { performanceMode: 'standard' })).resolves.toEqual(
      running('zipformer-en-sherpa')
    )
    await expect(start(operator, { performanceMode: 'high' })).resolves.toEqual(
      running('zipformer-en-sherpa')
    )
    await expect(start(operator, { backendId: 'qwen-mixed' })).resolves.toMatchObject({
      success: false
    })
  })

  it('passes secondPassPackDirectory to nemotron-en only when parakeet-tdt-en is installed', async () => {
    const startConfigs: Array<{
      backendId: string
      packDirectory?: string
      secondPassPackDirectory?: string
      disableSecondPass?: boolean
    }> = []
    setTranscriptionHostForTests(
      new TranscriptionHost({
        inProcess: true,
        contextStack: new TranscriptionContextStack({ listBookDisplayNames: () => ['John'] }),
        createEngine: () => ({
          id: 'inject',
          capabilities: { languages: ['en'], contextPrompt: false },
          start: async (cfg) => {
            startConfigs.push({
              backendId: cfg.backendId,
              packDirectory: cfg.packDirectory,
              secondPassPackDirectory: cfg.secondPassPackDirectory,
              disableSecondPass: cfg.disableSecondPass
            })
          },
          pushAudio: () => undefined,
          onHypothesis: () => () => undefined,
          stop: async () => undefined
        })
      })
    )
    ;(ipcMain.handle as jest.Mock).mockClear()
    registerTranscriptionHandlers()
    const start = registeredHandle('transcription:start')
    const operator = { sender: { id: 1 } }
    const installed = jest.mocked(listAsrPacks)

    installed.mockResolvedValue([
      { id: 'nemotron-en', installed: true, bytes: 42, progress: null },
      { id: 'parakeet-tdt-en', installed: true, bytes: 661288526, progress: null }
    ])
    await expect(
      start(operator, { backendId: 'nemotron-en', performanceMode: 'quality' })
    ).resolves.toEqual({
      success: true,
      data: expect.anything()
    })
    expect(startConfigs.at(-1)?.secondPassPackDirectory).toContain('parakeet-tdt-en')

    // Deleting parakeet-tdt-en omits secondPassPackDirectory cleanly without error
    installed.mockResolvedValue([
      { id: 'nemotron-en', installed: true, bytes: 42, progress: null },
      { id: 'parakeet-tdt-en', installed: false, bytes: 661288526, progress: null }
    ])
    await expect(
      start(operator, { backendId: 'nemotron-en', performanceMode: 'quality' })
    ).resolves.toEqual({
      success: true,
      data: expect.anything()
    })
    expect(startConfigs.at(-1)?.secondPassPackDirectory).toBeUndefined()

    // Ultra tier (performanceMode: 'ultra' without backendId) wires nemotron-en + secondPassPackDirectory
    installed.mockResolvedValue([
      { id: 'nemotron-en', installed: true, bytes: 42, progress: null },
      { id: 'parakeet-tdt-en', installed: true, bytes: 661288526, progress: null }
    ])
    await expect(start(operator, { performanceMode: 'ultra' })).resolves.toEqual({
      success: true,
      data: expect.anything()
    })
    expect(startConfigs.at(-1)?.backendId).toBe('nemotron-en')
    expect(startConfigs.at(-1)?.secondPassPackDirectory).toContain('parakeet-tdt-en')

    // Security: renderer-supplied packDirectory / secondPassPackDirectory / disableSecondPass are stripped by configSchema
    installed.mockResolvedValue([{ id: 'nemotron-en', installed: true, bytes: 42, progress: null }])
    await expect(
      start(operator, {
        backendId: 'nemotron-en',
        performanceMode: 'quality',
        packDirectory: '/evil/pack',
        secondPassPackDirectory: '/evil/parakeet',
        disableSecondPass: true
      })
    ).resolves.toEqual({
      success: true,
      data: expect.anything()
    })
    expect(startConfigs.at(-1)?.packDirectory).not.toBe('/evil/pack')
    expect(startConfigs.at(-1)?.secondPassPackDirectory).toBeUndefined()
    expect(startConfigs.at(-1)?.disableSecondPass).toBeUndefined()

    // Explicit parakeet-tdt-en succeeds when installed and rejects when absent
    installed.mockResolvedValue([
      { id: 'parakeet-tdt-en', installed: true, bytes: 661288526, progress: null }
    ])
    await expect(
      start(operator, { backendId: 'parakeet-tdt-en', performanceMode: 'quality' })
    ).resolves.toEqual({
      success: true,
      data: expect.anything()
    })
    installed.mockResolvedValue([
      { id: 'parakeet-tdt-en', installed: false, bytes: 661288526, progress: null }
    ])
    await expect(
      start(operator, { backendId: 'parakeet-tdt-en', performanceMode: 'quality' })
    ).resolves.toMatchObject({ success: false })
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
