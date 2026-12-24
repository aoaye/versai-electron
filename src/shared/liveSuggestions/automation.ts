import {
  isLyricCapabilityCalibratedPass,
  listApprovedLyricAutomationCapabilities
} from '../lyricTracking/automation/capabilityRecord'
import {
  isScriptureCapabilityCalibratedPass,
  listApprovedScriptureAutomationCapabilities
} from './scriptureCapabilityRecord'

export const AUTOMATION_LEVELS = [
  'suggestions_only',
  'auto_select_slides',
  'auto_display_lyrics',
  'auto_select_scripture',
  'auto_display_scripture',
  'fully_automatic'
] as const

export type AutomationLevel = (typeof AUTOMATION_LEVELS)[number]

export const DEFAULT_AUTOMATION_LEVEL: AutomationLevel = 'suggestions_only'

export type AutomationCapability =
  | 'suggestions'
  | 'auto_select_slides'
  | 'auto_display_lyrics'
  | 'auto_select_scripture'
  | 'auto_display_scripture'
  | 'fully_automatic'

const ENABLED_IN_V1: ReadonlySet<AutomationCapability> = new Set(['suggestions'])

function lyricCapabilityApproved(
  capability: 'auto_select_slides' | 'auto_display_lyrics'
): boolean {
  return (
    listApprovedLyricAutomationCapabilities().includes(capability) &&
    isLyricCapabilityCalibratedPass(capability)
  )
}

function scriptureCapabilityApproved(capability: 'auto_select' | 'auto_display'): boolean {
  return (
    listApprovedScriptureAutomationCapabilities().includes(capability) &&
    isScriptureCapabilityCalibratedPass(capability)
  )
}

/**
 * Central capability gate (VRS-147 + VRS-171 + VRS-216 + VRS-217 + VRS-318).
 * Lyric auto-select/display require VRS-318 approved PASS (currently empty/blocked).
 * Scripture auto-select/display require VRS-216 approved PASS (currently empty/blocked).
 */
export function isAutomationEnabled(
  level: AutomationLevel | undefined,
  capability: AutomationCapability
): boolean {
  const effective = level ?? DEFAULT_AUTOMATION_LEVEL

  if (capability === 'suggestions') {
    return (
      ENABLED_IN_V1.has('suggestions') &&
      (effective === 'suggestions_only' ||
        effective === 'auto_select_scripture' ||
        effective === 'auto_display_scripture')
    )
  }

  if (capability === 'auto_select_slides') {
    return effective === 'auto_select_slides' && lyricCapabilityApproved('auto_select_slides')
  }

  if (capability === 'auto_display_lyrics') {
    return (
      (effective === 'auto_display_lyrics' || effective === 'fully_automatic') &&
      lyricCapabilityApproved('auto_display_lyrics')
    )
  }

  if (capability === 'auto_select_scripture') {
    return effective === 'auto_select_scripture' && scriptureCapabilityApproved('auto_select')
  }

  if (capability === 'auto_display_scripture') {
    return (
      (effective === 'auto_display_scripture' || effective === 'fully_automatic') &&
      scriptureCapabilityApproved('auto_display')
    )
  }

  if (capability === 'fully_automatic') {
    return (
      effective === 'fully_automatic' &&
      lyricCapabilityApproved('auto_display_lyrics') &&
      scriptureCapabilityApproved('auto_display')
    )
  }

  return false
}

export type AutomationLevelAvailability = 'available' | 'blocked' | 'roadmap'

export function automationLevelAvailability(level: AutomationLevel): AutomationLevelAvailability {
  if (level === 'suggestions_only') return 'available'
  if (level === 'auto_select_slides') {
    return lyricCapabilityApproved('auto_select_slides') ? 'available' : 'blocked'
  }
  if (level === 'auto_display_lyrics') {
    return lyricCapabilityApproved('auto_display_lyrics') ? 'available' : 'blocked'
  }
  if (level === 'auto_select_scripture') {
    return scriptureCapabilityApproved('auto_select') ? 'available' : 'blocked'
  }
  if (level === 'auto_display_scripture') {
    return scriptureCapabilityApproved('auto_display') ? 'available' : 'blocked'
  }
  if (level === 'fully_automatic') {
    return lyricCapabilityApproved('auto_display_lyrics') &&
      scriptureCapabilityApproved('auto_display')
      ? 'available'
      : 'blocked'
  }
  return 'roadmap'
}

export function automationLevelStatusSuffix(level: AutomationLevel): string {
  switch (automationLevelAvailability(level)) {
    case 'available':
      return ''
    case 'blocked':
      return ' (unavailable — calibration blocked)'
    case 'roadmap':
      return ' (coming soon)'
    default:
      return ''
  }
}

export function automationLevelLabel(level: AutomationLevel): string {
  switch (level) {
    case 'suggestions_only':
      return 'Suggestions only'
    case 'auto_select_slides':
      return 'Auto-select slides'
    case 'auto_display_lyrics':
      return 'Auto-display lyrics'
    case 'auto_select_scripture':
      return 'Auto-select scripture'
    case 'auto_display_scripture':
      return 'Auto-display scripture'
    case 'fully_automatic':
      return 'Fully automatic (experimental)'
    default:
      return level
  }
}

export * from './scriptureCapabilityRecord'
export * from './scriptureAutomationPolicy'
export * from './scriptureAutomationExecutor'
