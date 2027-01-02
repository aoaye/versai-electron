import type { LlamaCompletion } from 'node-llama-cpp'
import { CLEANUP_MODEL_ID } from '../modelManifest'
import { recordInference } from '../../ml/inferenceDiagnostics'
import { existsSync } from 'node:fs'
import type {
  LyricFormattingProposal,
  LyricSectionType
} from '../../../shared/structuredGeneration/tasks/lyricFormatting'
import { getTaskJsonSchema } from '../../../shared/structuredGeneration/taskJsonSchemas'
import { StructuredGenerationError } from '../../../shared/structuredGeneration/errors'
import type {
  StructuredGenerationRuntimeAdapter,
  StructuredGenerationRuntimeRequest
} from './types'

export interface LlamaCppGrammarLike {
  readonly [key: string]: unknown
}

export interface LlamaCppSessionLike {
  prompt: (
    prompt: string,
    options?: {
      grammar?: LlamaCppGrammarLike
      signal?: AbortSignal
      stopOnAbortSignal?: boolean
      maxTokens?: number
      temperature?: number
    }
  ) => Promise<string>
  dispose?: (options?: { disposeSequence?: boolean }) => void
}

export interface LlamaCppSequenceLike {
  disposed?: boolean
  dispose?: () => void | Promise<void>
}

export interface LlamaCppContextLike {
  getSequence: () => LlamaCppSequenceLike | unknown
  dispose: () => Promise<void>
}

export interface LlamaCppModelLike {
  readonly gpuLayers?: number
  createContext: (options?: { contextSize?: number }) => Promise<LlamaCppContextLike>
  dispose: () => Promise<void>
}

export interface LlamaCppInstanceLike {
  readonly gpu?: string | false
  loadModel: (options: { modelPath: string }) => Promise<LlamaCppModelLike>
  createGrammarForJsonSchema: (schema: unknown) => Promise<LlamaCppGrammarLike>
  dispose?: () => Promise<void>
}

export interface LlamaCppModuleLike {
  getLlama: (options: { gpu: 'auto' | false }) => Promise<LlamaCppInstanceLike>
  LlamaCompletion?: new (options: {
    contextSequence: unknown
  }) => Pick<LlamaCompletion, 'generateCompletion' | 'dispose'>
  LlamaChatSession: new (options: {
    contextSequence: unknown
    systemPrompt?: string
  }) => LlamaCppSessionLike
}

export interface LlamaCppRuntimeOptions {
  modelId: string
  modelPath: string
  runtimeVersion?: string
  loadModule?: () => Promise<LlamaCppModuleLike>
}

async function defaultLoadLlamaModule(): Promise<LlamaCppModuleLike> {
  return (await import('node-llama-cpp')) as unknown as LlamaCppModuleLike
}

export class LlamaCppStructuredGenerationRuntime implements StructuredGenerationRuntimeAdapter {
  readonly id: string
  readonly runtimeVersion: string
  private readonly cleanupOnly: boolean
  private readonly modelPath: string
  private readonly loadModule: () => Promise<LlamaCppModuleLike>

  private module: LlamaCppModuleLike | null = null
  private llama: LlamaCppInstanceLike | null = null
  private model: LlamaCppModelLike | null = null
  private context: LlamaCppContextLike | null = null
  private activeAbortController: AbortController | null = null
  private generateQueue: Promise<void> = Promise.resolve()

  constructor(options: LlamaCppRuntimeOptions) {
    this.id = `llama-cpp-gguf:${options.modelId}`
    this.runtimeVersion = options.runtimeVersion ?? 'node-llama-cpp-3.x'
    this.cleanupOnly = options.modelId === CLEANUP_MODEL_ID
    this.modelPath = options.modelPath
    this.loadModule = options.loadModule ?? defaultLoadLlamaModule
  }

  async load(): Promise<void> {
    if (this.context && this.model && this.llama) return
    if (!this.modelPath || !existsSync(this.modelPath)) {
      throw new StructuredGenerationError(
        'MODEL_NOT_ACTIVE',
        `GGUF model file not found at ${this.modelPath || '<empty>'}`
      )
    }

    const mod = await this.loadModule()
    await this.initialize(mod, 'auto')
  }

  private async initialize(
    mod: LlamaCppModuleLike,
    gpu: 'auto' | false,
    fallback?: string
  ): Promise<void> {
    const started = performance.now()
    let llama: LlamaCppInstanceLike | undefined
    let model: LlamaCppModelLike | undefined
    try {
      llama = await mod.getLlama({ gpu })
      model = await llama.loadModel({ modelPath: this.modelPath })
      const context = await model.createContext({ contextSize: 4096 })
      this.module = mod
      this.llama = llama
      this.model = model
      this.context = context
      const layers = model.gpuLayers ?? 0
      recordInference(
        this.id,
        layers && llama.gpu ? `${llama.gpu} · ${layers} layers` : 'CPU',
        true,
        started,
        fallback
      )
    } catch (error) {
      await model?.dispose().catch(() => {})
      await llama?.dispose?.().catch(() => {})
      if (gpu === false || llama?.gpu === false) throw error
      console.warn('[generation] GPU initialization failed. Retrying the same GGUF on CPU.', error)
      await this.initialize(mod, false, error instanceof Error ? error.message : String(error))
    }
  }

