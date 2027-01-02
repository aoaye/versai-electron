import type { StageProfile, StageWidget } from './types'
import {
  DEFAULT_STAGE_CHORD_WIDGET_OPTIONS,
  STAGE_PROFILE_FORMAT_VERSION,
  ZERO_STAGE_EDGES
} from './types'

function widget(
  seed: string,
  type: StageWidget['type'],
  bounds: Pick<StageWidget, 'x' | 'y' | 'w' | 'h' | 'zIndex'>,
  extras: Partial<
    Pick<
      StageWidget,
      | 'textStyle'
      | 'boxStyle'
      | 'overflow'
      | 'emptyPolicy'
      | 'emptyLabel'
      | 'degradationPolicy'
      | 'visible'
      | 'chordOptions'
    >
  > = {}
): StageWidget {
  return {
    // Deterministic ids — builtins load at settingsStore module init (no TextEncoder).
    id: `stage-widget:${seed}:${type}`,
    type,
    ...bounds,
    visible: extras.visible !== false,
    textStyle: extras.textStyle ?? { color: '#ffffff', bold: true },
    boxStyle: extras.boxStyle ?? {},
    overflow: extras.overflow ?? 'ellipsis',
    emptyPolicy: extras.emptyPolicy ?? 'hide',
    emptyLabel: extras.emptyLabel,
    degradationPolicy: extras.degradationPolicy ?? 'hide',
    ...(type === 'chords'
      ? { chordOptions: extras.chordOptions ?? { ...DEFAULT_STAGE_CHORD_WIDGET_OPTIONS } }
      : {})
  }
}

/** Default Stage Confidence profile — matches pre-VRS-176 StageApp chrome. */
export function createLegacyStageConfidenceProfile(
  seed = 'builtin:stage-confidence'
): StageProfile {
  return {
    id: 'builtin:stage-confidence',
    name: 'Stage Confidence',
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    isBuiltIn: true,
    revision: 1,
    referenceWidth: 1920,
    referenceHeight: 1080,
    safeArea: { ...ZERO_STAGE_EDGES },
    background: { mode: 'black' },
    widgets: [
      widget(
        seed,
        'countdown',
        { x: 2, y: 2, w: 28, h: 12, zIndex: 20 },
        {
          textStyle: { color: '#3b82f6', bold: true, fontFamily: 'monospace', fontSize: 36 },
          emptyPolicy: 'hide'
        }
      ),
      widget(
        seed,
        'wall_clock',
        { x: 70, y: 2, w: 28, h: 12, zIndex: 20 },
        {
          textStyle: {
            color: 'rgba(255,255,255,0.5)',
            bold: true,
            fontFamily: 'monospace',
            fontSize: 36
          },
          emptyPolicy: 'hide'
        }
      ),
      widget(
        seed,
        'current_slide',
        { x: 5, y: 18, w: 90, h: 68, zIndex: 10 },
        {
          textStyle: { color: '#ffffff', bold: true, fontSize: 56 },
          emptyPolicy: 'hide'
        }
      ),
      widget(
        seed,
        'operator_message',
        { x: 4, y: 88, w: 92, h: 10, zIndex: 40 },
        {
          textStyle: { color: '#fbbf24', bold: true, fontSize: 28 },
          emptyPolicy: 'hide',
          degradationPolicy: 'show_degraded'
        }
      )
    ]
  }
}

export function createWorshipLeaderPreset(seed = 'builtin:worship-leader'): StageProfile {
  return {
    id: 'builtin:worship-leader',
    name: 'Worship Leader',
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    isBuiltIn: true,
    revision: 1,
    referenceWidth: 1920,
    referenceHeight: 1080,
    safeArea: { top: 2, right: 2, bottom: 2, left: 2 },
    background: { mode: 'black' },
    widgets: [
      widget(seed, 'countdown', { x: 2, y: 2, w: 22, h: 10, zIndex: 30 }),
      widget(
        seed,
        'wall_clock',
        { x: 76, y: 2, w: 22, h: 10, zIndex: 30 },
        {
          textStyle: { color: 'rgba(255,255,255,0.55)', bold: true, fontFamily: 'monospace' }
        }
      ),
      widget(
        seed,
        'current_slide',
        { x: 4, y: 14, w: 92, h: 48, zIndex: 10 },
        {
          textStyle: { color: '#ffffff', bold: true, fontSize: 48 }
        }
      ),
      widget(
        seed,
        'next_slide',
        { x: 4, y: 66, w: 60, h: 28, zIndex: 10 },
        {
          textStyle: { color: 'rgba(255,255,255,0.7)', bold: false, fontSize: 28 },
          emptyPolicy: 'placeholder',
          emptyLabel: 'End of deck'
        }
      ),
      widget(
        seed,
        'next_section',
        { x: 66, y: 66, w: 30, h: 28, zIndex: 10 },
        {
          textStyle: { color: 'rgba(255,255,255,0.55)', fontSize: 22 },
          emptyPolicy: 'placeholder',
          emptyLabel: 'No next section'
        }
      )
    ]
  }
}

