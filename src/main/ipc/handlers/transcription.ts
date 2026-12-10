import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { getMainWindow } from '../../windowManager'
import { wrapHandler } from '../wrapHandler'
import { selectTranscriptionLanguageProfile } from '../../../shared/transcription/languagePolicy'
import type { TranscriptionConfig, TranscriptionHypothesis } from '../../../shared/transcription'
import type { TranscriptionContextLayers } from '../../../shared/transcriptionContext'
import type { StabilizedTranscriptSnapshot } from '../../../shared/transcriptStabilization'
import { getTranscriptionHost } from '../../transcription/transcriptionHost'
import { getTranscriptStabilizer } from '../../transcription/transcriptStabilizer'
import { getTranscriptDisplayPolisher } from '../../transcription/transcriptDisplayPolisher'
import { getAppSettings } from '../../store'
import {
  feedLyricTrackingTranscript,
  getLyricTrackingCoordinator
} from '../../lyricTracking/lyricTrackingHost'
import { feedPhaseRecognitionTranscript } from '../../serviceUnderstanding/phaseRecognitionHost'
import { prepareStabilizedRevision } from '../../transcription/transcriptPersistService'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const configSchema = z
  .object({
    sampleRate: z.number().optional(),
    windowMs: z.number().optional(),
    hopMs: z.number().optional(),
    minWindowMs: z.number().optional(),
    policy: z.enum(['windowed', 'vad-gated-decode-once']).optional(),
    modelId: z.string().optional(),
    backendId: z.string().optional(),
    profileId: z.string().optional(),
    hypothesisContract: z
      .enum(['streaming-incremental', 'cumulative-utterance', 'sliding-window-merged'])
      .optional(),
    stabilizationPolicyId: z.enum(['streaming-direct', 'local-agreement-2', 'alignatt']).optional(),
    consumerTier: z.enum(['unified', 'display', 'retrieval']).optional(),
    retrievalDelayMs: z.number().optional(),
    performanceMode: z.enum(['quality', 'balanced', 'low-power']).optional(),
    spokenLanguage: z
      .discriminatedUnion('mode', [
        z.object({ mode: z.literal('fixed'), language: z.string().max(80) }),
        z.object({ mode: z.literal('auto') }),
        z.object({ mode: z.literal('mixed'), languages: z.array(z.string().max(80)).max(8) })
      ])
      .optional()
  })
  .optional()

function parseConfig(raw: unknown): Partial<TranscriptionConfig> | undefined {
  if (raw === undefined) return undefined
  const parsed = configSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error('Invalid transcription config')
  }
  return parsed.data
}

const stringList = z.array(z.string()).optional()
const layersSchema = z.object({
  global: stringList,
  session: stringList,
  mode: z.enum(['scripture', 'song', 'sermon', 'general']).optional(),
  current: stringList,
  recent: stringList,
  language: z.string().optional()
})

function parseContextLayers(raw: unknown): TranscriptionContextLayers {
  const parsed = layersSchema.safeParse(raw ?? {})
  if (!parsed.success) {
    throw new Error('Invalid transcription context')
  }
  return parsed.data
}

function broadcastHypothesis(hypothesis: TranscriptionHypothesis): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed()) {
    main.webContents.send('transcription:hypothesis', hypothesis)
  }
}

function broadcastStabilized(snapshot: StabilizedTranscriptSnapshot): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed()) {
    main.webContents.send('transcription:stabilized', snapshot)
  }
  feedLyricTrackingTranscript(snapshot)
  feedPhaseRecognitionTranscript(snapshot)
}

function broadcastDisplayOnlyStabilized(snapshot: StabilizedTranscriptSnapshot): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed()) {
    main.webContents.send('transcription:stabilized', snapshot)
  }
}

export function registerTranscriptionHandlers(): void {
  const host = getTranscriptionHost()
  const stabilizer = getTranscriptStabilizer()
  const polisher = getTranscriptDisplayPolisher()
  polisher.setPolishedListener((polishedSnap) => {
    broadcastDisplayOnlyStabilized(polishedSnap)
  })
  host.onStatus((status) => {
    const main = getMainWindow()
    if (main && !main.isDestroyed()) main.webContents.send('transcription:status', status)
  })
  let pendingPersistence = Promise.resolve()
  host.onHypothesis((hypothesis) => {
    broadcastHypothesis(hypothesis)
    const snap = stabilizer.ingest(hypothesis)
    if (snap) {
      broadcastStabilized(snap)
      if (snap.revision) {
        const persist = prepareStabilizedRevision({ hypothesis, snapshot: snap })
        pendingPersistence = pendingPersistence
          .then(() => persist())
          .catch((err) => console.warn('[transcript-persist] failed to persist revision', err))
        void polisher.polishRevision(snap)
      }
    }
  })

  ipcMain.handle('transcription:start', async (event: IpcMainInvokeEvent, raw?: unknown) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      const parsed = parseConfig(raw)
      const performanceMode =
        parsed?.performanceMode ?? getAppSettings().performanceMode ?? 'balanced'
      const selection = selectTranscriptionLanguageProfile(
        parsed?.spokenLanguage ?? { mode: 'fixed', language: 'en' },
        [
          {
            id: parsed?.profileId ?? 'local-english',
            languages: ['en'],
            autoDetect: false,
            mixedLanguageSets: []
          }
        ]
      )
      if (!selection.ok) {
        throw new Error(
          selection.reason === 'invalid-language'
            ? 'Invalid spoken language for transcription'
            : 'No installed transcription profile supports the selected spoken language'
        )
      }
      await getTranscriptionHost().start({
        ...parsed,
        performanceMode,
        spokenLanguage: selection.spokenLanguage
      })
      const status = getTranscriptionHost().getStatus()
      const policyId =
        parsed?.stabilizationPolicyId ??
        (status.backendId === 'zipformer-en-sherpa' ? 'streaming-direct' : 'local-agreement-2')
      broadcastStabilized(getTranscriptStabilizer().setPolicy(policyId))
      return status
    })(event)
  })

  ipcMain.handle('transcription:stop', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      await getTranscriptionHost().stop()
      broadcastStabilized(getTranscriptStabilizer().reset())
      getLyricTrackingCoordinator().degrade('transcription_stopped')
      return getTranscriptionHost().getStatus()
    })(event)
  })

  ipcMain.handle('transcription:get-status', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getTranscriptionHost().getStatus())(event)
  })

  ipcMain.handle('transcription:get-stabilized', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getTranscriptStabilizer().getSnapshot())(event)
  })

  ipcMain.handle(
    'transcription:update-context',
    async (event: IpcMainInvokeEvent, raw?: unknown) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async () => getTranscriptionHost().updateContext(parseContextLayers(raw)))(
        event
      )
    }
  )

  ipcMain.handle('transcription:get-context', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getTranscriptionHost().getContext())(event)
  })
}
