export const AUTOMATION_LEVELS = [
  'suggestions_only',
  'auto_select_slides',
  'auto_display_lyrics',
  'auto_display_scripture',
  'fully_automatic'
] as const

export type AutomationLevel = (typeof AUTOMATION_LEVELS)[number]

export const DEFAULT_AUTOMATION_LEVEL: AutomationLevel = 'suggestions_only'

export type AutomationCapability =
  | 'suggestions'
  | 'auto_select_slides'
  | 'auto_display_lyrics'
  | 'auto_display_scripture'
  | 'fully_automatic'

const ENABLED_IN_V1: ReadonlySet<AutomationCapability> = new Set(['suggestions'])

/** v1 gate: only suggestions_only is enabled (VRS-147). */
export function isAutomationEnabled(
  level: AutomationLevel | undefined,
  capability: AutomationCapability
): boolean {
  if (!ENABLED_IN_V1.has(capability)) return false
  return (level ?? DEFAULT_AUTOMATION_LEVEL) === 'suggestions_only'
}

export function automationLevelLabel(level: AutomationLevel): string {
  switch (level) {
    case 'suggestions_only':
      return 'Suggestions only'
    case 'auto_select_slides':
      return 'Auto-select slides'
    case 'auto_display_lyrics':
      return 'Auto-display lyrics'
    case 'auto_display_scripture':
      return 'Auto-display scripture'
    case 'fully_automatic':
      return 'Fully automatic (experimental)'
    default:
      return level
  }
}
