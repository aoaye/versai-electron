import { BUILTIN_DISPLAY_TEMPLATES, BUILTIN_TEMPLATE_IDS } from './builtins'
import { cloneJson } from './clone'
import { checkDisplayTemplateCompatibility } from './compatibility'
import type {
  DisplayAspectFamily,
  DisplayAspectTarget,
  DisplayContentType,
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments,
  DisplayTemplateRegion,
  DisplayTemplateRegionOverride,
  DisplayTemplateVariant,
  TemplateEdges
} from './types'
import { DISPLAY_TEMPLATE_FORMAT_VERSION, ZERO_EDGES } from './types'

const CONTENT_TYPES: DisplayContentType[] = ['song', 'scripture', 'presentation', 'media', 'other']

function normaliseEdges(raw: unknown, fallback: TemplateEdges = ZERO_EDGES): TemplateEdges {
  if (!raw || typeof raw !== 'object') return { ...fallback }
  const e = raw as Partial<TemplateEdges>
  return {
    top: typeof e.top === 'number' ? e.top : fallback.top,
    right: typeof e.right === 'number' ? e.right : fallback.right,
    bottom: typeof e.bottom === 'number' ? e.bottom : fallback.bottom,
    left: typeof e.left === 'number' ? e.left : fallback.left
  }
}

function normaliseRegion(raw: unknown, index: number): DisplayTemplateRegion | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<DisplayTemplateRegion>
  if (typeof r.id !== 'string' || !r.id) return null
  if (typeof r.role !== 'string') return null
  return {
    id: r.id,
    role: r.role,
    x: typeof r.x === 'number' ? r.x : 0,
    y: typeof r.y === 'number' ? r.y : 0,
    w: typeof r.w === 'number' ? r.w : 100,
    h: typeof r.h === 'number' ? r.h : 100,
    padding: normaliseEdges(r.padding),
    horizontalAlign:
      r.horizontalAlign === 'start' || r.horizontalAlign === 'end' ? r.horizontalAlign : 'center',
    verticalAlign:
      r.verticalAlign === 'start' || r.verticalAlign === 'end' ? r.verticalAlign : 'center',
    visible: r.visible !== false,
    zIndex: typeof r.zIndex === 'number' ? r.zIndex : index,
    textStyle: r.textStyle && typeof r.textStyle === 'object' ? { ...r.textStyle } : {},
    boxStyle: r.boxStyle && typeof r.boxStyle === 'object' ? { ...r.boxStyle } : {},
    sizeMode: r.sizeMode === 'auto-fit' ? 'auto-fit' : 'fixed',
    preferredSizePt: typeof r.preferredSizePt === 'number' ? r.preferredSizePt : 32,
    minSizePt: typeof r.minSizePt === 'number' ? r.minSizePt : 12,
    fitPriority:
      r.fitPriority === 'preserve-font' || r.fitPriority === 'minimize-pages'
        ? r.fitPriority
        : 'balanced'
  }
}

const ASPECT_FAMILIES: DisplayAspectFamily[] = [
  '16:9',
  '16:10',
  '4:3',
  'portrait',
  'ultrawide',
  'custom'
]

function normaliseAspectTarget(raw: unknown): DisplayAspectTarget | null {
  if (!raw || typeof raw !== 'object') return null
  const t = raw as Partial<DisplayAspectTarget>
  if (!ASPECT_FAMILIES.includes(t.family as DisplayAspectFamily)) return null
  const family = t.family as DisplayAspectFamily
  if (family === 'custom') {
    return {
      family: 'custom',
      width: typeof t.width === 'number' && t.width > 0 ? t.width : 1920,
      height: typeof t.height === 'number' && t.height > 0 ? t.height : 1080
    }
  }
  return { family }
}

