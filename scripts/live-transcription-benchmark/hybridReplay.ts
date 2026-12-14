import { setTimeout as delay } from 'node:timers/promises'
import {
  SherpaZipformerEngine,
  type SherpaZipformerEngineOptions
} from '../../src/main/transcription/sherpaZipformerEngine'
import { cleanDisplayTranscriptWords } from '../../src/main/transcription/nonWordGuard'
import { reconcileDualPassText } from '../../src/main/transcription/whisperSecondPassFinalizer'
import { AUDIO_SAMPLE_RATE } from '../../src/shared/audioCapture'
import {
  defaultTranscriptionConfig,
  type TranscriptionAudioFrameTiming,
  type TranscriptionEngine,
  type TranscriptionHypothesis
} from '../../src/shared/transcription'

type Outcome = 'refined' | 'first-pass' | 'deadline' | 'busy' | 'error' | 'unavailable'

export class HybridReplayEngine implements TranscriptionEngine {
  readonly id = 'zipformer-sidecar-hybrid'
  readonly capabilities = { languages: ['en'], contextPrompt: true }
  private readonly zipformer: SherpaZipformerEngine
  private readonly listeners = new Set<(event: TranscriptionHypothesis) => void>()
  private audio?: { samples: Float32Array; protectedTerms: ReadonlySet<string> }
  private decoderWork?: Promise<string>
  private commitWork: Promise<void> = Promise.resolve()
  private generation = 0
  private queuedCommits = 0
  private readonly outcomes: Outcome[] = []
  private readonly decodeTimes: number[] = []
  private readonly errors: string[] = []

  constructor(
    private readonly transcribe: (pcm: Float32Array) => Promise<string>,
    private readonly deadlineMs: number,
    options: Pick<SherpaZipformerEngineOptions, 'hotwordsDir'>
  ) {
    this.zipformer = new SherpaZipformerEngine({
      ...options,
      onFinalizationAudio: (samples, protectedTerms) => {
        this.audio = { samples, protectedTerms }
      }
    })
    this.zipformer.onHypothesis((event) => {
      if (event.kind === 'partial') this.publish(event)
      else this.refine(event)
    })
  }

  async start(): Promise<void> {
    await this.zipformer.start(
      defaultTranscriptionConfig({ performanceMode: 'basic', disableSecondPass: true })
    )
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    this.audio = undefined
    this.zipformer.pushAudio(pcm, timing)
  }

  notifySpeechEnd(): void {
    this.audio = undefined
    this.zipformer.notifySpeechEnd()
  }

  resetBuffer(): void {
    this.generation++
    this.audio = undefined
    this.outcomes.length = 0
    this.decodeTimes.length = 0
    this.errors.length = 0
    this.zipformer.resetBuffer()
  }

  onHypothesis(listener: (event: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async stop(): Promise<void> {
    this.resetBuffer()
    await this.zipformer.stop()
  }

  hasPendingDecode(): boolean {
    return this.queuedCommits > 0 || this.decoderWork !== undefined
  }

  async flush(): Promise<void> {
    await this.commitWork
    await this.decoderWork
  }

  getStats(): { outcomes: Outcome[]; decodeMs: number[]; errors: string[] } {
    return {
      outcomes: [...this.outcomes],
      decodeMs: [...this.decodeTimes],
      errors: [...this.errors]
    }
  }

  private publish(event: TranscriptionHypothesis): void {
    for (const listener of this.listeners) listener(event)
  }

  private refine(event: TranscriptionHypothesis): void {
    const generation = this.generation
    const audio = this.audio
    this.audio = undefined
    const refinement = this.tryRefinement(event, audio)
    this.queuedCommits++
    this.commitWork = this.commitWork
      .then(async () => {
        const { text, outcome } = await refinement
        if (generation !== this.generation) return
        this.outcomes.push(outcome)
        this.publish({ ...event, text, wallTimeMs: Date.now() })
      })
      .finally(() => {
        this.queuedCommits--
      })
  }

  private async tryRefinement(
    event: TranscriptionHypothesis,
    audio: HybridReplayEngine['audio']
  ): Promise<{ text: string; outcome: Outcome }> {
    if (!audio) return { text: event.text, outcome: 'unavailable' }
    if (this.decoderWork) return { text: event.text, outcome: 'busy' }
    const generation = this.generation
    const started = performance.now()
    const work = Promise.resolve()
      .then(() => this.transcribe(audio.samples))
      .catch((error: unknown) => {
        if (generation === this.generation) {
          this.errors.push(error instanceof Error ? error.message : String(error))
        }
        return undefined
      })
      .finally(() => {
        this.decoderWork = undefined
        if (generation === this.generation) this.decodeTimes.push(performance.now() - started)
      })
    // Keep a timed-out decoder busy until it actually returns.
    this.decoderWork = work.then((result) => result ?? '')
    const timer = new AbortController()
    try {
      const deadline = this.deadlineMs
        ? delay(this.deadlineMs, null, { signal: timer.signal })
        : new Promise<never>(() => {})
      const decoded = await Promise.race([work, deadline])
      if (decoded === null) return { text: event.text, outcome: 'deadline' }
      if (decoded === undefined) return { text: event.text, outcome: 'error' }
      const result = reconcileDualPassText(event.text, decoded, audio.protectedTerms, {
        durationMs: (1000 * audio.samples.length) / AUDIO_SAMPLE_RATE
      })
      const text = cleanDisplayTranscriptWords(result.text, audio.protectedTerms)
      return result.fromSecondPass && text
        ? { text, outcome: 'refined' }
        : { text: event.text, outcome: 'first-pass' }
    } finally {
      timer.abort()
    }
  }
}
