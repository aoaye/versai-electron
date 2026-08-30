import { stableUuid } from '../slideDocuments/stableIds'
import { cloneBuiltinDisplayTemplate } from './builtins'
import { checkDisplayTemplateCompatibility } from './compatibility'
import { cloneJson } from './clone'
import { normaliseDisplayTemplateAssignments, normaliseDisplayTemplates } from './normalize'
import type {
  DisplayContentType,
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments
} from './types'
import { DISPLAY_TEMPLATE_FORMAT_VERSION, ZERO_EDGES } from './types'

const CONTENT_TYPES: DisplayContentType[] = ['song', 'scripture', 'presentation', 'media', 'other']
const OUTPUT_IDS: DisplayOutputId[] = ['audience', 'stage', 'stream']

export function createBlankDisplayTemplate(seed = `blank:${Date.now()}`): DisplayTemplate {
  return {
    id: stableUuid(`display-template:${seed}`),
    name: 'Custom Template',
    formatVersion: DISPLAY_TEMPLATE_FORMAT_VERSION,
    isBuiltIn: false,
    revision: 1,
    referenceWidth: 1920,
    referenceHeight: 1080,
    aspectPolicy: 'scale',
    safeArea: { ...ZERO_EDGES },
    regions: [
      {
        id: stableUuid(`display-region:${seed}:body`),
        role: 'body',
        x: 5,
        y: 20,
        w: 90,
        h: 60,
        padding: { ...ZERO_EDGES },
        horizontalAlign: 'center',
        verticalAlign: 'center',
        visible: true,
        zIndex: 1,
        textStyle: { color: '#ffffff', bold: true },
        boxStyle: {},
        sizeMode: 'fixed',
        preferredSizePt: 48,
        minSizePt: 12,
        fitPriority: 'balanced'
      }
    ],
    background: { mode: 'theme' },
    splitRules: {}
  }
}

/** Duplicate any template as a custom (editable) copy with a new id. */
export function duplicateDisplayTemplate(
  template: DisplayTemplate,
  seed = `dup:${Date.now()}`
): DisplayTemplate {
  const copy = cloneJson(template)
  return {
    ...copy,
    id: stableUuid(`display-template:${seed}`),
    name: `${template.name} Copy`,
    isBuiltIn: false,
    revision: 1
  }
}

/** Duplicate a built-in before edit; returns undefined if id is unknown. */
export function duplicateBuiltinForEdit(
  builtinId: string,
  seed = `builtin-dup:${Date.now()}`
): DisplayTemplate | undefined {
  const cloned = cloneBuiltinDisplayTemplate(builtinId)
  if (!cloned) return undefined
  return duplicateDisplayTemplate(cloned, seed)
}

/**
 * Remove a custom template and rewire assignments to `replacementId`.
 * Built-ins cannot be deleted.
 */
export function deleteDisplayTemplateWithReplacement(
  templates: DisplayTemplate[],
  assignments: DisplayTemplateAssignments,
  templateId: string,
  replacementId: string
): { templates: DisplayTemplate[]; assignments: DisplayTemplateAssignments } {
  const target = templates.find((template) => template.id === templateId)
  if (!target) {
    throw new Error(`Template “${templateId}” was not found`)
  }
  if (target.isBuiltIn) {
    throw new Error('Built-in templates cannot be deleted')
  }
  if (replacementId === templateId) {
    throw new Error('Replacement template must be a different template')
  }
  const replacement = templates.find((template) => template.id === replacementId)
  if (!replacement) {
    throw new Error(`Replacement template “${replacementId}” was not found`)
  }

  const nextTemplates = templates.filter((template) => template.id !== templateId)
  const nextAssignments = rewireAssignments(assignments, templateId, replacementId)
  return {
    templates: normaliseDisplayTemplates(nextTemplates),
    assignments: normaliseDisplayTemplateAssignments(nextAssignments)
  }
}

export function rewireAssignments(
  assignments: DisplayTemplateAssignments,
  fromId: string,
  toId: string
): DisplayTemplateAssignments {
  const defaults: DisplayTemplateAssignments['defaults'] = { ...assignments.defaults }
  for (const type of CONTENT_TYPES) {
    if (defaults[type] === fromId) defaults[type] = toId
  }
  const byOutput: NonNullable<DisplayTemplateAssignments['byOutput']> = {
    ...(assignments.byOutput ?? {})
  }
  for (const output of OUTPUT_IDS) {
    const row = byOutput[output]
    if (!row) continue
    const nextRow = { ...row }
    for (const type of CONTENT_TYPES) {
      if (nextRow[type] === fromId) nextRow[type] = toId
    }
    byOutput[output] = nextRow
  }
  return {
    defaults,
    byOutput,
    ...(assignments.paginationAuthority
      ? { paginationAuthority: assignments.paginationAuthority }
      : {})
  }
}

