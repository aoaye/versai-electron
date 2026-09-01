import { isStageWidgetType } from './registry'
import type {
  StageEdges,
  StageProfile,
  StageProfileBackground,
  StageProfileLibrary,
  StageWidget,
  StageWidgetEmptyPolicy,
  StageWidgetOverflow
} from './types'
import {
  DEFAULT_STAGE_CHORD_WIDGET_OPTIONS,
  STAGE_PROFILE_FORMAT_VERSION,
  ZERO_STAGE_EDGES
} from './types'
import { normalizeChordWidgetOptions } from './chordWidget'

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function clampPercent(value: number): number {
  if (value < 0) return 0
  if (value > 100) return 100
  return value
}

function readEdges(raw: unknown, fallback: StageEdges = ZERO_STAGE_EDGES): StageEdges {
  if (!raw || typeof raw !== 'object') return { ...fallback }
  const o = raw as Record<string, unknown>
  return {
    top: isFiniteNumber(o.top) ? o.top : fallback.top,
    right: isFiniteNumber(o.right) ? o.right : fallback.right,
    bottom: isFiniteNumber(o.bottom) ? o.bottom : fallback.bottom,
    left: isFiniteNumber(o.left) ? o.left : fallback.left
  }
}

function readBackground(raw: unknown): StageProfileBackground {
  if (!raw || typeof raw !== 'object') return { mode: 'black' }
  const o = raw as Record<string, unknown>
  if (o.mode === 'transparent') return { mode: 'transparent' }
  if (o.mode === 'custom' && typeof o.color === 'string' && o.color.length > 0) {
    return { mode: 'custom', color: o.color }
  }
  return { mode: 'black' }
}

function readOverflow(raw: unknown): StageWidgetOverflow {
  if (raw === 'ellipsis' || raw === 'shrink' || raw === 'clip') return raw
  return 'ellipsis'
}

function readEmptyPolicy(raw: unknown): StageWidgetEmptyPolicy {
  return raw === 'placeholder' ? 'placeholder' : 'hide'
}

function readDegradationPolicy(raw: unknown): StageWidget['degradationPolicy'] {
  return raw === 'show_degraded' ? 'show_degraded' : 'hide'
}

export type StageProfileValidationIssue = {
  path: string
  message: string
}

export function validateStageWidget(
  raw: unknown,
  path = 'widget'
): { ok: true; widget: StageWidget } | { ok: false; issues: StageProfileValidationIssue[] } {
  const issues: StageProfileValidationIssue[] = []
  if (!raw || typeof raw !== 'object') {
    return { ok: false, issues: [{ path, message: 'Widget must be an object' }] }
  }
  const o = raw as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id) {
    issues.push({ path: `${path}.id`, message: 'Widget id is required' })
  }
  if (!isStageWidgetType(o.type)) {
    issues.push({ path: `${path}.type`, message: 'Unknown or deferred widget type' })
  }
  for (const key of ['x', 'y', 'w', 'h', 'zIndex'] as const) {
    if (!isFiniteNumber(o[key])) {
      issues.push({ path: `${path}.${key}`, message: `${key} must be a finite number` })
    }
  }
  if (issues.length > 0) {
    return { ok: false, issues }
  }

  const widget: StageWidget = {
    id: o.id as string,
    type: o.type as StageWidget['type'],
    x: clampPercent(o.x as number),
    y: clampPercent(o.y as number),
    w: clampPercent(o.w as number),
    h: clampPercent(o.h as number),
    zIndex: o.zIndex as number,
    visible: o.visible !== false,
    textStyle:
      o.textStyle && typeof o.textStyle === 'object'
        ? (o.textStyle as StageWidget['textStyle'])
        : {},
    boxStyle:
      o.boxStyle && typeof o.boxStyle === 'object' ? (o.boxStyle as StageWidget['boxStyle']) : {},
    overflow: readOverflow(o.overflow),
    emptyPolicy: readEmptyPolicy(o.emptyPolicy),
    emptyLabel: typeof o.emptyLabel === 'string' ? o.emptyLabel : undefined,
    degradationPolicy: readDegradationPolicy(o.degradationPolicy)
  }
  if (widget.type === 'chords') {
    widget.chordOptions = normalizeChordWidgetOptions(
      o.chordOptions && typeof o.chordOptions === 'object'
        ? (o.chordOptions as Partial<typeof DEFAULT_STAGE_CHORD_WIDGET_OPTIONS>)
        : DEFAULT_STAGE_CHORD_WIDGET_OPTIONS
    )
  }
  return { ok: true, widget }
}

