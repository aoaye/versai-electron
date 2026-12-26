import type { SherpaModel } from '../ml/inferenceProvider'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import type { SpeakerMemorySuggestionEvent } from '../../shared/liveSuggestions/types'
import { cosineSimilarity } from '../speakerDiarization/clusterCentroidStore'
import type {
  SherpaEmbeddingStream,
  SherpaSpeakerEmbeddingExtractorInstance
} from '../speakerDiarization/sherpaSpeakerDiarizationRunner'
import { rankMemoryScriptures, type SpeakerMemoryIndex } from './speakerMemoryIndex'

export interface SherpaEmbeddingManagerInstance {
  addMulti(obj: { name: string; v: Float32Array[] }): boolean
  search(obj: { v: Float32Array; threshold: number }): string
}

export interface LiveSpeakerTurnMatcherOptions {
  readonly index: SpeakerMemoryIndex
  readonly extractor:
    | SherpaSpeakerEmbeddingExtractorInstance
    | SherpaModel<SherpaSpeakerEmbeddingExtractorInstance>
  readonly manager?: SherpaEmbeddingManagerInstance
  readonly threshold?: number
  readonly minSpeechMs?: number
  readonly cooldownMs?: number
  readonly isSongActive?: () => boolean
  readonly getCurrentPhase?: () => string | null
  readonly scheduleExtract?: <T>(fn: () => Promise<T>) => Promise<T>
  readonly onSuggestion: (event: SpeakerMemorySuggestionEvent) => void
  readonly nowMs?: () => number
}

const DEFAULT_MATCH_THRESHOLD = 0.65
const DEFAULT_MIN_SPEECH_MS = 3_000
const DEFAULT_COOLDOWN_MS = 15_000

/**
 * Lightweight live speaker-turn voiceprint matcher. Buffers up to ~3 s of
 * VAD-gated speech outside active songs, extracts one 3D-Speaker embedding,
 * queries `SpeakerEmbeddingManager.search`, and surfaces a habitual scripture
 * memory suggestion without blocking live ASR.
 */
export class LiveSpeakerTurnMatcher {
  private index: SpeakerMemoryIndex
  private readonly extractor: LiveSpeakerTurnMatcherOptions['extractor']
  private manager: SherpaEmbeddingManagerInstance | null
  private readonly threshold: number
  private readonly minSpeechSamples: number
  private readonly cooldownMs: number
  private readonly isSongActive: () => boolean
  private readonly getCurrentPhase: () => string | null
  private readonly scheduleExtract: <T>(fn: () => Promise<T>) => Promise<T>
  private readonly onSuggestion: (event: SpeakerMemorySuggestionEvent) => void
  private readonly nowMs: () => number

  private inSpeech = false
  private evaluatedThisTurn = false
  private lastEmittedAtMs = -Infinity
  private speechChunks: Int16Array[] = []
  private speechSampleCount = 0

  constructor(options: LiveSpeakerTurnMatcherOptions) {
    this.index = options.index
    this.extractor = options.extractor
    this.threshold = options.threshold ?? DEFAULT_MATCH_THRESHOLD
    this.minSpeechSamples = Math.round(
      ((options.minSpeechMs ?? DEFAULT_MIN_SPEECH_MS) / 1000) * AUDIO_SAMPLE_RATE
    )
    this.cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS
    this.isSongActive = options.isSongActive ?? (() => false)
    this.getCurrentPhase = options.getCurrentPhase ?? (() => null)
    this.scheduleExtract = options.scheduleExtract ?? ((fn) => fn())
    this.onSuggestion = options.onSuggestion
    this.nowMs = options.nowMs ?? (() => Date.now())
    this.manager = options.manager ?? null
  }

  // Read the current index inside scheduled extractions. A retired voice must
  // also disappear from native nearest-neighbour searches on queued audio.
  updateDirectoryProfile(personId: string, displayName: string | null): void {
    const key = 'person:' + personId
    const profile = this.index.profiles.get(key)
    if (!profile) return
    const profiles = new Map(this.index.profiles)
    if (displayName === null) {
      profiles.delete(key)
      // Drop the native cache. The existing cosine fallback uses only survivors.
      this.manager = null
    } else profiles.set(key, { ...profile, speakerLabel: displayName })
    this.index = { ...this.index, profiles }
  }

