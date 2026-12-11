import { createSherpaModel, type SherpaModel } from '../ml/inferenceProvider'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { validateDisplayPolishDiff } from '../../shared/transcription/transcriptPolishDiffGuard'

export const ONLINE_PUNCTUATION_MODEL_DIR = 'sherpa-onnx-online-punct-en-2024-08-06'

interface SherpaOnlinePunctuationInstance {
  addPunct(text: string): string
}

interface SherpaOnnxPunctuationModule {
  OnlinePunctuation: new (config: Record<string, unknown>) => SherpaOnlinePunctuationInstance
}

export function resolveOnlinePunctuationModelDir(appPath?: string): string | null {
  const candidates: string[] = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    candidates.push(
      join(process.resourcesPath, 'models', 'punctuation', ONLINE_PUNCTUATION_MODEL_DIR)
    )
  }
  if (appPath) {
    candidates.push(
      join(appPath, 'resources', 'models', 'punctuation', ONLINE_PUNCTUATION_MODEL_DIR)
    )
  }
  candidates.push(
    join(process.cwd(), 'resources', 'models', 'punctuation', ONLINE_PUNCTUATION_MODEL_DIR)
  )

  for (const dir of candidates) {
    if (existsSync(join(dir, 'bpe.vocab')) && findPunctuationOnnx(dir)) {
      return dir
    }
  }
  return null
}

function findPunctuationOnnx(dir: string): string | null {
  for (const name of ['model.int8.onnx', 'model.onnx']) {
    const candidate = join(dir, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

function loadSherpaOnnx(): SherpaOnnxPunctuationModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('sherpa-onnx-node') as SherpaOnnxPunctuationModule
}

/**
 * Lightweight wrapper around `sherpa-onnx-node` `OnlinePunctuation` (cnn-bilstm).
 * Degrades cleanly to pass-through when the model directory is absent.
 */
export class OnlinePunctuationService {
  private instance: SherpaModel<SherpaOnlinePunctuationInstance> | null = null
  private readonly available: boolean

  constructor(modelDir?: string | null, sherpaModule?: SherpaOnnxPunctuationModule) {
    const resolved = modelDir === undefined ? resolveOnlinePunctuationModelDir() : modelDir
    if (!resolved) {
      this.available = false
      return
    }
    const onnxPath = findPunctuationOnnx(resolved)
    const vocabPath = join(resolved, 'bpe.vocab')
    if (!onnxPath || !existsSync(vocabPath)) {
      this.available = false
      return
    }
    try {
      const sherpa = sherpaModule ?? loadSherpaOnnx()
      this.instance = createSherpaModel(
        'Live punctuation · CNN-BiLSTM',
        (provider) =>
          new sherpa.OnlinePunctuation({
            model: {
              cnnBilstm: onnxPath,
              bpeVocab: vocabPath,
              numThreads: 1,
              provider,
              debug: 0
            }
          })
      )
      this.available = true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[transcription] OnlinePunctuation unavailable (${message})`)
      this.available = false
    }
  }

  isAvailable(): boolean {
    return this.available
  }

  punctuate(text: string): string {
    const trimmed = text.trim()
    if (!trimmed) return ''
    if (!this.instance || /[.!?]["'”’)]*$/u.test(trimmed)) return trimmed
    try {
      const result = this.instance.run((model) => model.addPunct(trimmed)).trim()
      return validateDisplayPolishDiff(trimmed, result).ok ? result : trimmed
    } catch {
      return trimmed
    }
  }
}
