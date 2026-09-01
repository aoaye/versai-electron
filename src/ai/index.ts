/**
 * Production structured-generation surface (VRS-210).
 * Task contracts live in `src/shared/structuredGeneration`.
 * Benchmark spike: `scripts/structured-generation-spike`.
 */
export type {
  StructuredTask,
  StructuredTaskId,
  StructuredGenerationResult,
  LocalStructuredGenerationEngine,
  InferencePriority
} from '../shared/structuredGeneration/types'

export {
  STRUCTURED_TASK_REGISTRY,
  getStructuredTask,
  STRUCTURED_TASK_IDS
} from '../shared/structuredGeneration/taskRegistry'
