export type StructuredGenerationErrorCode =
  | 'TASK_NOT_FOUND'
  | 'INVALID_INPUT'
  | 'INVALID_JSON'
  | 'SCHEMA_INVALID'
  | 'TASK_VALIDATION_FAILED'
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'PREEMPTED'
  | 'RUNTIME_UNAVAILABLE'
  | 'HOST_CRASHED'
  | 'MODEL_NOT_INSTALLED'
  | 'MODEL_NOT_ACTIVE'
  | 'INTERNAL'

export class StructuredGenerationError extends Error {
  readonly code: StructuredGenerationErrorCode

  constructor(code: StructuredGenerationErrorCode, message: string) {
    super(message)
    this.name = 'StructuredGenerationError'
    this.code = code
  }
}
