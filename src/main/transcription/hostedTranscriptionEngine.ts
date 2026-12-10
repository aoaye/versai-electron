import type {
  TranscriptionAudioFrameTiming,
  TranscriptionConfig,
  TranscriptionEngine,
  TranscriptionHypothesis
} from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'

/** One authenticated stream. Its owner supplies the transport and consent check. */
export interface HostedTranscriptionStream {
  sendAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void
  updateContext?(context: TranscriptionContext): void
  close(): void
}

export type OpenHostedTranscriptionStream = (input: {
  config: TranscriptionConfig
  signal: AbortSignal
  onHypothesis: (event: TranscriptionHypothesis) => void
  onDisconnect: (message: string) => void
}) => Promise<HostedTranscriptionStream>

/** Adapts a hosted session to the same host interface as on-device recognition. */
export class HostedTranscriptionEngine implements TranscriptionEngine {
  readonly audioInput = 'continuous'
  private readonly listeners = new Set<(event: TranscriptionHypothesis) => void>()
  private stream?: HostedTranscriptionStream
  private session?: AbortController

  constructor(
    readonly id: string,
    readonly capabilities: TranscriptionEngine['capabilities'],
    private readonly open: OpenHostedTranscriptionStream,
    private readonly onDisconnect: (message: string) => void
  ) {}

  async start(config: TranscriptionConfig): Promise<void> {
    this.closeSession()
    const session = new AbortController()
    this.session = session
    try {
      const stream = await this.open({
        config,
        signal: session.signal,
        onHypothesis: (event) => {
          if (session.signal.aborted || !this.stream) return
          if (
            !event.utteranceId ||
            !Number.isSafeInteger(event.revision) ||
            (event.revision ?? 0) < 1
          )
            return
          for (const listener of this.listeners) listener({ ...event, backendId: this.id })
        },
        onDisconnect: (message) => {
          if (session.signal.aborted) return
          this.closeSession()
          this.onDisconnect(message)
        }
      })
      if (session.signal.aborted) {
        stream.close()
        throw new Error('Hosted transcription connection closed during startup')
      }
      this.stream = stream
    } catch (error) {
      if (this.session === session) this.closeSession()
      throw error
    }
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    try {
      this.stream?.sendAudio(pcm, timing)
    } catch (error) {
      this.closeSession()
      this.onDisconnect(error instanceof Error ? error.message : String(error))
    }
  }

  async updateContext(context: TranscriptionContext): Promise<void> {
    this.stream?.updateContext?.(context)
  }

  onHypothesis(callback: (event: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(callback)
    return () => this.listeners.delete(callback)
  }

  async stop(): Promise<void> {
    this.closeSession()
  }

  private closeSession(): void {
    const session = this.session
    this.session = undefined
    const stream = this.stream
    this.stream = undefined
    session?.abort()
    stream?.close()
  }
}
