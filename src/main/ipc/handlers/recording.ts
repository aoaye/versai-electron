import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { getAppSettings } from '../../store'
import {
  DEFAULT_RECORDING_MAX_GB,
  DEFAULT_RECORDING_RETENTION_DAYS,
  startServiceRecordingInputSchema,
  type StartServiceRecordingInput
} from '../../../shared/serviceRecording'
import { asAudioTopology } from '../../../shared/audioTopology'
import { resolveFfmpegPath } from '../../../media/ffmpegService'
import {
  cancelRecordingTranscription,
  transcribeServiceRecording
} from '../../transcription/serviceRecordingTranscriber'
import {
  addClockMappingSegmentId,
  appendRecordingFloat32,
  appendRecordingInt16,
  getRecordingStatus,
  listRecordings,
  recordDiscontinuity,
  runRetention,
  startRecording,
  stopRecordingAsync,
  wipeAllRecordings
} from '../../recording/recordingService'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const startSchema = z.tuple([startServiceRecordingInputSchema])
const segmentIdSchema = z.tuple([z.string().min(1)])
const discontinuitySchema = z.tuple([z.string().min(1)])

function parseFloat32Frame(raw: unknown): Float32Array | null {
  if (raw instanceof Float32Array) {
    return raw.length > 0 ? raw : null
  }
  if (raw instanceof ArrayBuffer) {
    if (raw.byteLength === 0 || raw.byteLength % 4 !== 0) return null
    return new Float32Array(raw)
  }
  if (ArrayBuffer.isView(raw)) {
    const view = raw as ArrayBufferView
    if (view.byteLength === 0 || view.byteLength % 4 !== 0) return null
    const copy = new Uint8Array(view.byteLength)
    copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength))
    return new Float32Array(copy.buffer)
  }
  return null
}

function parseInt16Frame(raw: unknown): Int16Array | null {
  if (raw instanceof Int16Array) {
    return raw.length > 0 ? raw : null
  }
  if (raw instanceof ArrayBuffer) {
    if (raw.byteLength === 0 || raw.byteLength % 2 !== 0) return null
    return new Int16Array(raw)
  }
  if (ArrayBuffer.isView(raw)) {
    const view = raw as ArrayBufferView
    if (view.byteLength === 0 || view.byteLength % 2 !== 0) return null
    const copy = new Uint8Array(view.byteLength)
    copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength))
    return new Int16Array(copy.buffer)
  }
  return null
}

function retentionFromSettings(): { retentionDays: number; maxGb: number } {
  const settings = getAppSettings()
  return {
    retentionDays:
      typeof settings.recordingRetentionDays === 'number'
        ? Math.max(0, settings.recordingRetentionDays)
        : DEFAULT_RECORDING_RETENTION_DAYS,
    maxGb:
      typeof settings.recordingMaxGb === 'number'
        ? Math.max(0, settings.recordingMaxGb)
        : DEFAULT_RECORDING_MAX_GB
  }
}

export function registerRecordingHandlers(): void {
  ipcMain.handle('recording:start', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (input) => {
      const startInput: StartServiceRecordingInput = {
        ...input,
        topology: asAudioTopology(input.topology)
      }
      let ffmpegBin: string | null = null
      try {
        ffmpegBin = await resolveFfmpegPath()
      } catch {
        ffmpegBin = null
      }
      const status = startRecording(startInput, { ffmpegBin })
      // Best-effort prune of older files after each successful start.
      try {
        runRetention(retentionFromSettings())
      } catch {
        // retention failure must not block recording
      }
      return status
    }, startSchema)(event, ...raw)
  })

  ipcMain.handle('recording:stop', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      const metadata = await stopRecordingAsync()
      try {
        runRetention(retentionFromSettings())
      } catch {
        // ignore
      }
      return metadata
    })(event)
  })

  ipcMain.handle('recording:status', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getRecordingStatus())(event)
  })

  ipcMain.handle('recording:list', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => listRecordings())(event)
  })

  ipcMain.handle('recording:wipe', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => wipeAllRecordings())(event)
  })

  ipcMain.handle('recording:prune', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => runRetention(retentionFromSettings()))(event)
  })

  ipcMain.handle(
    'recording:addMappingSegment',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (segmentId: string) => {
        addClockMappingSegmentId(segmentId)
        return getRecordingStatus()
      }, segmentIdSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'recording:recordDiscontinuity',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (reason: string) => {
        recordDiscontinuity(reason)
        return getRecordingStatus()
      }, discontinuitySchema)(event, ...raw)
    }
  )

  ipcMain.handle('recording:transcribe', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      async (serviceRunId: string, options?: { force?: boolean }) => {
        return transcribeServiceRecording(serviceRunId, {
          force: options?.force,
          onProgress: (progress) => {
            const main = getMainWindow()
            if (main && !main.isDestroyed()) {
              main.webContents.send('recording:transcribe-progress', progress)
            }
          }
        })
      },
      z.tuple([z.string().min(1), z.object({ force: z.boolean().optional() }).optional()])
    )(event, ...raw)
  })

  ipcMain.handle(
    'recording:transcribeCancel',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => cancelRecordingTranscription(serviceRunId),
        segmentIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.on('recording:push-frame', (event, payload: unknown) => {
    if (!isOperatorSender(event)) return
    const float32 = parseFloat32Frame(payload)
    if (float32) {
      appendRecordingFloat32(float32)
      return
    }
    const int16 = parseInt16Frame(payload)
    if (int16) {
      appendRecordingInt16(int16)
    }
  })
}