  onSpeechStart(): void {
    this.inSpeech = true
    this.evaluatedThisTurn = false
    this.speechChunks = []
    this.speechSampleCount = 0
  }

  onSpeechEnd(): void {
    this.inSpeech = false
    this.evaluatedThisTurn = false
    this.speechChunks = []
    this.speechSampleCount = 0
  }

  async pushPcm(pcm16: Int16Array): Promise<SpeakerMemorySuggestionEvent | null> {
    if (!this.inSpeech || this.evaluatedThisTurn || pcm16.length === 0) return null
    if (this.index.profiles.size === 0 || this.isSongActive()) {
      this.speechChunks = []
      this.speechSampleCount = 0
      return null
    }

    this.speechChunks.push(pcm16.slice())
    this.speechSampleCount += pcm16.length
    if (this.speechSampleCount < this.minSpeechSamples) return null

    const now = this.nowMs()
    if (now - this.lastEmittedAtMs < this.cooldownMs) {
      this.evaluatedThisTurn = true
      return null
    }

    this.evaluatedThisTurn = true
    const floatSamples = new Float32Array(this.speechSampleCount)
    let offset = 0
    for (const chunk of this.speechChunks) {
      for (let i = 0; i < chunk.length; i += 1) {
        floatSamples[offset + i] = (chunk[i] ?? 0) / 32768
      }
      offset += chunk.length
    }
    this.speechChunks = []
    this.speechSampleCount = 0

    return this.scheduleExtract(async () => {
      if (!this.index.profiles.size || this.isSongActive()) return null

      const embed = (extractor: SherpaSpeakerEmbeddingExtractorInstance): Float32Array | null => {
        const stream: SherpaEmbeddingStream = extractor.createStream()
        stream.acceptWaveform({ sampleRate: AUDIO_SAMPLE_RATE, samples: floatSamples })
        stream.inputFinished()
        return extractor.isReady(stream) ? extractor.compute(stream, false) : null
      }
      const queryVec = 'run' in this.extractor ? this.extractor.run(embed) : embed(this.extractor)
      if (!queryVec?.length) return null

      let matchedKey = ''
      let bestSimilarity = 0

      if (this.manager) {
        matchedKey = this.manager.search({ v: queryVec, threshold: this.threshold })
      }
      if (matchedKey) {
        const profile = this.index.profiles.get(matchedKey)
        if (profile) {
          for (const centroid of profile.centroids) {
            bestSimilarity = Math.max(bestSimilarity, cosineSimilarity(queryVec, centroid))
          }
        }
      } else if (!this.manager) {
        for (const profile of this.index.profiles.values()) {
          for (const centroid of profile.centroids) {
            const sim = cosineSimilarity(queryVec, centroid)
            if (sim >= this.threshold && sim > bestSimilarity) {
              bestSimilarity = sim
              matchedKey = profile.speakerKey
            }
          }
        }
      }

      if (!matchedKey) return null
      const profile = this.index.profiles.get(matchedKey)
      if (!profile) return null

      const currentPhase = this.getCurrentPhase()
      const [top] = rankMemoryScriptures({
        index: this.index,
        speakerKey: matchedKey,
        currentPhase,
        maxResults: 1
      })
      if (!top) return null

      this.lastEmittedAtMs = this.nowMs()
      const event: SpeakerMemorySuggestionEvent = {
        canonicalVerseId: top.canonicalVerseId,
        spanEndVerseId: top.spanEndVerseId,
        referenceLabel: top.referenceLabel,
        speakerLabel: profile.speakerLabel,
        phaseLabel: top.phaseKey ?? currentPhase,
        priorServiceCount: top.priorServiceCount,
        similarity: Math.round(Math.max(bestSimilarity, this.threshold) * 100) / 100
      }
      this.onSuggestion(event)
      return event
    })
  }
}
