import type { SherpaSpeakerEmbeddingExtractorInstance } from '../speakerDiarization/sherpaSpeakerDiarizationRunner'
import { createSherpaModel } from '../ml/inferenceProvider'
import type { SpeakerMemorySuggestionEvent } from '../../shared/liveSuggestions/types'
import { getVadPipeline } from '../audio/vadPipeline'
import { isLiveSongActive } from '../lyricTracking/lyricTrackingHost'
import { parseScriptureReferenceQuery } from '../referenceParserService'
import { resolveDiarizationModelPaths } from '../speakerDiarization/sherpaSpeakerDiarizationRunner'
import { scheduleMl } from '../transcription/mlSerialize'
import { getMainWindow } from '../windowManager'
import {
  LiveSpeakerTurnMatcher,
  type SherpaEmbeddingManagerInstance
} from './liveSpeakerTurnMatcher'
import { buildSpeakerMemoryIndex } from './speakerMemoryIndex'

let activeMatcher: LiveSpeakerTurnMatcher | null = null
export function updateSpeakerMemoryPerson(id: string, label: string | null): void {
  activeMatcher?.updateDirectoryProfile(id, label)
}

let activeUnsubEvent: (() => void) | null = null
let activeUnsubPcm: (() => void) | null = null

function broadcastMemorySuggestion(event: SpeakerMemorySuggestionEvent): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed() && typeof main.webContents?.send === 'function') {
    main.webContents.send('speakerMemory:suggestion', event)
  }
}

/**
 * Installs the lightweight speaker-turn memory bridge onto `VadPipeline`.
 * No-ops gracefully when local 3D-Speaker ONNX weights or recurring speaker
 * memory profiles are absent, and never blocks live ASR.
 */
export function installSpeakerMemoryBridge(): void {
  if (activeUnsubEvent || activeUnsubPcm) return

  const models = resolveDiarizationModelPaths()
  if (!models) return

  let matcher: LiveSpeakerTurnMatcher | null = null
  try {
    const index = buildSpeakerMemoryIndex({
      resolveCanonicalIds: (label) => {
        const parsed = parseScriptureReferenceQuery(label, 'en', 'auto')
        return parsed.ok ? parsed.value.canonicalIds : []
      }
    })
    if (index.profiles.size === 0) return

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpa = require('sherpa-onnx-node') as {
      SpeakerEmbeddingExtractor?: new (
        config: Record<string, unknown>
      ) => SherpaSpeakerEmbeddingExtractorInstance
      SpeakerEmbeddingManager?: new (dim: number) => SherpaEmbeddingManagerInstance
    }
    const { SpeakerEmbeddingExtractor } = sherpa
    if (!SpeakerEmbeddingExtractor) return

    const extractor = createSherpaModel(
      'Live speaker embeddings · 3D-Speaker',
      (provider) =>
        new SpeakerEmbeddingExtractor({
          model: models.embeddingModel,
          numThreads: 1,
          provider,
          debug: 0
        })
    )

    let manager: SherpaEmbeddingManagerInstance | undefined
    const dimension = extractor.current.dim
    if (sherpa.SpeakerEmbeddingManager && dimension && dimension > 0) {
      const m = new sherpa.SpeakerEmbeddingManager(dimension)
      for (const profile of index.profiles.values()) {
        const sameDim = profile.centroids.filter((c) => c.length === dimension)
        if (sameDim.length > 0) {
          m.addMulti({ name: profile.speakerKey, v: sameDim })
        }
      }
      manager = m
    }

    matcher = new LiveSpeakerTurnMatcher({
      index,
      extractor,
      manager,
      isSongActive: isLiveSongActive,
      scheduleExtract: (fn) => scheduleMl({ class: 'embedding' }, fn),
      onSuggestion: broadcastMemorySuggestion
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[speakerMemory] Live speaker memory disabled (${msg})`)
    return
  }

  activeMatcher = matcher
  const vad = getVadPipeline()
  activeUnsubEvent = vad.subscribeEvents((event) => {
    if (event.type === 'speechStart') matcher?.onSpeechStart()
    else if (event.type === 'speechEnd') matcher?.onSpeechEnd()
  })
  activeUnsubPcm = vad.subscribePcm((pcm16) => {
    void matcher?.pushPcm(pcm16).catch(() => undefined)
  })
}

export function resetSpeakerMemoryBridgeForTests(): void {
  activeMatcher = null
  activeUnsubEvent?.()
  activeUnsubPcm?.()
  activeUnsubEvent = null
  activeUnsubPcm = null
}
