import type { StageWidgetType } from './types'
import { STAGE_WIDGET_TYPES } from './types'

export type StageWidgetRegistryEntry = {
  type: StageWidgetType
  label: string
  description: string
}

/**
 * Registry of Stage widget types including the VRS-183 musician chords widget.
 */
export const STAGE_WIDGET_REGISTRY: readonly StageWidgetRegistryEntry[] = [
  {
    type: 'current_slide',
    label: 'Current slide',
    description: 'Live slide body text via presentation structure.'
  },
  {
    type: 'next_slide',
    label: 'Next slide',
    description: 'Upcoming slide in the live deck by stable slide id order.'
  },
  {
    type: 'next_section',
    label: 'Next section',
    description: 'Next lyric section occurrence via LyricTrackingDocument links.'
  },
  {
    type: 'speaker_notes',
    label: 'Speaker notes',
    description: 'Notes from the active service item or live slide.'
  },
  {
    type: 'wall_clock',
    label: 'Wall clock',
    description: 'Local wall time.'
  },
  {
    type: 'service_elapsed',
    label: 'Service elapsed',
    description: 'Monotonic service clock elapsed time (VRS-174).'
  },
  {
    type: 'countdown',
    label: 'Countdown',
    description: 'Operator presentation countdown timer.'
  },
  {
    type: 'operator_message',
    label: 'Operator message',
    description: 'Temporary Stage message (runtime delivery → VRS-177).'
  },
  {
    type: 'scripture_reference',
    label: 'Scripture reference',
    description: 'Reference line for the live scripture slide.'
  },
  {
    type: 'chords',
    label: 'Musician chords',
    description:
      'Current/look-ahead chords from canonical anchors with key/capo/notation (requires multi-profile Stage).'
  }
] as const

const TYPE_SET = new Set<string>(STAGE_WIDGET_TYPES)

export function isStageWidgetType(value: unknown): value is StageWidgetType {
  return typeof value === 'string' && TYPE_SET.has(value)
}

export function stageWidgetLabel(type: StageWidgetType): string {
  return STAGE_WIDGET_REGISTRY.find((entry) => entry.type === type)?.label ?? type
}

/** @deprecated Chord widget shipped in VRS-183 — kept for log/docs references. */
export const STAGE_CHORD_WIDGET_DEFERRED_TO = 'VRS-183' as const
