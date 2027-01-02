import { editKinds } from './tasks/lyricCopyedit'
import { TRANSCRIPT_DISPLAY_POLISH_TASK_VERSION } from './tasks/transcriptDisplayPolish'
import type { StructuredTaskId } from './types'

export interface GbnfCompatibleJsonSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'
  properties?: Record<string, unknown>
  required?: string[]
  items?: Record<string, unknown>
  enum?: readonly (string | number | boolean)[]
  additionalProperties?: boolean
}

function envelopeProperties(sourceHash?: string, taskVersion = '1.0.0'): Record<string, unknown> {
  return {
    schemaVersion: { type: 'integer', enum: [1] },
    sourceHash: sourceHash ? { type: 'string', enum: [sourceHash] } : { type: 'string' },
    taskVersion: { type: 'string', enum: [taskVersion] }
  }
}

const sectionTypes = ['verse', 'chorus', 'bridge', 'tag', 'intro', 'outro', 'unknown'] as const

// One boundary decision per line avoids generating the same IDs in multiple nested arrays.
function buildLyricFormattingSchema(
  sourceHash?: string,
  sourceSpanIds?: readonly string[]
): GbnfCompatibleJsonSchema {
  const count = sourceSpanIds?.length ?? 0
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      boundaries: {
        type: 'array',
        prefixItems: count ? [{ enum: sectionTypes }] : [],
        items: { enum: [...sectionTypes, 'slide', 'continue'] },
        minItems: count,
        maxItems: count
      },
      warnings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            sourceSpanIds: {
              type: 'array',
              items: sourceSpanIds?.length ? { enum: sourceSpanIds } : { type: 'string' }
            },
            explanation: { type: 'string' }
          }
        }
      }
    },
    additionalProperties: false
  }
}

function buildSlideGroupingSchema(
  sourceHash?: string,
  sourceSpanIds?: readonly string[]
): GbnfCompatibleJsonSchema {
  const bounds = sourceSpanIds
    ? { minItems: Math.min(sourceSpanIds.length, 1), maxItems: sourceSpanIds.length }
    : {}
  const spanList = {
    type: 'array',
    ...bounds,
    items: sourceSpanIds?.length ? { enum: sourceSpanIds } : { type: 'string' }
  }
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      groups: {
        type: 'array',
        ...bounds,
        items: {
          type: 'object',
          properties: {
            sourceSpanIds: spanList,
            rationale: { type: 'string' }
          },
          required: ['sourceSpanIds'],
          additionalProperties: false
        }
      },
      warnings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            sourceSpanIds: { type: 'array', items: { type: 'string' } },
            explanation: { type: 'string' }
          },
          required: ['code', 'sourceSpanIds', 'explanation'],
          additionalProperties: false
        }
      }
    },
    required: ['schemaVersion', 'sourceHash', 'taskVersion', 'groups', 'warnings'],
    additionalProperties: false
  }
}

function buildAnomalyClassificationSchema(sourceHash?: string): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      anomalies: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            code: {
              type: 'string',
              enum: [
                'duplicate_section',
                'inconsistent_label',
                'long_line',
                'suspicious_gap',
                'unknown'
              ]
            },
            severity: { type: 'string', enum: ['info', 'warning'] },
            sourceSpanIds: { type: 'array', items: { type: 'string' } },
            explanation: { type: 'string' }
          },
          required: ['code', 'severity', 'sourceSpanIds', 'explanation'],
          additionalProperties: false
        }
      }
    },
    required: ['schemaVersion', 'sourceHash', 'taskVersion', 'anomalies'],
    additionalProperties: false
  }
}

