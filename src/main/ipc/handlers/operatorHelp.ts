import { app, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { getMainWindow } from '../../windowManager'
import { recognizeRecording } from '../../transcription/recordingLyricsHost'
import { resolveWhisperSecondPassModelDir } from '../../transcription/whisperSecondPassFinalizer'
import { HELP_DICTATION_MAX_SAMPLES } from '../../../shared/helpDictation'

export function registerOperatorHelp(): void {
  function assertOperator(event: IpcMainInvokeEvent): void {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw new Error('Open help in the operator window.')
  }
  ipcMain.handle('help:manual', async (event) => {
    assertOperator(event)
    const file = app.isPackaged
      ? join(process.resourcesPath, 'operator-manual.html')
      : join(__dirname, '..', '..', 'docs', 'operator-manual', 'index.html')
    const error = await shell.openPath(file)
    if (error) throw new Error(error)
  })
  let active: { id: string; controller: AbortController } | undefined
  ipcMain.handle('help:cancel', (event, id) => {
    assertOperator(event)
    if (active && active.id === id) active.controller.abort()
  })
  ipcMain.handle('help:dictate', async (event, id, samples) => {
    assertOperator(event)
    if (active) throw new Error('A help recording is already being transcribed.')
    if (
      typeof id !== 'string' ||
      id.length > 64 ||
      !(samples instanceof Float32Array) ||
      samples.length < 4000 ||
      samples.length > HELP_DICTATION_MAX_SAMPLES ||
      !samples.every(Number.isFinite)
    )
      throw new Error('Record between a quarter second and 15 seconds of speech.')
    const modelDir = resolveWhisperSecondPassModelDir(app.getAppPath())
    if (!modelDir)
      throw new Error('Local English transcription is unavailable. Type your question.')
    const controller = new AbortController()
    active = { id, controller }
    const cancel = (): void => controller.abort()
    event.sender.once('destroyed', cancel)
    try {
      const cues = await recognizeRecording({ samples, modelDir }, controller.signal, 30000)
      return cues.flatMap((cue) => cue.lines).join(' ')
    } finally {
      event.sender.removeListener('destroyed', cancel)
      active = undefined
    }
  })
}
