import { ASR_PACKS, isAsrPackId, type AsrPackId } from '../../../shared/transcription/modelPacks'
import {
  DEFAULT_SPOKEN_LANGUAGE,
  ZIPFORMER_EN_BACKEND_ID,
  liveTranscriptionProfile,
  normalizePerformanceMode,
  normalizeSpokenLanguage,
  resolveTranscriptionStart,
  type SystemPerformanceMode
} from '../../../shared/transcription'
import {
  asrPackDirectory,
  installAsrPack,
  listAsrPacks,
  removeAsrPack,
  resolveAsrPackRoot
} from '../../transcription/packInstaller'
import { operatorFrame } from '../operatorFrame'
import { app, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { getVadPipeline } from '../../audio/vadPipeline'
import { precedingSpeechGapMs } from '../../../shared/liveSuggestions/speechGap'
import { getMainWindow } from '../../windowManager'
import { wrapHandler } from '../wrapHandler'
import { selectTranscriptionLanguageProfile } from '../../../shared/transcription/languagePolicy'
import type { TranscriptionConfig, TranscriptionHypothesis } from '../../../shared/transcription'
import type { TranscriptionContextLayers } from '../../../shared/transcriptionContext'
import type { StabilizedTranscriptSnapshot } from '../../../shared/transcriptStabilization'
import {
  customHotwordCanonicals,
  parseCustomHotwords
} from '../../../shared/transcription/customHotwords'
import {
  applyHypothesisHotwordCorrection,
  getHotwordCorrector
} from '../../transcription/hotwordCorrector'
import { getTranscriptionHost } from '../../transcription/transcriptionHost'
import { hasTranscriptionBackend } from '../../transcription/backends'
import { getTranscriptStabilizer } from '../../transcription/transcriptStabilizer'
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
    performanceMode: z
      .enum(['basic', 'standard', 'high', 'ultra', 'quality', 'balanced', 'low-power'])
      .optional(),
    spokenLanguage: z
      .discriminatedUnion('mode', [
        z.object({ mode: z.literal('fixed'), language: z.string().max(80) }),
        z.object({ mode: z.literal('auto') }),
        z.object({ mode: z.literal('mixed'), languages: z.array(z.string().max(80)).max(8) })
      ])
      .optional()
  })
  .optional()

