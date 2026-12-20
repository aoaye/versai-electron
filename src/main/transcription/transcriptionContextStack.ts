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
  private customVocabulary: readonly string[] = []
  private songOverride: { lyricLines: readonly string[]; songTitle?: string } | null = null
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

  private rebuildContext(): TranscriptionContext {
    if (this.songOverride) {
      this.lastContext = buildTranscriptionContext({
        language: this.layers.language ?? 'en',
        mode: 'song',
        session: this.songOverride.songTitle ? [this.songOverride.songTitle] : [],
        current: this.songOverride.lyricLines,
        recent: []
      })
      return this.lastContext
    }
    const language = this.layers.language ?? 'en'
    const bookDisplayNames = this.layers.mode === 'scripture' ? this.listBooks(language) : undefined
    this.lastContext = buildTranscriptionContext(
      { ...this.layers, customVocabulary: this.customVocabulary },
      { bookDisplayNames }
    )
    return this.lastContext
  }

  /** Set persistent user custom hotwords (survives reset and transient layer churn; suppressed in song mode). */
  setCustomVocabulary(terms: readonly string[]): TranscriptionContext {
    this.customVocabulary = [...terms]
    return this.rebuildContext()
  }

  getCustomVocabulary(): readonly string[] {
    return this.customVocabulary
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
    return this.rebuildContext()
  }

  /** Replace ASR vocabulary with the live song's lyrics and suppress Bible-book hotwords. */
  enterSongContext(lyricLines: readonly string[], songTitle?: string): TranscriptionContext {
    this.songOverride = { lyricLines: [...lyricLines], songTitle }
    return this.rebuildContext()
  }

  /** Clear active song override and restore underlying base layers (including Bible hotwords). */
  exitSongContext(): TranscriptionContext {
    this.songOverride = null
    return this.rebuildContext()
  }

  reset(): TranscriptionContext {
    this.layers = emptyTranscriptionContextLayers()
    this.songOverride = null
    return this.rebuildContext()
  }
}