function normaliseRegionOverride(raw: unknown): DisplayTemplateRegionOverride | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<DisplayTemplateRegionOverride>
  if (typeof r.id !== 'string' || !r.id) return null
  const override: DisplayTemplateRegionOverride = { id: r.id }
  const baseKeys: (keyof Omit<DisplayTemplateRegion, 'id'>)[] = [
    'role',
    'x',
    'y',
    'w',
    'h',
    'padding',
    'horizontalAlign',
    'verticalAlign',
    'visible',
    'zIndex',
    'textStyle',
    'boxStyle',
    'sizeMode',
    'preferredSizePt',
    'minSizePt',
    'fitPriority'
  ]
  for (const key of baseKeys) {
    if (r[key] !== undefined) {
      ;(override as Record<string, unknown>)[key] = r[key]
    }
  }
  return override
}

function normaliseVariant(raw: unknown, index: number): DisplayTemplateVariant | null {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Partial<DisplayTemplateVariant>
  const target = normaliseAspectTarget(v.target)
  if (!target) return null
  const id = typeof v.id === 'string' && v.id ? v.id : `variant-${index}`
  const regionOverrides = Array.isArray(v.regionOverrides)
    ? v.regionOverrides
        .map(normaliseRegionOverride)
        .filter((o): o is DisplayTemplateRegionOverride => o !== null)
    : []
  const variant: DisplayTemplateVariant = {
    id,
    target,
    regionOverrides
  }
  if (typeof v.name === 'string') variant.name = v.name
  if (v.safeArea) variant.safeArea = normaliseEdges(v.safeArea)
  if (
    v.aspectPolicy === 'scale' ||
    v.aspectPolicy === 'letterbox' ||
    v.aspectPolicy === 'crop' ||
    v.aspectPolicy === 'variant-required'
  ) {
    variant.aspectPolicy = v.aspectPolicy
  }
  if (typeof v.referenceWidth === 'number') variant.referenceWidth = v.referenceWidth
  if (typeof v.referenceHeight === 'number') variant.referenceHeight = v.referenceHeight
  if (v.background && typeof v.background === 'object') {
    variant.background = v.background as DisplayTemplate['background']
  }
  if (v.splitRules && typeof v.splitRules === 'object') variant.splitRules = { ...v.splitRules }
  return variant
}

function normaliseOneTemplate(raw: unknown): DisplayTemplate | null {
  const checked = checkDisplayTemplateCompatibility(raw)
  if (!checked.ok) {
    // Allow built-ins / stored records that already match current version shape loosely
    if (!raw || typeof raw !== 'object') return null
    const candidate = raw as Partial<DisplayTemplate>
    if (
      typeof candidate.formatVersion === 'number' &&
      candidate.formatVersion !== DISPLAY_TEMPLATE_FORMAT_VERSION
    ) {
      return null
    }
  }

  const t = raw as Partial<DisplayTemplate>
  if (typeof t.id !== 'string' || !t.id) return null
  const regions = Array.isArray(t.regions)
    ? t.regions.map(normaliseRegion).filter((r): r is DisplayTemplateRegion => r !== null)
    : []
  const variants = Array.isArray(t.variants)
    ? t.variants.map(normaliseVariant).filter((v): v is DisplayTemplateVariant => v !== null)
    : undefined

  return {
    id: t.id,
    name: typeof t.name === 'string' ? t.name : t.id,
    formatVersion: DISPLAY_TEMPLATE_FORMAT_VERSION,
    isBuiltIn: Boolean(t.isBuiltIn),
    revision: typeof t.revision === 'number' ? t.revision : 1,
    referenceWidth: typeof t.referenceWidth === 'number' ? t.referenceWidth : 1920,
    referenceHeight: typeof t.referenceHeight === 'number' ? t.referenceHeight : 1080,
    aspectPolicy:
      t.aspectPolicy === 'letterbox' ||
      t.aspectPolicy === 'crop' ||
      t.aspectPolicy === 'variant-required'
        ? t.aspectPolicy
        : 'scale',
    safeArea: normaliseEdges(t.safeArea),
    regions,
    background:
      t.background && typeof t.background === 'object'
        ? (t.background as DisplayTemplate['background'])
        : { mode: 'theme' },
    splitRules: t.splitRules && typeof t.splitRules === 'object' ? { ...t.splitRules } : {},
    ...(variants && variants.length > 0 ? { variants } : {})
  }
}

