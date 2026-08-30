import type { DisplayTemplate } from './types'
import { DISPLAY_TEMPLATE_FORMAT_VERSION } from './types'

export type DisplayTemplateCompatibilityErrorCode =
  | 'malformed'
  | 'unsupported_version'
  | 'invalid_template'

export type DisplayTemplateCompatibilityResult<T> =
  | { ok: true; value: T }
  | {
      ok: false
      code: DisplayTemplateCompatibilityErrorCode
      message: string
    }

export function checkDisplayTemplateCompatibility(
  raw: unknown
): DisplayTemplateCompatibilityResult<DisplayTemplate> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'malformed',
      message: 'Display template must be an object'
    }
  }

  const candidate = raw as Partial<DisplayTemplate>
  if (typeof candidate.formatVersion !== 'number') {
    return {
      ok: false,
      code: 'malformed',
      message: 'Display template is missing formatVersion'
    }
  }

  if (candidate.formatVersion !== DISPLAY_TEMPLATE_FORMAT_VERSION) {
    return {
      ok: false,
      code: 'unsupported_version',
      message: `Unsupported display template formatVersion ${candidate.formatVersion}; expected ${DISPLAY_TEMPLATE_FORMAT_VERSION}`
    }
  }

  if (typeof candidate.id !== 'string' || !candidate.id) {
    return {
      ok: false,
      code: 'invalid_template',
      message: 'Display template is missing id'
    }
  }

  if (!Array.isArray(candidate.regions)) {
    return {
      ok: false,
      code: 'invalid_template',
      message: 'Display template regions must be an array'
    }
  }

  return { ok: true, value: candidate as DisplayTemplate }
}
