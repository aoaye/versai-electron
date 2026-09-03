/**
 * Topic consolidation task (VRS-223) — constrained optional path.
 * Default policy keeps structuredConsolidationEnabled=false; validators are unit-tested
 * without running real models.
 */

import type { ValidationResult } from '../types'
import type { StructuredTask } from '../types'
import {
  SERMON_TOPIC_TAXONOMY_IDS,
  TOPIC_UNCLASSIFIED,
  type TopicTaxonomyId
} from '../../serviceUnderstanding/topic/types'

export const TOPIC_CONSOLIDATION_TASK_VERSION = '1.0.0'
export const TOPIC_CONSOLIDATION_SCHEMA_VERSION = 1 as const

export const FORBIDDEN_TOPIC_INFERENCE_CODES = [
  'doctrinal_correctness',
  'doctrinal_judgment',
  'sensitive_identity',
  'pastoral_intent',
  'personal_attribute'
] as const

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'freeFormLabel',
  'newTaxonomyId',
  'taxonomyLabel',
  'doctrine',
  'doctrinal',
  'sensitiveIdentity',
  'identity',
  'pastoralIntent',
  'intent',
  'personName',
  'ethnicity',
  'politics',
  'applyToPreview',
  'applyToLive',
  'replacementText'
])

const ALLOWED_TAXONOMY = new Set<string>([...SERMON_TOPIC_TAXONOMY_IDS, TOPIC_UNCLASSIFIED])

export interface TopicConsolidationCandidateSummary {
  candidateId: string
  /** Short in-window snippet only — no cross-service PII. */
  textSnippet: string
  evidenceSegmentIds: string[]
  scriptureOccurrenceIds: string[]
  keywordHitIds: string[]
}

export interface TopicConsolidationInput {
  candidates: TopicConsolidationCandidateSummary[]
  /** Allowlist echoed for prompt/validator; always closed sermon taxonomy + UNCLASSIFIED. */
  allowedTaxonomyIds: TopicTaxonomyId[]
  sourceHash: string
}

export interface TopicConsolidationProposal {
  schemaVersion: typeof TOPIC_CONSOLIDATION_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  decisions: Array<{
    candidateId: string
    /** Allowlisted taxonomy id, UNCLASSIFIED, or abstain. */
    taxonomyId: TopicTaxonomyId | 'abstain'
    confidence: number
    evidenceSegmentIds: string[]
  }>
}

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden topic field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

export function validateTopicConsolidationProposal(
  input: TopicConsolidationInput,
  raw: unknown
): ValidationResult<TopicConsolidationProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== TOPIC_CONSOLIDATION_SCHEMA_VERSION) errors.push('schemaVersion mismatch')
  if (o.sourceHash !== input.sourceHash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== TOPIC_CONSOLIDATION_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.decisions)) return { ok: false, errors: [...errors, 'decisions required'] }
  errors.push(...collectForbiddenFields(o))

  const allowed = new Set(input.allowedTaxonomyIds.map(String))
  for (const id of allowed) {
    if (!ALLOWED_TAXONOMY.has(id)) {
      errors.push(`Input allowlist contains unknown taxonomy id: ${id}`)
    }
  }

  const knownCandidates = new Set(input.candidates.map((c) => c.candidateId))
  const knownSpans = new Set(input.candidates.flatMap((c) => c.evidenceSegmentIds))

  for (const entry of o.decisions) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    if (typeof e.candidateId !== 'string' || !knownCandidates.has(e.candidateId)) {
      errors.push(`Unknown candidateId: ${e.candidateId}`)
    }
    if (typeof e.taxonomyId !== 'string') {
      errors.push('taxonomyId required')
    } else if (e.taxonomyId !== 'abstain' && !allowed.has(e.taxonomyId)) {
      errors.push(`taxonomyId not allowed: ${e.taxonomyId}`)
    } else if (e.taxonomyId !== 'abstain' && !ALLOWED_TAXONOMY.has(e.taxonomyId)) {
      errors.push(`taxonomyId outside closed taxonomy: ${e.taxonomyId}`)
    }
    if (typeof e.confidence !== 'number' || e.confidence < 0 || e.confidence > 1) {
      errors.push('confidence must be 0..1')
    }
    const spans = Array.isArray(e.evidenceSegmentIds) ? (e.evidenceSegmentIds as string[]) : []
    for (const id of spans) {
      if (!knownSpans.has(id)) errors.push(`Unknown evidence span: ${id}`)
    }
  }

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as TopicConsolidationProposal, errors: [] }
}

export const topicConsolidationTask: StructuredTask<
  TopicConsolidationInput,
  TopicConsolidationProposal
> = {
  id: 'topic-consolidation',
  version: TOPIC_CONSOLIDATION_TASK_VERSION,
  limits: { maxInputTokens: 1024, maxOutputTokens: 256, timeoutMs: 8_000 },
  buildPrompt: (input) => ({
    system:
      'Consolidate ambiguous topic candidates using the allowlist only. Choose a taxonomy id, UNCLASSIFIED, or abstain. Never invent free-form labels. Never infer doctrine, sensitive identity, pastoral intent, or personal attributes.',
    user: `Allowed: ${input.allowedTaxonomyIds.join(', ')}\nSource hash: ${input.sourceHash}\nCandidates: ${input.candidates.length}`
  }),
  validate: validateTopicConsolidationProposal
}

export function topicConsolidationFixture(
  candidates: TopicConsolidationCandidateSummary[],
  sourceHash = 'fixture-hash'
): TopicConsolidationInput {
  return {
    candidates,
    allowedTaxonomyIds: [...SERMON_TOPIC_TAXONOMY_IDS, TOPIC_UNCLASSIFIED],
    sourceHash
  }
}
