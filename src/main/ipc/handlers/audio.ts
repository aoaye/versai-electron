import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { AUDIO_MAX_FRAME_SAMPLES } from '../../../shared/audioCapture'
import { getMainWindow } from '../../windowManager'
import { wrapHandler } from '../wrapHandler'
import { pausedSchema } from '../schemas'
import { getAudioCaptureGateway } from '../../audio/audioCaptureGateway'
import { applyVadSettings, getVadPipeline } from '../../audio/vadPipeline'
import { installVadLyricTrackingBridge } from '../../lyricTracking/lyricTrackingHost'
import { installSpeakerMemoryBridge } from '../../speakerMemory/speakerMemoryHost'
import { getTranscriptionHost } from '../../transcription/transcriptionHost'
import { getTranscriptStabilizer } from '../../transcription/transcriptStabilizer'
import { getAppSettings } from '../../store'

let audioCaptureEnabled = true

export function setAudioCaptureEnabledForPipeline(enabled: boolean): void {
  audioCaptureEnabled = enabled
}

export function syncAudioCaptureEnabledFromSettings(): void {
  setAudioCaptureEnabledForPipeline(getAppSettings().audioCaptureEnabled !== false)
}

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

function parsePcm16Frame(raw: unknown): Int16Array | null {
  let bytes: Uint8Array | null = null
  if (raw instanceof Int16Array) {
    if (raw.length === 0 || raw.length > AUDIO_MAX_FRAME_SAMPLES) return null
    return raw
  }
  if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw)
  } else if (ArrayBuffer.isView(raw)) {
    const view = raw as ArrayBufferView
    bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  }
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength % 2 !== 0) return null
  const samples = bytes.byteLength / 2
  if (samples > AUDIO_MAX_FRAME_SAMPLES) return null
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Int16Array(copy.buffer)
}

function installAudioPipeline(): void {
  const settings = getAppSettings()
  syncAudioCaptureEnabledFromSettings()
  applyVadSettings({
    audioVadEnabled: settings.audioVadEnabled,
    audioVadSensitivity: settings.audioVadSensitivity
  })
  getAudioCaptureGateway().ensureVadConsumer()
  installVadLyricTrackingBridge()
  installSpeakerMemoryBridge()
}

export function registerAudioHandlers(): void {
  installAudioPipeline()

  ipcMain.on('audio:push-frame', (event, payload: unknown, capturedEndMs: unknown) => {
    if (!isOperatorSender(event) || !audioCaptureEnabled) return
    const frame = parsePcm16Frame(payload)
    if (!frame) return
    const timestamp =
      typeof capturedEndMs === 'number' && Number.isFinite(capturedEndMs)
        ? capturedEndMs
        : undefined
    getAudioCaptureGateway().pushFrame(frame, timestamp)
  })

  ipcMain.handle('audio:get-stats', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getAudioCaptureGateway().getStats())(event)
  })

  ipcMain.handle('audio:get-vad-snapshot', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getVadPipeline().getSnapshot())(event)
  })

  ipcMain.handle('audio:reset-vad-session', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      getVadPipeline().resetSession()
      getTranscriptionHost().resetSession()
      getTranscriptStabilizer().reset()
    })(event)
  })

  ipcMain.handle(
    'audio:set-consumer-paused',
    async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (paused: boolean) => {
          getAudioCaptureGateway().setConsumerPaused(paused)
          if (paused) {
            getTranscriptionHost().resetSession()
            getTranscriptStabilizer().reset()
          }
        },
        z.tuple([pausedSchema])
      )(event, ...args)
    }
  )
}
