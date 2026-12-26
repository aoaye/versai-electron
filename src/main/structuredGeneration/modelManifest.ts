import decisionManifest from '../../shared/structuredGeneration/manifests/decision-manifest.v1.json'
import modelCandidates from '../../shared/structuredGeneration/manifests/model-candidates.v1.json'
import type { StructuredTaskId } from '../../shared/structuredGeneration/types'

export interface StructuredGenerationModelManifest {
  id: string
  runtime: 'deterministic' | 'llama-cpp-gguf' | 'transformers-js-onnx'
  quantization: string
  sourceRevision: string
  licence: string
  downloadBytesApprox: number
  approvedTasks: StructuredTaskId[]
  filename?: string
  downloadUrl?: string
  packageSha256?: string
  packageBytes?: number
}

const candidateById = new Map(modelCandidates.candidates.map((entry) => [entry.id, entry]))

const cleanup = decisionManifest.transcriptCleanup
export const CLEANUP_MODEL_ID = cleanup.modelId

export const STRUCTURED_GENERATION_MODEL_MANIFESTS: StructuredGenerationModelManifest[] = [
  {
    id: decisionManifest.minimumTier.modelId,
    runtime: decisionManifest.minimumTier.runtime as StructuredGenerationModelManifest['runtime'],
    quantization: decisionManifest.minimumTier.quantization,
    sourceRevision: candidateById.get(decisionManifest.minimumTier.modelId)?.sourceRevision ?? '',
    licence: candidateById.get(decisionManifest.minimumTier.modelId)?.licence ?? '',
    downloadBytesApprox:
      candidateById.get(decisionManifest.minimumTier.modelId)?.downloadBytesApprox ?? 0,
    approvedTasks: decisionManifest.minimumTier.approvedTasks as StructuredTaskId[],
    filename: 'Qwen3-0.6B-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q4_K_M.gguf?download=true',
    packageSha256: 'ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a',
    packageBytes: 396705472
  },
  {
    id: decisionManifest.balancedTier.modelId,
    runtime: decisionManifest.balancedTier.runtime as StructuredGenerationModelManifest['runtime'],
    quantization: decisionManifest.balancedTier.quantization,
    sourceRevision: candidateById.get(decisionManifest.balancedTier.modelId)?.sourceRevision ?? '',
    licence: candidateById.get(decisionManifest.balancedTier.modelId)?.licence ?? '',
    downloadBytesApprox:
      candidateById.get(decisionManifest.balancedTier.modelId)?.downloadBytesApprox ?? 0,
    approvedTasks: decisionManifest.balancedTier.approvedTasks as StructuredTaskId[],
    filename: 'granite-4.0-h-1b-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/ibm-granite/granite-4.0-h-1b-GGUF/resolve/main/granite-4.0-h-1b-Q4_K_M.gguf',
    packageSha256: 'da3d737121a96f3c9a316685212376257a7f167b74380855666dd488d6af3bcb',
    packageBytes: 901162208
  },
  {
    id: CLEANUP_MODEL_ID,
    runtime: cleanup.runtime as StructuredGenerationModelManifest['runtime'],
    quantization: cleanup.quantization,
    sourceRevision: cleanup.sourceRevision,
    licence: cleanup.licence,
    downloadBytesApprox: cleanup.packageBytes,
    approvedTasks: cleanup.approvedTasks as StructuredTaskId[],
    filename: cleanup.filename,
    downloadUrl: `https://huggingface.co/spokenly/cleanup-1-gguf/resolve/${cleanup.sourceRevision}/${cleanup.filename}?download=true`,
    packageSha256: cleanup.packageSha256,
    packageBytes: cleanup.packageBytes
  },
  {
    id: 'deterministic-parser',
    runtime: 'deterministic',
    quantization: 'none',
    sourceRevision: 'builtin',
    licence: 'VersAI',
    downloadBytesApprox: 0,
    approvedTasks: decisionManifest.deterministicFallback.tasks as StructuredTaskId[],
    packageSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    packageBytes: 0
  }
]

export function getStructuredGenerationModelManifest(
  modelId: string
): StructuredGenerationModelManifest | undefined {
  return STRUCTURED_GENERATION_MODEL_MANIFESTS.find((entry) => entry.id === modelId)
}

export function isTaskApprovedForModel(modelId: string, taskId: StructuredTaskId): boolean {
  const manifest = getStructuredGenerationModelManifest(modelId)
  return manifest?.approvedTasks.includes(taskId) ?? false
}

export const DEFAULT_STRUCTURED_GENERATION_MODEL_ID = 'deterministic-parser'
