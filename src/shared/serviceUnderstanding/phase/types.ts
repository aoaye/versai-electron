import { z } from 'zod'
import { SERVICE_PHASES, type ServicePhaseLabel } from '../types'

/** Re-export closed phase set — single source of truth lives in `serviceUnderstanding/types`. */
export { SERVICE_PHASES, NAMED_SERVICE_PHASES, type ServicePhaseLabel } from '../types'

export const PHASE_RECOGNIZER_VERSION = 'phase-recognizer-v1' as const
export const PHASE_RECOGNIZER_FEATURE_ID = 'service-understanding' as const
export const PHASE_RECOGNIZER_TASK_ID = 'phase-recognition' as const

export type PhaseEvidenceSignalKind =
  | 'planCue'
  | 'agendaDisplayed'
  | 'songBoundary'
  | 'slideText'
  | 'transcriptWindow'
  | 'embeddingTerm'
  | 'serviceLifecycle'
  | 'manualAnchor'

export interface PhaseScoreComponent {
  signalKind: PhaseEvidenceSignalKind
  phase: ServicePhaseLabel
  weight: number
  evidenceId: string
}

export interface PhaseEvidenceSignal {
  kind: PhaseEvidenceSignalKind
  serviceUs: number
  evidenceId: string
  phase: Exclude<ServicePhaseLabel, 'UNCERTAIN'> | null
  score: number
  detail?: string
}

export interface PhaseCandidate {
  phase: ServicePhaseLabel
  score: number
  evidenceIds: string[]
  scoreComponents: PhaseScoreComponent[]
}

export type ServicePhaseTransitionReason =
  | 'reset'
  | 'promote'
  | 'remove'
  | 'dwell_hold'
  | 'hysteresis_hold'
  | 'abstain'
  | 'manual_anchor'
  | 'service_ended'
  | 'ignored_out_of_order'

export interface ServicePhaseInterpretation {
  phase: ServicePhaseLabel
  serviceUs: number
  confidence: number
  evidenceIds: string[]
  scoreComponents: PhaseScoreComponent[]
  recognizerVersion: typeof PHASE_RECOGNIZER_VERSION
  configVersion: string
  supersedesInterpretationId?: string | null
  transitionReason: ServicePhaseTransitionReason | null
}

export interface ServicePhaseSnapshot {
  serviceUs: number
  phase: ServicePhaseLabel
  confidence: number
  dwellUs: number
  evidenceIds: string[]
  scoreComponents: PhaseScoreComponent[]
  transitionReason: ServicePhaseTransitionReason | null
  recognizerVersion: typeof PHASE_RECOGNIZER_VERSION
  configVersion: string
  candidates: PhaseCandidate[]
}

export interface ServicePhaseTransition {
  from: ServicePhaseLabel
  to: ServicePhaseLabel
  reason: ServicePhaseTransitionReason
  serviceUs: number
  configVersion: string
}

export const phaseScoreComponentSchema = z
  .object({
    signalKind: z.enum([
      'planCue',
      'agendaDisplayed',
      'songBoundary',
      'slideText',
      'transcriptWindow',
      'embeddingTerm',
      'serviceLifecycle',
      'manualAnchor'
    ]),
    phase: z.enum(SERVICE_PHASES),
    weight: z.number(),
    evidenceId: z.string().min(1)
  })
  .strict()

export const phaseCandidateSchema = z
  .object({
    phase: z.enum(SERVICE_PHASES),
    score: z.number().min(0).max(1),
    evidenceIds: z.array(z.string().min(1)),
    scoreComponents: z.array(phaseScoreComponentSchema)
  })
  .strict()

export const servicePhaseInterpretationSchema = z
  .object({
    phase: z.enum(SERVICE_PHASES),
    serviceUs: z.number().int().nonnegative(),
    confidence: z.number().min(0).max(1),
    evidenceIds: z.array(z.string().min(1)),
    scoreComponents: z.array(phaseScoreComponentSchema),
    recognizerVersion: z.literal(PHASE_RECOGNIZER_VERSION),
    configVersion: z.string().min(1),
    supersedesInterpretationId: z.string().min(1).nullable().optional(),
    transitionReason: z
      .enum([
        'reset',
        'promote',
        'remove',
        'dwell_hold',
        'hysteresis_hold',
        'abstain',
        'manual_anchor',
        'service_ended',
        'ignored_out_of_order'
      ])
      .nullable()
  })
  .strict()
