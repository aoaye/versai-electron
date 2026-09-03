/**
 * Registered structured tasks for benchmark and VRS-210 engine.
 */

import type { StructuredTaskId } from './types'
import { lyricFormattingTask } from './tasks/lyricFormatting'
import { slideGroupingTask } from './tasks/slideGrouping'
import { anomalyClassificationTask } from './tasks/anomalyClassification'
import { taxonomySuggestionTask } from './tasks/taxonomySuggestion'
import { topicConsolidationTask } from './tasks/topicConsolidation'
import { factExtractionTask } from './tasks/factExtraction'

export const STRUCTURED_TASK_REGISTRY = {
  'lyric-formatting': lyricFormattingTask,
  'slide-grouping': slideGroupingTask,
  'anomaly-classification': anomalyClassificationTask,
  'taxonomy-suggestion': taxonomySuggestionTask,
  'topic-consolidation': topicConsolidationTask,
  'fact-extraction': factExtractionTask
} as const

export function getStructuredTask(
  id: StructuredTaskId
): (typeof STRUCTURED_TASK_REGISTRY)[StructuredTaskId] {
  return STRUCTURED_TASK_REGISTRY[id]
}

export const STRUCTURED_TASK_IDS = Object.keys(STRUCTURED_TASK_REGISTRY) as StructuredTaskId[]
