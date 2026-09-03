import {
  LYRIC_FORMATTING_SCHEMA_VERSION,
  LYRIC_FORMATTING_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/lyricFormatting'
import {
  SLIDE_GROUPING_SCHEMA_VERSION,
  SLIDE_GROUPING_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/slideGrouping'
import {
  ANOMALY_CLASSIFICATION_SCHEMA_VERSION,
  ANOMALY_CLASSIFICATION_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/anomalyClassification'
import {
  TAXONOMY_SUGGESTION_SCHEMA_VERSION,
  TAXONOMY_SUGGESTION_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/taxonomySuggestion'
import {
  TOPIC_CONSOLIDATION_SCHEMA_VERSION,
  TOPIC_CONSOLIDATION_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/topicConsolidation'
import {
  FACT_EXTRACTION_SCHEMA_VERSION,
  FACT_EXTRACTION_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/factExtraction'
import {
  NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
  NOTE_CHUNK_DRAFT_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/noteChunkDraft'
import {
  NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION,
  NOTE_SERMON_CONSOLIDATE_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/noteSermonConsolidate'
import {
  NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
  NOTE_SERVICE_ORGANIZE_TASK_VERSION
} from '../../../shared/structuredGeneration/tasks/noteServiceOrganize'
import type { SourceDocument } from '../../../shared/structuredGeneration/sourceSpans'
import type { StructuredTaskId } from '../../../shared/structuredGeneration/types'
import type {
  StructuredGenerationRuntimeAdapter,
  StructuredGenerationRuntimeRequest
} from './types'

function asDocument(input: unknown): SourceDocument | null {
  if (!input || typeof input !== 'object') return null
  const document = (input as Record<string, unknown>).document
  if (!document || typeof document !== 'object') return null
  const atoms = (document as Record<string, unknown>).atoms
  if (!Array.isArray(atoms)) return null
  const hash = (document as Record<string, unknown>).hash
  if (typeof hash !== 'string') return null
  return document as SourceDocument
}

function buildDeterministicOutput(
  taskId: StructuredTaskId,
  input: unknown
): Record<string, unknown> {
  if (taskId === 'fact-extraction') {
    const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const sourceHash = typeof record.sourceHash === 'string' ? record.sourceHash : ''
    return {
      schemaVersion: FACT_EXTRACTION_SCHEMA_VERSION,
      sourceHash,
      taskVersion: FACT_EXTRACTION_TASK_VERSION,
      candidates: []
    }
  }

  if (taskId === 'note-chunk-draft') {
    const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const sourceHash = typeof record.sourceHash === 'string' ? record.sourceHash : ''
    return {
      schemaVersion: NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
      sourceHash,
      taskVersion: NOTE_CHUNK_DRAFT_TASK_VERSION,
      claims: []
    }
  }

  if (taskId === 'note-sermon-consolidate') {
    const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const sourceHash = typeof record.sourceHash === 'string' ? record.sourceHash : ''
    return {
      schemaVersion: NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION,
      sourceHash,
      taskVersion: NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
      claims: [],
      scriptureFactIds: [],
      songFactIds: []
    }
  }

  if (taskId === 'note-service-organize') {
    const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const sourceHash = typeof record.sourceHash === 'string' ? record.sourceHash : ''
    return {
      schemaVersion: NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
      sourceHash,
      taskVersion: NOTE_SERVICE_ORGANIZE_TASK_VERSION,
      claims: [],
      orderedChildSectionIds: [],
      scriptureFactIds: [],
      songFactIds: []
    }
  }

  if (taskId === 'topic-consolidation') {
    const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const sourceHash = typeof record.sourceHash === 'string' ? record.sourceHash : ''
    const candidates = Array.isArray(record.candidates) ? record.candidates : []
    return {
      schemaVersion: TOPIC_CONSOLIDATION_SCHEMA_VERSION,
      sourceHash,
      taskVersion: TOPIC_CONSOLIDATION_TASK_VERSION,
      decisions: candidates
        .filter(
          (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object'
        )
        .map((entry) => ({
          candidateId: String(entry.candidateId ?? ''),
          taxonomyId: 'abstain',
          confidence: 0,
          evidenceSegmentIds: Array.isArray(entry.evidenceSegmentIds)
            ? (entry.evidenceSegmentIds as string[])
            : []
        }))
    }
  }

  const document = asDocument(input)
  if (!document) {
    throw new Error('Deterministic runtime requires input.document')
  }
  const spanIds = document.atoms.map((atom) => atom.id)

  switch (taskId) {
    case 'lyric-formatting':
      return {
        schemaVersion: LYRIC_FORMATTING_SCHEMA_VERSION,
        sourceHash: document.hash,
        taskVersion: LYRIC_FORMATTING_TASK_VERSION,
        sections: [
          {
            proposedType: 'verse',
            sourceSpanIds: spanIds,
            slides: [{ sourceSpanIds: spanIds }]
          }
        ],
        warnings: []
      }
    case 'slide-grouping':
      return {
        schemaVersion: SLIDE_GROUPING_SCHEMA_VERSION,
        sourceHash: document.hash,
        taskVersion: SLIDE_GROUPING_TASK_VERSION,
        groups: [{ sourceSpanIds: spanIds }],
        warnings: []
      }
    case 'anomaly-classification': {
      const anomalies = document.atoms
        .filter((atom) => atom.text.length > 120)
        .map((atom) => ({
          code: 'long_line',
          severity: 'info' as const,
          sourceSpanIds: [atom.id],
          explanation: 'Line exceeds display threshold'
        }))
      return {
        schemaVersion: ANOMALY_CLASSIFICATION_SCHEMA_VERSION,
        sourceHash: document.hash,
        taskVersion: ANOMALY_CLASSIFICATION_TASK_VERSION,
        anomalies
      }
    }
    case 'taxonomy-suggestion': {
      const allowed = Array.isArray((input as Record<string, unknown>).allowedTaxonomyIds)
        ? ((input as Record<string, unknown>).allowedTaxonomyIds as string[])
        : []
      const taxonomyId = allowed[0]
      return {
        schemaVersion: TAXONOMY_SUGGESTION_SCHEMA_VERSION,
        sourceHash: document.hash,
        taskVersion: TAXONOMY_SUGGESTION_TASK_VERSION,
        suggestions: taxonomyId
          ? [
              {
                taxonomyId,
                confidence: 0.55,
                evidenceSpanIds: spanIds.slice(0, 1)
              }
            ]
          : []
      }
    }
    default:
      throw new Error(`Unsupported task for deterministic runtime: ${taskId}`)
  }
}

export class DeterministicStructuredGenerationRuntime implements StructuredGenerationRuntimeAdapter {
  readonly id = 'deterministic-parser'
  readonly runtimeVersion = '1.0.0'
  private abortController: AbortController | null = null

  async load(): Promise<void> {
    return
  }

  async warm(): Promise<void> {
    return
  }

  async generate(request: StructuredGenerationRuntimeRequest): Promise<string> {
    this.abortController = new AbortController()
    const linked = request.signal
    const onAbort = (): void => this.abortController?.abort()
    linked?.addEventListener('abort', onAbort, { once: true })
    try {
      await delay(5, this.abortController.signal)
      const payload = buildDeterministicOutput(request.taskId, request.input)
      return JSON.stringify(payload)
    } finally {
      linked?.removeEventListener('abort', onAbort)
      this.abortController = null
    }
  }

  async cancel(): Promise<void> {
    this.abortController?.abort()
  }

  async unload(): Promise<void> {
    await this.cancel()
  }
}

export class UnavailableStructuredGenerationRuntime implements StructuredGenerationRuntimeAdapter {
  readonly id: string
  readonly runtimeVersion = '0.0.0'

  constructor(id: string) {
    this.id = id
  }

  async load(): Promise<void> {
    throw new Error(`Runtime ${this.id} is not installed in this build`)
  }

  async warm(): Promise<void> {
    return
  }

  async generate(): Promise<string> {
    throw new Error(`Runtime ${this.id} is not installed in this build`)
  }

  async cancel(): Promise<void> {
    return
  }

  async unload(): Promise<void> {
    return
  }
}

async function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true }
    )
  })
}
