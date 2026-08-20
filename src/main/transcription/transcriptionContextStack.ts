import { listBookDisplayNames } from '../../db/repositories/bookAliasRepository'
import {
  buildTranscriptionContext,
  emptyTranscriptionContextLayers,
  type TranscriptionContext,
  type TranscriptionContextLayers
} from '../../shared/transcriptionContext'

export type BookDisplayNamesFn = (languageTag?: string) => string[]

/**
 * Holds layered ASR context and builds the provider-independent payload (VRS-140).
 * Does not start/stop the engine.
 */
export class TranscriptionContextStack {
  private layers: TranscriptionContextLayers = emptyTranscriptionContextLayers()
  private lastContext: TranscriptionContext = buildTranscriptionContext(this.layers)
  private readonly listBooks: BookDisplayNamesFn

  constructor(options?: { listBookDisplayNames?: BookDisplayNamesFn }) {
    this.listBooks = options?.listBookDisplayNames ?? listBookDisplayNames
  }

  getLayers(): TranscriptionContextLayers {
    return this.layers
  }

  getContext(): TranscriptionContext {
    return this.lastContext
  }

  /** Patch layers and rebuild. Does not restart transcription. */
  applyLayers(patch: TranscriptionContextLayers): TranscriptionContext {
    this.layers = {
      language: patch.language ?? this.layers.language,
      mode: patch.mode ?? this.layers.mode,
      global: patch.global !== undefined ? patch.global : this.layers.global,
      session: patch.session !== undefined ? patch.session : this.layers.session,
      current: patch.current !== undefined ? patch.current : this.layers.current,
      recent: patch.recent !== undefined ? patch.recent : this.layers.recent
    }
    const language = this.layers.language ?? 'en'
    const bookDisplayNames = this.layers.mode === 'scripture' ? this.listBooks(language) : undefined
    this.lastContext = buildTranscriptionContext(this.layers, { bookDisplayNames })
    return this.lastContext
  }

  reset(): TranscriptionContext {
    this.layers = emptyTranscriptionContextLayers()
    this.lastContext = buildTranscriptionContext(this.layers)
    return this.lastContext
  }
}
