import { BUILTIN_TEMPLATE_IDS, cloneBuiltinDisplayTemplate } from './builtins'
import {
  defaultDisplayTemplateAssignments,
  normaliseDisplayTemplateAssignments,
  normaliseDisplayTemplates
} from './normalize'
import type {
  DisplayTemplate,
  DisplayTemplateAssignments,
  DisplayTemplateBackground,
  TemplateEdges
} from './types'

export type LegacyDisplaySettingsInput = {
  scriptureLayout?: unknown
  scriptureFont?: unknown
  scriptureBackground?: unknown
  scriptureBackgroundCustomColor?: unknown
  displayTemplates?: unknown
  displayTemplateAssignments?: unknown
  outputs?: unknown
}

export type LegacyDisplayMigrationResult = {
  displayTemplates: DisplayTemplate[]
  displayTemplateAssignments: DisplayTemplateAssignments
  /** True when legacy keys were present and converted. */
  didMigrate: boolean
  /**
   * Patch to persist: templates/assignments plus `clearKeys` for consumed legacy fields.
   * Use `clearKeys` (not `undefined` values) — Electron IPC structured-clone drops
   * undefined own properties, so main would never delete them from electron-store.
   */
  persistPatch: {
    displayTemplates: DisplayTemplate[]
    displayTemplateAssignments: DisplayTemplateAssignments
    clearKeys?: string[]
    outputs?: Record<string, Record<string, unknown>>
  }
}

/** Legacy AppSettings keys consumed by display-template migration (VRS-118). */
export const LEGACY_DISPLAY_SETTING_KEYS = [
  'scriptureLayout',
  'scriptureFont',
  'scriptureBackground',
  'scriptureBackgroundCustomColor'
] as const

function isLowerThirdLayout(layout: unknown): boolean {
  return layout === 'lower-third'
}

function readMargins(profile: Record<string, unknown>): number | undefined {
  const margins = profile.margins
  return typeof margins === 'number' && Number.isFinite(margins) ? margins : undefined
}

function uniformPadding(value: number): TemplateEdges {
  return { top: value, right: value, bottom: value, left: value }
}

function applyFontToTemplate(template: DisplayTemplate, font: string): void {
  for (const region of template.regions) {
    if (region.role === 'body' || region.role === 'reference') {
      region.textStyle = { ...region.textStyle, fontFamily: font }
    }
  }
}

function mapScriptureBackground(mode: unknown, customColor: unknown): DisplayTemplateBackground {
  if (mode === 'black') return { mode: 'black' }
  if (mode === 'green') return { mode: 'green' }
  if (mode === 'custom') {
    return {
      mode: 'custom',
      color: typeof customColor === 'string' && customColor ? customColor : '#1e293b'
    }
  }
  return { mode: 'theme' }
}

function applyBodyPadding(template: DisplayTemplate, padding: TemplateEdges): void {
  const body = template.regions.find((r) => r.role === 'body')
  if (body) body.padding = { ...padding }
}

/**
 * Map legacy scriptureLayout / OutputProfile.layout / raw margins onto display templates.
 * Reads untyped stored `margins` even though the field was removed from OutputProfile in VRS-097.
 */