export function defaultDisplayTemplateAssignments(): DisplayTemplateAssignments {
  return {
    defaults: {
      scripture: BUILTIN_TEMPLATE_IDS.scriptureFullscreen,
      song: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      media: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      other: BUILTIN_TEMPLATE_IDS.presentationFullscreen
    },
    byOutput: {
      stage: {
        song: BUILTIN_TEMPLATE_IDS.stageConfidence,
        presentation: BUILTIN_TEMPLATE_IDS.stageConfidence,
        media: BUILTIN_TEMPLATE_IDS.stageConfidence,
        other: BUILTIN_TEMPLATE_IDS.stageConfidence
      },
      stream: {
        song: BUILTIN_TEMPLATE_IDS.lowerThird,
        presentation: BUILTIN_TEMPLATE_IDS.lowerThird,
        media: BUILTIN_TEMPLATE_IDS.lowerThird,
        other: BUILTIN_TEMPLATE_IDS.lowerThird
      }
    }
  }
}

export function normaliseDisplayTemplateAssignments(
  loaded: DisplayTemplateAssignments | undefined
): DisplayTemplateAssignments {
  const defaults = defaultDisplayTemplateAssignments()
  if (!loaded || typeof loaded !== 'object') return defaults

  const nextDefaults: DisplayTemplateAssignments['defaults'] = { ...defaults.defaults }
  if (loaded.defaults && typeof loaded.defaults === 'object') {
    for (const type of CONTENT_TYPES) {
      const id = loaded.defaults[type]
      if (typeof id === 'string' && id) nextDefaults[type] = id
    }
  }

  const byOutput: NonNullable<DisplayTemplateAssignments['byOutput']> = {
    ...(defaults.byOutput ?? {})
  }
  if (loaded.byOutput && typeof loaded.byOutput === 'object') {
    for (const output of ['audience', 'stage', 'stream'] as const) {
      const row = loaded.byOutput[output]
      if (!row || typeof row !== 'object') continue
      byOutput[output] = { ...(byOutput[output] ?? {}) }
      for (const type of CONTENT_TYPES) {
        const id = row[type]
        if (typeof id === 'string' && id) {
          byOutput[output]![type] = id
        }
      }
    }
  }

  const paginationAuthority: DisplayOutputId | undefined =
    loaded.paginationAuthority === 'audience' ||
    loaded.paginationAuthority === 'stage' ||
    loaded.paginationAuthority === 'stream'
      ? loaded.paginationAuthority
      : undefined

  return {
    defaults: nextDefaults,
    byOutput,
    ...(paginationAuthority ? { paginationAuthority } : {})
  }
}

/**
 * Ensure built-ins are always present; merge custom templates; drop unsupported versions.
 */
export function normaliseDisplayTemplates(
  loaded: DisplayTemplate[] | undefined
): DisplayTemplate[] {
  const byId = new Map<string, DisplayTemplate>()

  for (const builtin of BUILTIN_DISPLAY_TEMPLATES) {
    byId.set(builtin.id, cloneJson(builtin))
  }

  if (Array.isArray(loaded)) {
    for (const raw of loaded) {
      const normalised = normaliseOneTemplate(raw)
      if (!normalised) continue
      if (normalised.isBuiltIn && byId.has(normalised.id)) {
        // Keep shipped builtin shape; allow background/font customisations via migrate overlay only.
        continue
      }
      byId.set(normalised.id, normalised)
    }
  }

  return Array.from(byId.values())
}
