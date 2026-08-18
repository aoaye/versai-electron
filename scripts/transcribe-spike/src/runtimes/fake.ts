import type { TranscriptionBackend } from '../schema'
import { tokenize } from '../wer'

export interface FakeBackendOptions {
  delayMs?: number
  /** Drop these tokens unless the context prompt contains them. */
  dropUnlessContext?: string[]
}

/**
 * Persistent fake engine: maps audio progress onto a known transcript.
 * Used for CI and for policy/queue measurement when models are absent.
 * Never reloads per utterance.
 */
export class FakeBackend implements TranscriptionBackend {
  readonly id: string
  private loaded = 0
  private readonly words: string[]
  private readonly delayMs: number
  private readonly dropUnlessContext: string[]

  constructor(
    id: string,
    referenceText: string,
    delayMsOrOptions: number | FakeBackendOptions = 0
  ) {
    this.id = id
    this.words = referenceText.split(/\s+/).filter(Boolean)
    if (typeof delayMsOrOptions === 'number') {
      this.delayMs = delayMsOrOptions
      this.dropUnlessContext = []
    } else {
      this.delayMs = delayMsOrOptions.delayMs ?? 0
      this.dropUnlessContext = delayMsOrOptions.dropUnlessContext ?? []
    }
  }

  async load(): Promise<void> {
    this.loaded += 1
  }

  loadCount(): number {
    return this.loaded
  }

  async transcribeWindow(
    pcm: Float32Array,
    sampleRate: number,
    contextPrompt?: string
  ): Promise<string> {
    if (this.loaded === 0) throw new Error('FakeBackend.load() must be called once before decode')
    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs))
    }
    const seconds = pcm.length / sampleRate
    const wordsToEmit = Math.max(1, Math.min(this.words.length, Math.round(seconds * 2.5)))
    const contextTok = new Set(tokenize(contextPrompt ?? ''))
    const drop = new Set(this.dropUnlessContext.map((t) => t.toLowerCase()))
    const spoken = this.words.slice(0, wordsToEmit).filter((word) => {
      if (!drop.has(word.toLowerCase())) return true
      return contextTok.has(word.toLowerCase())
    })
    const extras =
      contextPrompt && contextTok.size > 0
        ? [...contextTok].filter((t) => !this.words.some((w) => w.toLowerCase() === t))
        : []
    return [...spoken, ...extras].join(' ')
  }

  async stop(): Promise<void> {
    return
  }
}