function buildTaxonomySuggestionSchema(
  sourceHash?: string,
  allowedIds?: readonly string[],
  spanIds?: readonly string[]
): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      suggestions: {
        type: 'array',
        ...(allowedIds ? { maxItems: allowedIds.length } : {}),
        items: {
          type: 'object',
          properties: {
            taxonomyId: allowedIds?.length ? { enum: allowedIds } : { type: 'string' },
            confidence: { type: 'number' },
            evidenceSpanIds: {
              type: 'array',
              minItems: 1,
              items: spanIds?.length ? { enum: spanIds } : { type: 'string' }
            },
            explanation: { type: 'string' }
          },
          required: ['taxonomyId', 'confidence', 'evidenceSpanIds'],
          additionalProperties: false
        }
      }
    },
    required: ['schemaVersion', 'sourceHash', 'taskVersion', 'suggestions'],
    additionalProperties: false
  }
}

function buildTranscriptDisplayPolishSchema(sourceHash?: string): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash, TRANSCRIPT_DISPLAY_POLISH_TASK_VERSION),
      polishedText: { type: 'string' }
    },
    required: ['schemaVersion', 'sourceHash', 'taskVersion', 'polishedText'],
    additionalProperties: false
  }
}

function buildNoteChunkDraftSchema(): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      bullets: { type: 'array', items: { type: 'string' } }
    },
    required: ['bullets'],
    additionalProperties: false
  }
}

function buildServiceReviewSchema(): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      mainTheme: { type: 'string' },
      keyPoints: { type: 'array', items: { type: 'string' } },
      coreScriptures: { type: 'array', items: { type: 'string' } },
      nextSteps: { type: 'array', items: { type: 'string' } },
      suggestedTags: { type: 'array', items: { type: 'string' } },
      suggestedSeries: {
        oneOf: [
          { type: 'null' },
          {
            type: 'object',
            properties: {
              name: { type: 'string' },
              reason: { type: 'string' }
            },
            required: ['name'],
            additionalProperties: false
          }
        ]
      },
      discussionQuestions: { type: 'array', items: { type: 'string' } },
      topicalChapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            timestamp: { type: 'string' },
            title: { type: 'string' }
          },
          required: ['timestamp', 'title'],
          additionalProperties: false
        }
      }
    },
    required: [
      'mainTheme',
      'keyPoints',
      'coreScriptures',
      'nextSteps',
      'suggestedTags',
      'suggestedSeries',
      'discussionQuestions',
      'topicalChapters'
    ],
    additionalProperties: false
  }
}

const FALLBACK_OBJECT_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object'
}

export function getTaskJsonSchema(
  taskId: StructuredTaskId,
  sourceHash?: string,
  sourceSpanIds?: readonly string[],
  allowedTaxonomyIds?: readonly string[]
): GbnfCompatibleJsonSchema {
  switch (taskId) {
    case 'lyric-copyedit':
      return {
        type: 'object',
        properties: {
          ...envelopeProperties(sourceHash),
          edits: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                line: { type: 'string', enum: sourceSpanIds },
                kind: { type: 'string', enum: editKinds },
                replacement: { type: 'string' }
              },
              required: ['line', 'kind', 'replacement'],
              additionalProperties: false
            }
          }
        },
        required: ['schemaVersion', 'taskVersion', 'sourceHash', 'edits'],
        additionalProperties: false
      }
    case 'lyric-formatting':
      return buildLyricFormattingSchema(sourceHash, sourceSpanIds)
    case 'slide-grouping':
      return buildSlideGroupingSchema(sourceHash, sourceSpanIds)
    case 'anomaly-classification':
      return buildAnomalyClassificationSchema(sourceHash)
    case 'taxonomy-suggestion':
      return buildTaxonomySuggestionSchema(sourceHash, allowedTaxonomyIds, sourceSpanIds)
    case 'transcript-display-polish':
      return buildTranscriptDisplayPolishSchema(sourceHash)
    case 'note-chunk-draft':
      return buildNoteChunkDraftSchema()
    case 'note-sermon-consolidate':
      return buildServiceReviewSchema()
    default:
      return FALLBACK_OBJECT_SCHEMA
  }
}
