/**
 * Migrate saved Companion / local-control button mappings across registry versions (VRS-233).
 * Removed commands are reported — never silently remapped to a different action.
 */

import {
  buildCompanionManifestV1,
  COMPANION_MANIFEST_VERSION,
  type CompanionManifest
} from './companionManifest'

export interface SavedCompanionMapping {
  /** Manifest / module version the mapping was saved against. */
  manifestVersion: number
  /** Stable action id (production command id). */
  actionId: string
  /** Optional feedback binding. */
  feedbackId?: string | null
  /** Target id when required; null/absent for none. */
  targetId?: string | null
  label?: string
}

export type CompanionMappingMigrationStatus =
  | 'unchanged'
  | 'migrated'
  | 'removed'
  | 'unavailable_target'

export interface CompanionMappingMigrationResult {
  status: CompanionMappingMigrationStatus
  mapping: SavedCompanionMapping | null
  message: string
}

export function migrateCompanionMapping(
  saved: SavedCompanionMapping,
  manifest: CompanionManifest = buildCompanionManifestV1()
): CompanionMappingMigrationResult {
  const action = manifest.actions.find((a) => a.id === saved.actionId)
  if (!action) {
    return {
      status: 'removed',
      mapping: null,
      message: `Command ${saved.actionId} was removed from registry v${manifest.registryVersion}; remapping refused`
    }
  }

  const feedbackId = saved.feedbackId ?? null
  if (feedbackId != null && !manifest.feedbacks.some((f) => f.id === feedbackId)) {
    return {
      status: 'removed',
      mapping: null,
      message: `Feedback ${feedbackId} was removed; remapping refused`
    }
  }

  const needsTarget = action.defaultTargetKind !== 'none'
  if (needsTarget && (saved.targetId == null || saved.targetId === '')) {
    return {
      status: 'unavailable_target',
      mapping: {
        manifestVersion: COMPANION_MANIFEST_VERSION,
        actionId: action.id,
        feedbackId,
        targetId: null,
        label: saved.label ?? action.title
      },
      message: `Target required for ${action.id}; button stays unavailable until configured`
    }
  }

  const next: SavedCompanionMapping = {
    manifestVersion: COMPANION_MANIFEST_VERSION,
    actionId: action.id,
    feedbackId,
    targetId: saved.targetId ?? null,
    label: saved.label ?? action.title
  }

  if (saved.manifestVersion === COMPANION_MANIFEST_VERSION) {
    return { status: 'unchanged', mapping: next, message: 'ok' }
  }

  return {
    status: 'migrated',
    mapping: next,
    message: `Migrated from manifest v${saved.manifestVersion} to v${COMPANION_MANIFEST_VERSION}`
  }
}

export function migrateCompanionMappings(
  saved: readonly SavedCompanionMapping[],
  manifest: CompanionManifest = buildCompanionManifestV1()
): {
  kept: SavedCompanionMapping[]
  removed: Array<{ actionId: string; message: string }>
  unavailable: SavedCompanionMapping[]
} {
  const kept: SavedCompanionMapping[] = []
  const removed: Array<{ actionId: string; message: string }> = []
  const unavailable: SavedCompanionMapping[] = []
  for (const entry of saved) {
    const result = migrateCompanionMapping(entry, manifest)
    if (result.status === 'removed') {
      removed.push({ actionId: entry.actionId, message: result.message })
      continue
    }
    if (!result.mapping) continue
    if (result.status === 'unavailable_target') {
      unavailable.push(result.mapping)
      continue
    }
    kept.push(result.mapping)
  }
  return { kept, removed, unavailable }
}