export function validateStageProfile(
  raw: unknown
): { ok: true; profile: StageProfile } | { ok: false; issues: StageProfileValidationIssue[] } {
  const issues: StageProfileValidationIssue[] = []
  if (!raw || typeof raw !== 'object') {
    return { ok: false, issues: [{ path: 'profile', message: 'Profile must be an object' }] }
  }
  const o = raw as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id) {
    issues.push({ path: 'id', message: 'Profile id is required' })
  }
  if (typeof o.name !== 'string' || !o.name.trim()) {
    issues.push({ path: 'name', message: 'Profile name is required' })
  }
  if (o.formatVersion !== STAGE_PROFILE_FORMAT_VERSION) {
    issues.push({
      path: 'formatVersion',
      message: `Expected formatVersion ${STAGE_PROFILE_FORMAT_VERSION}`
    })
  }
  if (!Array.isArray(o.widgets)) {
    issues.push({ path: 'widgets', message: 'widgets must be an array' })
    return { ok: false, issues }
  }

  const widgets: StageWidget[] = []
  const seenIds = new Set<string>()
  o.widgets.forEach((entry, index) => {
    const result = validateStageWidget(entry, `widgets[${index}]`)
    if (!result.ok) {
      issues.push(...result.issues)
      return
    }
    if (seenIds.has(result.widget.id)) {
      issues.push({
        path: `widgets[${index}].id`,
        message: `Duplicate widget id ${result.widget.id}`
      })
      return
    }
    seenIds.add(result.widget.id)
    widgets.push(result.widget)
  })

  if (issues.length > 0) {
    return { ok: false, issues }
  }

  const profile: StageProfile = {
    id: o.id as string,
    name: (o.name as string).trim(),
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    isBuiltIn: o.isBuiltIn === true,
    revision: isFiniteNumber(o.revision) ? Math.max(1, Math.floor(o.revision)) : 1,
    referenceWidth: isFiniteNumber(o.referenceWidth) ? o.referenceWidth : 1920,
    referenceHeight: isFiniteNumber(o.referenceHeight) ? o.referenceHeight : 1080,
    safeArea: readEdges(o.safeArea),
    background: readBackground(o.background),
    widgets
  }
  return { ok: true, profile }
}

export function validateStageProfileLibrary(
  raw: unknown
):
  | { ok: true; library: StageProfileLibrary }
  | { ok: false; issues: StageProfileValidationIssue[] } {
  const issues: StageProfileValidationIssue[] = []
  if (!raw || typeof raw !== 'object') {
    return { ok: false, issues: [{ path: 'library', message: 'Library must be an object' }] }
  }
  const o = raw as Record<string, unknown>
  if (o.formatVersion !== STAGE_PROFILE_FORMAT_VERSION) {
    issues.push({
      path: 'formatVersion',
      message: `Expected formatVersion ${STAGE_PROFILE_FORMAT_VERSION}`
    })
  }
  if (!Array.isArray(o.profiles)) {
    return {
      ok: false,
      issues: [...issues, { path: 'profiles', message: 'profiles must be an array' }]
    }
  }
  if (typeof o.activeProfileId !== 'string' || !o.activeProfileId) {
    issues.push({ path: 'activeProfileId', message: 'activeProfileId is required' })
  }

  const profiles: StageProfile[] = []
  const seen = new Set<string>()
  o.profiles.forEach((entry, index) => {
    const result = validateStageProfile(entry)
    if (!result.ok) {
      issues.push(
        ...result.issues.map((issue) => ({
          path: `profiles[${index}].${issue.path}`,
          message: issue.message
        }))
      )
      return
    }
    if (seen.has(result.profile.id)) {
      issues.push({
        path: `profiles[${index}].id`,
        message: `Duplicate profile id ${result.profile.id}`
      })
      return
    }
    seen.add(result.profile.id)
    profiles.push(result.profile)
  })

  if (profiles.length === 0) {
    issues.push({ path: 'profiles', message: 'At least one profile is required' })
  }

  const activeId = o.activeProfileId as string
  if (activeId && !seen.has(activeId)) {
    issues.push({
      path: 'activeProfileId',
      message: 'activeProfileId must reference a profile in the library'
    })
  }

  if (issues.length > 0) {
    return { ok: false, issues }
  }

  return {
    ok: true,
    library: {
      formatVersion: STAGE_PROFILE_FORMAT_VERSION,
      profiles,
      activeProfileId: activeId
    }
  }
}
