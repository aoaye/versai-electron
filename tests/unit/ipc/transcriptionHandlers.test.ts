import { ipcMain } from 'electron'
import { registerTranscriptionHandlers } from '../../../src/main/ipc/handlers/transcription'
import {
  setTranscriptionHostForTests,
  TranscriptionHost
} from '../../../src/main/transcription/transcriptionHost'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import type { TranscriptionEngine } from '../../../src/shared/transcription'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => ({
    isDestroyed: () => false,
    webContents: { id: 1, send: jest.fn() }
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

function fakeEngine(): TranscriptionEngine {
  return {
    id: 'inject',
    capabilities: { languages: ['en'], contextPrompt: false },
    start: async () => undefined,
    pushAudio: () => undefined,
    onHypothesis: () => () => undefined,
    stop: async () => undefined
  }
}

describe('transcription IPC handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setTranscriptionHostForTests(
      new TranscriptionHost({ inProcess: true, createEngine: fakeEngine })
    )
    registerTranscriptionHandlers()
  })

  afterEach(() => {
    setTranscriptionHostForTests(null)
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
  })

  it('rejects non-operator callers', async () => {
    const start = registeredHandle('transcription:start')
    await expect(start({ sender: { id: 99 } })).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
  })
})