function parseConfig(raw: unknown):
  | (Partial<Omit<TranscriptionConfig, 'performanceMode'>> & {
      performanceMode?: SystemPerformanceMode | 'quality' | 'balanced' | 'low-power'
    })
  | undefined {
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

export function registerTranscriptionHandlers(): void {
  const host = getTranscriptionHost()
  const stabilizer = getTranscriptStabilizer()
  const hotwordCorrector = getHotwordCorrector()
  const initialHotwords = parseCustomHotwords(getAppSettings().customHotwords ?? '')
  hotwordCorrector.setEntries(initialHotwords.entries)
  void host
    .setCustomVocabulary(customHotwordCanonicals(initialHotwords.entries))
    .catch((err) => console.warn('[transcription] failed to hydrate custom hotwords', err))
  host.onCapturePaused(() => broadcastStabilized(stabilizer.getSnapshot()))
  host.onStatus((status) => {
    const main = getMainWindow()
    if (main && !main.isDestroyed()) main.webContents.send('transcription:status', status)
  })
  let pendingPersistence = Promise.resolve()
  host.onHypothesis((rawHypothesis) => {
    const edges = getVadPipeline().getSnapshot().recentEvents
    const gapMs = precedingSpeechGapMs(edges, rawHypothesis.windowStartMs)
    const corrected = applyHypothesisHotwordCorrection(
      rawHypothesis,
      host.getContext().mode === 'song',
      hotwordCorrector
    )
    const hypothesis =
      gapMs !== undefined ? { ...corrected, precedingSpeechGapMs: gapMs } : corrected
    broadcastHypothesis(hypothesis)
    const snap = stabilizer.ingest(hypothesis, gapMs)
    if (snap) {
      broadcastStabilized(snap)
      if (snap.revision) {
        const persist = prepareStabilizedRevision({ hypothesis, snapshot: snap })
        pendingPersistence = pendingPersistence
          .then(() => persist())
          .catch((err) => console.warn('[transcript-persist] failed to persist revision', err))
      }
    }
  })

  const packRoot = (): string => resolveAsrPackRoot(app.getPath('userData'))
  ipcMain.handle('transcription:list-packs', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => listAsrPacks(packRoot()))(event)
  })
  ipcMain.handle('transcription:install-pack', async (event: IpcMainInvokeEvent, id: unknown) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      if (!isAsrPackId(id)) throw new Error('Unknown transcription pack')
      await installAsrPack(packRoot(), id)
      return listAsrPacks(packRoot())
    })(event)
  })
  ipcMain.handle('transcription:remove-pack', async (event: IpcMainInvokeEvent, id: unknown) => {
    if (!operatorFrame(event)) return unauthorized()
    return wrapHandler(async () => {
      if (!isAsrPackId(id)) throw new Error('Unknown transcription pack')
      const { phase } = host.getStatus()
      if (phase === 'running' || phase === 'loading') {
        throw new Error('Stop live transcription before removing a transcription model.')
      }
      await removeAsrPack(packRoot(), id)
      return listAsrPacks(packRoot())
    })(event)
  })

  let startGeneration = 0
  ipcMain.handle('transcription:start', async (event: IpcMainInvokeEvent, raw?: unknown) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      const parsed = parseConfig(raw)
      const generation = ++startGeneration
      const appSettings =
        parsed?.performanceMode === undefined || parsed?.spokenLanguage === undefined
          ? getAppSettings()
          : undefined
      const performanceMode = normalizePerformanceMode(
        parsed?.performanceMode ?? appSettings?.performanceMode,
        'basic'
      )
      const spokenLanguage = normalizeSpokenLanguage(
        parsed?.spokenLanguage ?? appSettings?.spokenLanguage ?? DEFAULT_SPOKEN_LANGUAGE
      )
      const requested = parsed?.backendId
      const isExplicitBackend = Boolean(requested && requested !== ZIPFORMER_EN_BACKEND_ID)
      const needsPackCheck =
        isExplicitBackend || performanceMode !== 'basic' || spokenLanguage.mode !== 'fixed'
      const installedPacks = needsPackCheck ? await listAsrPacks(packRoot()) : []
      if (generation !== startGeneration) return host.getStatus()
      const installedSet = new Set<AsrPackId>(
        installedPacks.filter((entry) => entry.installed).map((entry) => entry.id)
      )

      if (isExplicitBackend) {
        const packId = isAsrPackId(requested) ? requested : undefined
        if (!packId && requested && !hasTranscriptionBackend(requested)) {
          throw new Error(`Unknown transcription backend: ${requested}`)
        }
        if (packId && !installedSet.has(packId)) {
          throw new Error(
            'Download this transcription pack in Settings → Audio before starting capture.'
          )
        }
        const pack = packId && ASR_PACKS[packId]
        const selection = selectTranscriptionLanguageProfile(
          parsed?.spokenLanguage ?? pack?.language ?? DEFAULT_SPOKEN_LANGUAGE,
          [
            pack?.capability ?? {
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
        const secondPassPackDirectory =
          packId === 'nemotron-en' && installedSet.has('parakeet-tdt-en')
            ? asrPackDirectory(packRoot(), 'parakeet-tdt-en')
            : undefined
        await host.start({
          ...parsed,
          ...(packId
            ? {
                ...liveTranscriptionProfile(packId),
                packDirectory: asrPackDirectory(packRoot(), packId),
                ...(secondPassPackDirectory ? { secondPassPackDirectory } : {})
              }
            : {}),
          performanceMode,
          spokenLanguage: selection.spokenLanguage
        })
        const status = host.getStatus()
        if (generation !== startGeneration) return status
        const policyId =
          (pack ? 'streaming-direct' : parsed?.stabilizationPolicyId) ??
          (status.backendId === ZIPFORMER_EN_BACKEND_ID ? 'streaming-direct' : 'local-agreement-2')
        broadcastStabilized(getTranscriptStabilizer().setPolicy(policyId))
        return status
      }

      const route = resolveTranscriptionStart(performanceMode, spokenLanguage, installedSet)
      if (!route.ok) {
        throw new Error(route.errorMessage)
      }
      const { effectiveBackend, packId, secondPassPackId } = route.value
      await host.start({
        ...parsed,
        ...liveTranscriptionProfile(effectiveBackend),
        ...(parsed?.windowMs !== undefined ? { windowMs: parsed.windowMs } : {}),
        ...(packId ? { packDirectory: asrPackDirectory(packRoot(), packId) } : {}),
        ...(secondPassPackId
          ? { secondPassPackDirectory: asrPackDirectory(packRoot(), secondPassPackId) }
          : {}),
        performanceMode,
        spokenLanguage: route.value.spokenLanguage
      })
      const status = host.getStatus()
      if (generation !== startGeneration) return status
      const policyId =
        packId || status.backendId === ZIPFORMER_EN_BACKEND_ID
          ? 'streaming-direct'
          : (parsed?.stabilizationPolicyId ?? 'local-agreement-2')
      broadcastStabilized(getTranscriptStabilizer().setPolicy(policyId))
      return status
    })(event)
  })

  ipcMain.handle('transcription:stop', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      const generation = ++startGeneration
      await host.stop()
      if (generation !== startGeneration) return host.getStatus()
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