export function createSpeakerPreset(seed = 'builtin:speaker'): StageProfile {
  return {
    id: 'builtin:speaker',
    name: 'Speaker',
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    isBuiltIn: true,
    revision: 1,
    referenceWidth: 1920,
    referenceHeight: 1080,
    safeArea: { ...ZERO_STAGE_EDGES },
    background: { mode: 'black' },
    widgets: [
      widget(
        seed,
        'wall_clock',
        { x: 76, y: 2, w: 22, h: 10, zIndex: 20 },
        {
          textStyle: { color: 'rgba(255,255,255,0.55)', bold: true, fontFamily: 'monospace' }
        }
      ),
      widget(
        seed,
        'current_slide',
        { x: 4, y: 14, w: 60, h: 70, zIndex: 10 },
        {
          textStyle: { color: '#ffffff', bold: true, fontSize: 44 }
        }
      ),
      widget(
        seed,
        'speaker_notes',
        { x: 66, y: 14, w: 30, h: 70, zIndex: 10 },
        {
          textStyle: { color: 'rgba(255,255,255,0.75)', bold: false, fontSize: 22 },
          emptyPolicy: 'placeholder',
          emptyLabel: 'No notes'
        }
      ),
      widget(
        seed,
        'scripture_reference',
        { x: 4, y: 86, w: 60, h: 10, zIndex: 15 },
        {
          textStyle: { color: 'rgba(255,255,255,0.6)', fontSize: 20 },
          emptyPolicy: 'hide'
        }
      )
    ]
  }
}

export function createProductionPreset(seed = 'builtin:production'): StageProfile {
  return {
    id: 'builtin:production',
    name: 'Production',
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    isBuiltIn: true,
    revision: 1,
    referenceWidth: 1920,
    referenceHeight: 1080,
    safeArea: { top: 2, right: 2, bottom: 2, left: 2 },
    background: { mode: 'black' },
    widgets: [
      widget(seed, 'countdown', { x: 2, y: 2, w: 18, h: 10, zIndex: 30 }),
      widget(
        seed,
        'service_elapsed',
        { x: 22, y: 2, w: 20, h: 10, zIndex: 30 },
        {
          textStyle: { color: 'rgba(255,255,255,0.7)', bold: true, fontFamily: 'monospace' },
          emptyPolicy: 'placeholder',
          emptyLabel: '—',
          degradationPolicy: 'show_degraded'
        }
      ),
      widget(
        seed,
        'wall_clock',
        { x: 78, y: 2, w: 20, h: 10, zIndex: 30 },
        {
          textStyle: { color: 'rgba(255,255,255,0.55)', bold: true, fontFamily: 'monospace' }
        }
      ),
      widget(
        seed,
        'operator_message',
        { x: 2, y: 14, w: 96, h: 10, zIndex: 40 },
        {
          textStyle: { color: '#fbbf24', bold: true, fontSize: 24 },
          emptyPolicy: 'hide',
          degradationPolicy: 'show_degraded'
        }
      ),
      widget(
        seed,
        'current_slide',
        { x: 2, y: 26, w: 58, h: 50, zIndex: 10 },
        {
          textStyle: { color: '#ffffff', bold: true, fontSize: 40 }
        }
      ),
      widget(
        seed,
        'next_slide',
        { x: 62, y: 26, w: 36, h: 28, zIndex: 10 },
        {
          textStyle: { color: 'rgba(255,255,255,0.7)', fontSize: 24 },
          emptyPolicy: 'placeholder',
          emptyLabel: '—'
        }
      ),
      widget(
        seed,
        'next_section',
        { x: 62, y: 56, w: 36, h: 20, zIndex: 10 },
        {
          textStyle: { color: 'rgba(255,255,255,0.55)', fontSize: 20 },
          emptyPolicy: 'placeholder',
          emptyLabel: '—'
        }
      ),
      widget(
        seed,
        'scripture_reference',
        { x: 2, y: 80, w: 58, h: 8, zIndex: 15 },
        {
          emptyPolicy: 'hide'
        }
      ),
      widget(
        seed,
        'speaker_notes',
        { x: 2, y: 90, w: 96, h: 8, zIndex: 15 },
        {
          textStyle: { color: 'rgba(255,255,255,0.5)', fontSize: 16 },
          emptyPolicy: 'hide'
        }
      )
    ]
  }
}

export const BUILTIN_STAGE_PROFILE_IDS = [
  'builtin:stage-confidence',
  'builtin:worship-leader',
  'builtin:speaker',
  'builtin:production'
] as const

export function listBuiltinStageProfiles(): StageProfile[] {
  return [
    createLegacyStageConfidenceProfile(),
    createWorshipLeaderPreset(),
    createSpeakerPreset(),
    createProductionPreset()
  ]
}

export function cloneBuiltinStageProfile(id: string): StageProfile | undefined {
  return listBuiltinStageProfiles().find((p) => p.id === id)
}
