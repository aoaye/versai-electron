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

function tasksForModel(modelId: string): StructuredTaskId[] {
  if (modelId === decisionManifest.minimumTier.modelId) {
    return [
      ...(decisionManifest.minimumTier.approvedTasks as StructuredTaskId[]),
      'transcript-display-polish'
    ]
  }
  if (modelId === decisionManifest.balancedTier.modelId) {
    return [
      ...(decisionManifest.balancedTier.approvedTasks as StructuredTaskId[]),
      'transcript-display-polish'
    ]
  }
  if (modelId === 'deterministic-parser') {
    return decisionManifest.deterministicFallback.tasks as StructuredTaskId[]
  }
  return []
}

export const STRUCTURED_GENERATION_MODEL_MANIFESTS: StructuredGenerationModelManifest[] = [
  {
    id: decisionManifest.minimumTier.modelId,
    runtime: decisionManifest.minimumTier.runtime as StructuredGenerationModelManifest['runtime'],
    quantization: decisionManifest.minimumTier.quantization,
    sourceRevision: candidateById.get(decisionManifest.minimumTier.modelId)?.sourceRevision ?? '',
    licence: candidateById.get(decisionManifest.minimumTier.modelId)?.licence ?? '',
    downloadBytesApprox:
      candidateById.get(decisionManifest.minimumTier.modelId)?.downloadBytesApprox ?? 0,
    approvedTasks: tasksForModel(decisionManifest.minimumTier.modelId),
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
    approvedTasks: tasksForModel(decisionManifest.balancedTier.modelId),
    filename: 'Qwen3-1.7B-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf?download=true',
    packageSha256: 'b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897',
    packageBytes: 1107409472
  },
  {
    id: 'deterministic-parser',
    runtime: 'deterministic',
    quantization: 'none',
    sourceRevision: 'builtin',
    licence: 'VersAI',
    downloadBytesApprox: 0,
    approvedTasks: tasksForModel('deterministic-parser'),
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