  async warm(): Promise<void> {
    if (!this.context || !this.model || !this.llama) {
      await this.load()
    }
  }

  async generate(request: StructuredGenerationRuntimeRequest): Promise<string> {
    if (this.cleanupOnly !== (request.taskId === 'transcript-display-polish')) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'Transcript cleanup requires its dedicated model and task'
      )
    }
    const previous = this.generateQueue
    let releaseQueue!: () => void
    this.generateQueue = new Promise<void>((resolve) => {
      releaseQueue = resolve
    })
    try {
      await previous
      if (request.signal?.aborted) {
        throw new StructuredGenerationError('CANCELLED', 'Run cancelled')
      }
      return await this.runSerializedGenerate(request)
    } finally {
      releaseQueue()
    }
  }

  private async runSerializedGenerate(
    request: StructuredGenerationRuntimeRequest
  ): Promise<string> {
    if (!this.context || !this.llama || !this.module) {
      await this.load()
    }
    const controller = new AbortController()
    this.activeAbortController = controller

    const onExternalAbort = (): void => {
      controller.abort(request.signal?.reason)
    }
    if (request.signal) {
      if (request.signal.aborted) {
        this.activeAbortController = null
        throw new StructuredGenerationError('CANCELLED', 'Run cancelled')
      }
      request.signal.addEventListener('abort', onExternalAbort, { once: true })
    }

    const timeout = setTimeout(() => {
      controller.abort(new StructuredGenerationError('TIMEOUT', 'Structured generation timed out'))
    }, request.timeoutMs)

    try {
      try {
        return await this.prompt(request, controller.signal)
      } catch (error) {
        controller.signal.throwIfAborted()
        const mod = this.module
        if (!mod || !this.llama?.gpu || !isGpuExecutionError(error)) throw error
        console.warn('[generation] GPU execution failed. Retrying the same GGUF on CPU.', error)
        await this.release()
        controller.signal.throwIfAborted()
        await this.initialize(mod, false, error instanceof Error ? error.message : String(error))
        controller.signal.throwIfAborted()
        return await this.prompt(request, controller.signal)
      }
    } catch (error) {
      if (controller.signal.aborted) {
        const reason = controller.signal.reason
        if (reason instanceof StructuredGenerationError) throw reason
        throw new StructuredGenerationError('CANCELLED', 'Structured generation aborted')
      }
      throw error
    } finally {
      clearTimeout(timeout)
      request.signal?.removeEventListener('abort', onExternalAbort)
      if (this.activeAbortController === controller) {
        this.activeAbortController = null
      }
    }
  }

  private async prompt(
    request: StructuredGenerationRuntimeRequest,
    signal: AbortSignal
  ): Promise<string> {
    const llama = this.llama
    const context = this.context
    const mod = this.module
    if (!llama || !context || !mod) {
      throw new StructuredGenerationError('MODEL_NOT_ACTIVE', 'GGUF runtime failed to initialize')
    }
    const disposeSequenceSafely = async (seq: unknown): Promise<void> => {
      const candidate = seq as LlamaCppSequenceLike | null | undefined
      if (!candidate || candidate.disposed || typeof candidate.dispose !== 'function') return
      try {
        await candidate.dispose()
      } catch {
        // Ignore if already disposed
      }
    }
    if (this.cleanupOnly) {
      if (!mod.LlamaCompletion) {
        throw new StructuredGenerationError(
          'RUNTIME_UNAVAILABLE',
          'Plain text completion unavailable'
        )
      }
      const text = request.prompt.user.replace(/\s+/gu, ' ').trim()
      if (!text) throw new StructuredGenerationError('INVALID_INPUT', 'Empty transcript chunk')
      const sequence = context.getSequence()
      const hasAsyncSeqDispose =
        typeof (sequence as LlamaCppSequenceLike | null)?.dispose === 'function'
      let completion: Pick<LlamaCompletion, 'generateCompletion' | 'dispose'> | undefined
      try {
        completion = new mod.LlamaCompletion({ contextSequence: sequence })
        const raw = await completion.generateCompletion(`text: ${text}\nout:`, {
          signal,
          maxTokens: request.maxOutputTokens ?? 256,
          temperature: 0,
          repeatPenalty: { penalty: 1.1 }
        })
        signal.throwIfAborted()
        return raw
      } finally {
        try {
          completion?.dispose({ disposeSequence: !hasAsyncSeqDispose })
        } catch {
          // Fallback to direct sequence disposal below
        }
        await disposeSequenceSafely(sequence)
      }
    }
    const sequence = context.getSequence()
    const hasAsyncSeqDispose =
      typeof (sequence as LlamaCppSequenceLike | null)?.dispose === 'function'
    const systemPrompt = request.prompt.system.startsWith('/no_think')
      ? request.prompt.system
      : `/no_think\n${request.prompt.system}`
    const spanIds = extractInputSpanIds(request.input)
    const useLyricBoundaries = request.taskId === 'lyric-formatting' && spanIds !== undefined
    let session: LlamaCppSessionLike | undefined

    try {
      session = new mod.LlamaChatSession({
        contextSequence: sequence,
        systemPrompt: useLyricBoundaries
          ? `${systemPrompt}\nFor each input line in order, output one boundary decision. A section type starts a section and slide, "slide" starts another slide in the same section, and "continue" keeps the line on the current slide.`
          : systemPrompt
      })
      const sourceHash = extractInputSourceHash(request.input)
      const input = request.input
      const taxonomyIds =
        input &&
        typeof input === 'object' &&
        'allowedTaxonomyIds' in input &&
        Array.isArray(input.allowedTaxonomyIds)
          ? input.allowedTaxonomyIds.filter((id): id is string => typeof id === 'string')
          : undefined
      const schema = getTaskJsonSchema(request.taskId, sourceHash, spanIds, taxonomyIds)
      const grammar = await llama.createGrammarForJsonSchema(schema)
      const raw = await session.prompt(request.prompt.user, {
        grammar,
        signal,
        stopOnAbortSignal: true,
        maxTokens: request.maxOutputTokens,
        temperature: 0
      })
      signal.throwIfAborted()
      return useLyricBoundaries ? expandLyricBoundaries(raw, spanIds) : raw.trim()
    } finally {
      try {
        session?.dispose?.({ disposeSequence: !hasAsyncSeqDispose })
      } catch {
        // Fallback to direct sequence disposal below
      }
      await disposeSequenceSafely(sequence)
    }
  }

  async cancel(): Promise<void> {
    this.activeAbortController?.abort(new StructuredGenerationError('CANCELLED', 'Run cancelled'))
  }

  async unload(): Promise<void> {
    await this.cancel()
    await this.release()
  }

  private async release(): Promise<void> {
    const ctx = this.context
    const mdl = this.model
    const ll = this.llama
    this.context = null
    this.model = null
    this.llama = null
    this.module = null
    if (ctx) {
      await ctx.dispose().catch(() => {})
    }
    if (mdl) {
      await mdl.dispose().catch(() => {})
    }
    if (ll?.dispose) {
      await ll.dispose().catch(() => {})
    }
  }
}

function isGpuExecutionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /CUDA|Vulkan|Metal backend|GPU|device (?:lost|removed)|out of (?:device )?memory|VK_ERROR/i.test(
    message
  )
}

function extractInputSourceHash(input: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined
  const record = input as Record<string, unknown>
  if (typeof record.sourceHash === 'string' && record.sourceHash) return record.sourceHash
  const doc = record.document
  if (doc && typeof doc === 'object') {
    const hash = (doc as Record<string, unknown>).hash
    if (typeof hash === 'string' && hash) return hash
  }
  return undefined
}

function extractInputSpanIds(input: unknown): string[] | undefined {
  if (!input || typeof input !== 'object' || !('document' in input)) return undefined
  const doc = input.document
  if (!doc || typeof doc !== 'object' || !('atoms' in doc) || !Array.isArray(doc.atoms))
    return undefined
  const ids: string[] = []
  for (const atom of doc.atoms) {
    if (typeof atom?.id !== 'string') return undefined
    ids.push(atom.id)
  }
  return ids
}

function expandLyricBoundaries(raw: string, spanIds: readonly string[]): string {
  const { boundaries, ...envelope } = JSON.parse(raw)
  if (!Array.isArray(boundaries) || boundaries.length !== spanIds.length) {
    throw new Error('Expected one lyric formatting decision per source line')
  }
  const sections: LyricFormattingProposal['sections'] = []
  for (const [index, boundary] of boundaries.entries()) {
    if (boundary !== 'slide' && boundary !== 'continue') {
      sections.push({
        proposedType: boundary as LyricSectionType,
        sourceSpanIds: [],
        slides: [{ sourceSpanIds: [] }]
      })
    }
    const section = sections[sections.length - 1]
    if (!section) throw new Error('Expected the first lyric line to start a section')
    if (boundary === 'slide') section.slides.push({ sourceSpanIds: [] })
    const id = spanIds[index]!
    section.sourceSpanIds.push(id)
    section.slides[section.slides.length - 1]!.sourceSpanIds.push(id)
  }
  return JSON.stringify({ ...envelope, sections })
}
