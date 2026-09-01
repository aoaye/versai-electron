import type { StructuredGenerationProvenanceRecord } from '../../shared/structuredGeneration/ipcTypes'
import type {
  StructuredGenerationProvenance,
  StructuredTaskId
} from '../../shared/structuredGeneration/types'

export class StructuredGenerationProvenanceStore {
  private readonly records: StructuredGenerationProvenanceRecord[] = []

  record(
    runId: string,
    provenance: StructuredGenerationProvenance,
    accepted: boolean
  ): StructuredGenerationProvenanceRecord {
    const entry: StructuredGenerationProvenanceRecord = {
      runId,
      taskId: provenance.taskId,
      sourceHash: provenance.sourceHash,
      modelId: provenance.modelId,
      runtime: provenance.runtime,
      taskVersion: provenance.taskVersion,
      schemaVersion: provenance.schemaVersion,
      accepted,
      recordedAt: new Date().toISOString()
    }
    this.records.push(entry)
    return entry
  }

  list(limit = 100): StructuredGenerationProvenanceRecord[] {
    return this.records.slice(-limit)
  }

  resetForTests(): void {
    this.records.splice(0, this.records.length)
  }
}

export function extractSourceHash(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  const document = (input as Record<string, unknown>).document
  if (!document || typeof document !== 'object') return ''
  const hash = (document as Record<string, unknown>).hash
  return typeof hash === 'string' ? hash : ''
}

export function parseTaskId(input: unknown): StructuredTaskId | null {
  return typeof input === 'string' ? (input as StructuredTaskId) : null
}
