import type { ProjectSlide, SlideElement } from '../types'
import type { CompatibilityResult } from './compatibility'
import {
  migrateNativeDeckDocument,
  migrateDeckDocumentToLatest,
  type LegacySlideDeck
} from './migrate'
import { NATIVE_DECK_SCHEMA_VERSION, type NativeDeckDocument } from './types'
import { isRecord, validateNativeDeckDocument } from './validators'

function isLegacyElement(value: unknown): value is SlideElement {
  return (
    isRecord(value) &&
    (value.type === 'text' || value.type === 'image') &&
    ['x', 'y', 'w', 'h'].every((key) => typeof value[key] === 'number')
  )
}

function isLegacySlide(value: unknown): value is ProjectSlide {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.text === 'string' &&
    (value.elements === undefined ||
      (Array.isArray(value.elements) && value.elements.every(isLegacyElement)))
  )
}

function isLegacySlides(value: unknown): value is ProjectSlide[] {
  return Array.isArray(value) && value.every(isLegacySlide)
}

function parseCurrentNative(value: unknown): CompatibilityResult<NativeDeckDocument> {
  const validated = validateNativeDeckDocument(value)
  if (!validated.ok) {
    return {
      ok: false,
      code: 'invalid_document',
      message: validated.message
    }
  }
  return validated
}

export function parseNativeDeckDocument(input: unknown): CompatibilityResult<NativeDeckDocument> {
  if (isLegacySlides(input)) {
    return { ok: true, value: migrateNativeDeckDocument(input) }
  }
  if (!isRecord(input)) {
    return {
      ok: false,
      code: 'malformed',
      message: 'Slide deck content must be an object or an array of legacy slides.'
    }
  }

  const candidate = isRecord(input.document) ? input.document : input
  if (candidate.schemaVersion !== undefined) {
    if (typeof candidate.schemaVersion !== 'number') {
      return {
        ok: false,
        code: 'malformed',
        message: 'Slide deck schemaVersion must be a number.'
      }
    }
    if (candidate.schemaVersion > NATIVE_DECK_SCHEMA_VERSION) {
      return {
        ok: false,
        code: 'unsupported_version',
        message: `Slide deck schema version ${candidate.schemaVersion} is newer than supported version ${NATIVE_DECK_SCHEMA_VERSION}.`
      }
    }
    if (candidate.schemaVersion < NATIVE_DECK_SCHEMA_VERSION) {
      const migrated = migrateDeckDocumentToLatest(candidate)
      return parseCurrentNative(migrated)
    }
    if (candidate.schemaVersion !== NATIVE_DECK_SCHEMA_VERSION) {
      return {
        ok: false,
        code: 'unsupported_version',
        message: `Slide deck schema version ${candidate.schemaVersion} is not supported.`
      }
    }
    return parseCurrentNative(candidate)
  }

  if (isLegacySlides(input.slides)) {
    return {
      ok: true,
      value: migrateNativeDeckDocument(input as unknown as LegacySlideDeck, {
        loop: typeof input.loop === 'boolean' ? input.loop : undefined
      })
    }
  }

  return {
    ok: false,
    code: 'malformed',
    message: 'Slide deck content does not contain a valid native document or legacy slides.'
  }
}
