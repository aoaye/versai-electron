import type { StructuredTaskId } from './types'

export interface GbnfCompatibleJsonSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'
  properties?: Record<string, unknown>
  required?: string[]
  items?: Record<string, unknown>
  enum?: readonly (string | number | boolean)[]
  additionalProperties?: boolean
}

function envelopeProperties(sourceHash?: string): Record<string, unknown> {
  return {
    schemaVersion: { type: 'integer', enum: [1] },
    sourceHash: sourceHash ? { type: 'string', enum: [sourceHash] } : { type: 'string' },
    taskVersion: { type: 'string', enum: ['1.0.0'] }
  }
}

function buildLyricFormattingSchema(sourceHash?: string): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            proposedType: {
              type: 'string',
              enum: ['verse', 'chorus', 'bridge', 'tag', 'intro', 'outro', 'unknown']
            },
            label: { type: 'string' },
            sourceSpanIds: { type: 'array', items: { type: 'string' } },
            slides: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  sourceSpanIds: { type: 'array', items: { type: 'string' } },
                  splitOffsets: { type: 'array', items: { type: 'integer' } }
                },
                required: ['sourceSpanIds'],
                additionalProperties: false
              }
            },
            repeatsDefinitionId: { type: 'string' }
          },
          required: ['proposedType', 'sourceSpanIds', 'slides'],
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
    required: ['schemaVersion', 'sourceHash', 'taskVersion', 'sections', 'warnings'],
    additionalProperties: false
  }
}

function buildSlideGroupingSchema(sourceHash?: string): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      groups: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            sourceSpanIds: { type: 'array', items: { type: 'string' } },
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

function buildTaxonomySuggestionSchema(sourceHash?: string): GbnfCompatibleJsonSchema {
  return {
    type: 'object',
    properties: {
      ...envelopeProperties(sourceHash),
      suggestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            taxonomyId: { type: 'string' },
            confidence: { type: 'number' },
            evidenceSpanIds: { type: 'array', items: { type: 'string' } },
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
      ...envelopeProperties(sourceHash),
      polishedText: { type: 'string' }
    },
    required: ['schemaVersion', 'sourceHash', 'taskVersion', 'polishedText'],
    additionalProperties: false
  }
}

const FALLBACK_OBJECT_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object'
}

export function getTaskJsonSchema(
  taskId: StructuredTaskId,
  sourceHash?: string
): GbnfCompatibleJsonSchema {
  switch (taskId) {
    case 'lyric-formatting':
      return buildLyricFormattingSchema(sourceHash)
    case 'slide-grouping':
      return buildSlideGroupingSchema(sourceHash)
    case 'anomaly-classification':
      return buildAnomalyClassificationSchema(sourceHash)
    case 'taxonomy-suggestion':
      return buildTaxonomySuggestionSchema(sourceHash)
    case 'transcript-display-polish':
      return buildTranscriptDisplayPolishSchema(sourceHash)
    default:
      return FALLBACK_OBJECT_SCHEMA
  }
}