export function exportDisplayTemplateJson(template: DisplayTemplate): string {
  return JSON.stringify(cloneJson(template), null, 2)
}

export function importDisplayTemplateJson(
  raw: string,
  seed = `import:${Date.now()}`
): { ok: true; template: DisplayTemplate } | { ok: false; message: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return { ok: false, message: 'Import JSON is malformed' }
  }
  const checked = checkDisplayTemplateCompatibility(parsed)
  if (!checked.ok) {
    return { ok: false, message: checked.message }
  }
  const normalised = normaliseDisplayTemplates([checked.value])[0]
  if (!normalised) {
    return { ok: false, message: 'Imported template could not be normalised' }
  }
  // Always land as a custom template with a fresh id so built-ins are never overwritten.
  return {
    ok: true,
    template: {
      ...normalised,
      id: stableUuid(`display-template:${seed}`),
      isBuiltIn: false,
      name: normalised.name || 'Imported Template',
      revision: 1
    }
  }
}

/** Whether an assignment cell inherits the content-type default (no output override). */
export function isAssignmentInherited(
  assignments: DisplayTemplateAssignments,
  contentType: DisplayContentType,
  outputId: DisplayOutputId
): boolean {
  const override = assignments.byOutput?.[outputId]?.[contentType]
  return override === undefined
}

export function resolveAssignmentCell(
  assignments: DisplayTemplateAssignments,
  contentType: DisplayContentType,
  outputId: DisplayOutputId
): { templateId: string | undefined; inherited: boolean } {
  const override = assignments.byOutput?.[outputId]?.[contentType]
  if (typeof override === 'string' && override) {
    return { templateId: override, inherited: false }
  }
  return { templateId: assignments.defaults[contentType], inherited: true }
}

export function setAssignmentOverride(
  assignments: DisplayTemplateAssignments,
  contentType: DisplayContentType,
  outputId: DisplayOutputId,
  templateId: string | null
): DisplayTemplateAssignments {
  const byOutput: NonNullable<DisplayTemplateAssignments['byOutput']> = {
    ...(assignments.byOutput ?? {})
  }
  const row = { ...(byOutput[outputId] ?? {}) }
  if (templateId === null) {
    delete row[contentType]
  } else {
    row[contentType] = templateId
  }
  if (Object.keys(row).length === 0) {
    delete byOutput[outputId]
  } else {
    byOutput[outputId] = row
  }
  return {
    defaults: { ...assignments.defaults },
    byOutput,
    ...(assignments.paginationAuthority
      ? { paginationAuthority: assignments.paginationAuthority }
      : {})
  }
}

export function setAssignmentDefault(
  assignments: DisplayTemplateAssignments,
  contentType: DisplayContentType,
  templateId: string
): DisplayTemplateAssignments {
  return {
    defaults: { ...assignments.defaults, [contentType]: templateId },
    byOutput: assignments.byOutput ? { ...assignments.byOutput } : undefined,
    ...(assignments.paginationAuthority
      ? { paginationAuthority: assignments.paginationAuthority }
      : {})
  }
}

const KNOWN_FONT_IDS = new Set(['sans', 'serif', 'mono', 'outfit', 'playfair'])

export function findMissingFonts(template: DisplayTemplate): string[] {
  const missing = new Set<string>()
  for (const region of template.regions) {
    const family = region.textStyle.fontFamily
    if (!family) continue
    if (!KNOWN_FONT_IDS.has(family) && !family.includes(',')) {
      // Treat unknown single-token families as potentially missing (warning only).
      if (!/^[a-zA-Z0-9 _-]+$/.test(family) || family.length < 2) {
        missing.add(family)
      } else if (!KNOWN_FONT_IDS.has(family.toLowerCase())) {
        // Custom CSS family strings with spaces are allowed; single tokens outside known set warn.
        if (!family.includes(' ')) missing.add(family)
      }
    }
  }
  return Array.from(missing)
}
