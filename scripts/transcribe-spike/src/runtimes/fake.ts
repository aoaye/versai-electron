import type { TranscriptionBackend } from '../schema'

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

  constructor(id: string, referenceText: string, delayMs = 0) {
    this.id = id
    this.words = referenceText.split(/\s+/).filter(Boolean)
    this.delayMs = delayMs
  }

  async load(): Promise<void> {
    this.loaded += 1
  }

  loadCount(): number {
    return this.loaded
  }

  async transcribeWindow(pcm: Float32Array, sampleRate: number): Promise<string> {
    if (this.loaded === 0) throw new Error('FakeBackend.load() must be called once before decode')
    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs))
    }
    const seconds = pcm.length / sampleRate
    const wordsToEmit = Math.max(1, Math.min(this.words.length, Math.round(seconds * 2.5)))
    return this.words.slice(0, wordsToEmit).join(' ')
  }

  async stop(): Promise<void> {
    return
  }
}
