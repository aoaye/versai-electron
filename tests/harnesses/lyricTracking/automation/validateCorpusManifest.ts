import { LYRIC_WORSHIP_CONDITIONS, type LyricWorshipCondition } from '../replay/worshipConditions'

export class LyricFieldManifestValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LyricFieldManifestValidationError'
  }
}

const FORBIDDEN_MEDIA_EXTENSIONS = new Set([
  '.wav',
  '.mp3',
  '.m4a',
  '.flac',
  '.ogg',
  '.aac',
  '.webm',
  '.mp4',
  '.mov'
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value)
}

function extensionOf(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const base = slash >= 0 ? path.slice(slash + 1) : path
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot).toLowerCase() : ''
}

function assertRightsGrant(label: string, value: unknown): void {
  if (!isRecord(value)) {
    throw new LyricFieldManifestValidationError(`${label} must be an object`)
  }
  if (value.granted !== true) {
    throw new LyricFieldManifestValidationError(`${label}.granted must be true`)
  }
  if (typeof value.basis !== 'string' || value.basis.trim().length === 0) {
    throw new LyricFieldManifestValidationError(`${label}.basis required`)
  }
  if (typeof value.sourceTerms !== 'string' || value.sourceTerms.trim().length === 0) {
    throw new LyricFieldManifestValidationError(`${label}.sourceTerms required`)
  }
}

function assertPrivacy(value: unknown): void {
  if (!isRecord(value)) {
    throw new LyricFieldManifestValidationError('privacyProcessing must be an object')
  }
  if (typeof value.basis !== 'string' || value.basis.trim().length === 0) {
    throw new LyricFieldManifestValidationError(
      'privacyProcessing.basis required (must not be inferred from performer release)'
    )
  }
  if (!Array.isArray(value.permittedUses) || value.permittedUses.length === 0) {
    throw new LyricFieldManifestValidationError('privacyProcessing.permittedUses required')
  }
  if (
    typeof value.accessRestrictions !== 'string' ||
    value.accessRestrictions.trim().length === 0
  ) {
    throw new LyricFieldManifestValidationError('privacyProcessing.accessRestrictions required')
  }
  if (
    typeof value.withdrawalDeletion !== 'string' ||
    value.withdrawalDeletion.trim().length === 0
  ) {
    throw new LyricFieldManifestValidationError('privacyProcessing.withdrawalDeletion required')
  }
}

/**
 * Fail-closed local corpus manifest validator (VRS-318).
 * Never downloads media. Rejects in-repo media paths and missing rights/privacy fields.
 */
export function validateLyricFieldCorpusManifest(raw: unknown): {
  itemCount: number
  worshipConditions: LyricWorshipCondition[]
} {
  if (!isRecord(raw) || raw.schemaVersion !== 1) {
    throw new LyricFieldManifestValidationError('schemaVersion must be 1')
  }
  if (!Array.isArray(raw.items)) {
    throw new LyricFieldManifestValidationError('items required')
  }

  const covered = new Set<LyricWorshipCondition>()
  for (const [index, item] of raw.items.entries()) {
    if (!isRecord(item)) {
      throw new LyricFieldManifestValidationError(`items[${index}] must be an object`)
    }
    if (typeof item.id !== 'string' || item.id.length === 0) {
      throw new LyricFieldManifestValidationError(`items[${index}].id required`)
    }
    if (item.split !== 'development' && item.split !== 'held-out') {
      throw new LyricFieldManifestValidationError(`items[${index}].split invalid`)
    }
    if (item.mediaPresent !== false) {
      throw new LyricFieldManifestValidationError(
        `items[${index}].mediaPresent must be false in committed manifests`
      )
    }
    if (typeof item.contentHash !== 'string' || item.contentHash.length < 8) {
      throw new LyricFieldManifestValidationError(`items[${index}].contentHash required`)
    }
    if (!Array.isArray(item.worshipConditions) || item.worshipConditions.length === 0) {
      throw new LyricFieldManifestValidationError(`items[${index}].worshipConditions required`)
    }
    for (const condition of item.worshipConditions) {
      if (!(LYRIC_WORSHIP_CONDITIONS as readonly string[]).includes(String(condition))) {
        throw new LyricFieldManifestValidationError(
          `items[${index}].worshipConditions has unknown condition ${String(condition)}`
        )
      }
      covered.add(condition as LyricWorshipCondition)
    }

    if (typeof item.localFixturePath === 'string') {
      const ext = extensionOf(item.localFixturePath)
      if (FORBIDDEN_MEDIA_EXTENSIONS.has(ext)) {
        throw new LyricFieldManifestValidationError(
          `items[${index}].localFixturePath must not point at media (${ext})`
        )
      }
      if (
        item.localFixturePath.includes('..') ||
        (!item.localFixturePath.startsWith('local/') &&
          !item.localFixturePath.startsWith('./local/'))
      ) {
        throw new LyricFieldManifestValidationError(
          `items[${index}].localFixturePath must stay under local/`
        )
      }
    }

    assertRightsGrant(`items[${index}].acquisition`, item.acquisition)
    assertRightsGrant(`items[${index}].audioUse`, item.audioUse)
    assertRightsGrant(`items[${index}].evaluationTranscription`, item.evaluationTranscription)
    assertRightsGrant(`items[${index}].lyricUse`, item.lyricUse)
    assertRightsGrant(`items[${index}].annotation`, item.annotation)
    assertRightsGrant(`items[${index}].performerSpeakerRelease`, item.performerSpeakerRelease)
    assertPrivacy(item.privacyProcessing)

    if (typeof item.capture !== 'string' || typeof item.hardware !== 'string') {
      throw new LyricFieldManifestValidationError(`items[${index}].capture/hardware required`)
    }
    if (typeof item.songVersion !== 'string' || typeof item.cohort !== 'string') {
      throw new LyricFieldManifestValidationError(`items[${index}].songVersion/cohort required`)
    }

    for (const forbidden of ['rawTranscript', 'lyricsText', 'audioBase64', 'performerNames']) {
      if (forbidden in item) {
        throw new LyricFieldManifestValidationError(`items[${index}] must not include ${forbidden}`)
      }
    }
  }

  return { itemCount: raw.items.length, worshipConditions: [...covered] }
}