export function migrateLegacyDisplaySettings(
  input: LegacyDisplaySettingsInput
): LegacyDisplayMigrationResult {
  const hadLegacyScriptureKeys =
    input.scriptureLayout !== undefined ||
    input.scriptureFont !== undefined ||
    input.scriptureBackground !== undefined ||
    input.scriptureBackgroundCustomColor !== undefined

  const templates = normaliseDisplayTemplates(
    Array.isArray(input.displayTemplates)
      ? (input.displayTemplates as DisplayTemplate[])
      : undefined
  )
  const assignments = normaliseDisplayTemplateAssignments(
    input.displayTemplateAssignments as DisplayTemplateAssignments | undefined
  )

  let didMigrate = false
  const outputsPatch: Record<string, Record<string, unknown>> = {}

  const scriptureIsLower = isLowerThirdLayout(input.scriptureLayout)
  const scriptureId = scriptureIsLower
    ? BUILTIN_TEMPLATE_IDS.scriptureLowerThird
    : BUILTIN_TEMPLATE_IDS.scriptureFullscreen

  if (input.scriptureLayout !== undefined) {
    assignments.defaults.scripture = scriptureId
    didMigrate = true
  }

  const needsStyleOverlay =
    (typeof input.scriptureFont === 'string' && input.scriptureFont) ||
    input.scriptureBackground !== undefined ||
    input.scriptureBackgroundCustomColor !== undefined

  // Overlay font/background onto a customised copy of the scripture built-in when legacy style set.
  if (needsStyleOverlay) {
    const baseId =
      assignments.defaults.scripture === BUILTIN_TEMPLATE_IDS.scriptureLowerThird ||
      scriptureIsLower
        ? BUILTIN_TEMPLATE_IDS.scriptureLowerThird
        : BUILTIN_TEMPLATE_IDS.scriptureFullscreen
    const customId = `${baseId}-migrated`
    let custom = templates.find((t) => t.id === customId)
    if (!custom) {
      custom = cloneBuiltinDisplayTemplate(baseId)!
      custom.id = customId
      custom.name = `${custom.name} (migrated)`
      custom.isBuiltIn = false
      templates.push(custom)
    }
    if (typeof input.scriptureFont === 'string' && input.scriptureFont) {
      applyFontToTemplate(custom, input.scriptureFont)
    }
    if (
      input.scriptureBackground !== undefined ||
      input.scriptureBackgroundCustomColor !== undefined
    ) {
      custom.background = mapScriptureBackground(
        input.scriptureBackground,
        input.scriptureBackgroundCustomColor
      )
    }
    assignments.defaults.scripture = customId
    didMigrate = true
  }

  const rawOutputs = input.outputs
  if (rawOutputs && typeof rawOutputs === 'object' && !Array.isArray(rawOutputs)) {
    for (const outputId of ['audience', 'stage', 'stream'] as const) {
      const profile = (rawOutputs as Record<string, unknown>)[outputId]
      if (!profile || typeof profile !== 'object' || Array.isArray(profile)) continue
      const record = { ...(profile as Record<string, unknown>) }
      const layout = record.layout
      const margins = readMargins(record)

      if (layout !== undefined || margins !== undefined) {
        didMigrate = true
      }

      if (isLowerThirdLayout(layout)) {
        const nonScriptureId = BUILTIN_TEMPLATE_IDS.lowerThird
        assignments.byOutput = assignments.byOutput ?? {}
        assignments.byOutput[outputId] = {
          ...(assignments.byOutput[outputId] ?? {}),
          song: nonScriptureId,
          presentation: nonScriptureId,
          media: nonScriptureId,
          other: nonScriptureId
        }
      } else if (layout === 'full' || layout === 'fullscreen') {
        const nonScriptureId =
          outputId === 'stage'
            ? BUILTIN_TEMPLATE_IDS.stageConfidence
            : BUILTIN_TEMPLATE_IDS.presentationFullscreen
        assignments.byOutput = assignments.byOutput ?? {}
        assignments.byOutput[outputId] = {
          ...(assignments.byOutput[outputId] ?? {}),
          song: nonScriptureId,
          presentation: nonScriptureId,
          media: nonScriptureId,
          other: nonScriptureId
        }
      }

      if (margins !== undefined) {
        const targetId =
          assignments.byOutput?.[outputId]?.presentation ??
          assignments.defaults.presentation ??
          BUILTIN_TEMPLATE_IDS.presentationFullscreen
        const customId = `${targetId}-margins-${outputId}`
        let custom = templates.find((t) => t.id === customId)
        if (!custom) {
          custom = cloneBuiltinDisplayTemplate(
            targetId.startsWith(BUILTIN_TEMPLATE_IDS.lowerThird)
              ? BUILTIN_TEMPLATE_IDS.lowerThird
              : targetId.startsWith(BUILTIN_TEMPLATE_IDS.stageConfidence)
                ? BUILTIN_TEMPLATE_IDS.stageConfidence
                : BUILTIN_TEMPLATE_IDS.presentationFullscreen
          )!
          custom.id = customId
          custom.name = `${custom.name} (${outputId} margins)`
          custom.isBuiltIn = false
          templates.push(custom)
        }
        applyBodyPadding(custom, uniformPadding(margins))
        assignments.byOutput = assignments.byOutput ?? {}
        assignments.byOutput[outputId] = {
          ...(assignments.byOutput[outputId] ?? {}),
          song: customId,
          presentation: customId,
          media: customId,
          other: customId
        }
      }

      delete record.layout
      delete record.margins
      outputsPatch[outputId] = record
    }
  }

  // Already-migrated settings with templates but no legacy keys: still normalise.
  if (!didMigrate && Array.isArray(input.displayTemplates) && input.displayTemplates.length > 0) {
    return {
      displayTemplates: templates,
      displayTemplateAssignments: assignments,
      didMigrate: false,
      persistPatch: {
        displayTemplates: templates,
        displayTemplateAssignments: assignments
      }
    }
  }

  if (!didMigrate && !input.displayTemplates) {
    // Fresh install: seed defaults without clearing anything.
    const seeded = normaliseDisplayTemplates(undefined)
    const seededAssignments = defaultDisplayTemplateAssignments()
    return {
      displayTemplates: seeded,
      displayTemplateAssignments: seededAssignments,
      didMigrate: false,
      persistPatch: {
        displayTemplates: seeded,
        displayTemplateAssignments: seededAssignments
      }
    }
  }

  const persistPatch: LegacyDisplayMigrationResult['persistPatch'] = {
    displayTemplates: templates,
    displayTemplateAssignments: assignments
  }

  if (hadLegacyScriptureKeys) {
    persistPatch.clearKeys = [...LEGACY_DISPLAY_SETTING_KEYS]
  }

  if (Object.keys(outputsPatch).length > 0) {
    persistPatch.outputs = outputsPatch
  }

  return {
    displayTemplates: templates,
    displayTemplateAssignments: assignments,
    didMigrate,
    persistPatch
  }
}
