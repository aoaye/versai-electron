import type { StructuredTaskId } from './types'

export interface GbnfCompatibleJsonSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'
  properties?: Record<string, unknown>
  required?: string[]
  items?: Record<string, unknown>
  enum?: readonly (string | number | boolean)[]
  additionalProperties?: boolean
}

const LYRIC_FORMATTING_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'integer' },
    sourceHash: { type: 'string' },
    taskVersion: { type: 'string' },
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

const SLIDE_GROUPING_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'integer' },
    sourceHash: { type: 'string' },
    taskVersion: { type: 'string' },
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

const ANOMALY_CLASSIFICATION_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'integer' },
    sourceHash: { type: 'string' },
    taskVersion: { type: 'string' },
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

const TAXONOMY_SUGGESTION_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'integer' },
    sourceHash: { type: 'string' },
    taskVersion: { type: 'string' },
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

const TASK_JSON_SCHEMAS: Partial<Record<StructuredTaskId, GbnfCompatibleJsonSchema>> = {
  'lyric-formatting': LYRIC_FORMATTING_SCHEMA,
  'slide-grouping': SLIDE_GROUPING_SCHEMA,
  'anomaly-classification': ANOMALY_CLASSIFICATION_SCHEMA,
  'taxonomy-suggestion': TAXONOMY_SUGGESTION_SCHEMA
}

const FALLBACK_OBJECT_SCHEMA: GbnfCompatibleJsonSchema = {
  type: 'object'
}

export function getTaskJsonSchema(taskId: StructuredTaskId): GbnfCompatibleJsonSchema {
  return TASK_JSON_SCHEMAS[taskId] ?? FALLBACK_OBJECT_SCHEMA
}
