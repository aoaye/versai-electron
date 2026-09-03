import { stableNoteId } from './draft'
import type { NoteEvidencePack } from './packs'
import { draftServiceNotes } from './draft'
import type { ServiceNotesPolicy } from './policy'
import type {
  NoteBlock,
  NoteFactOccurrence,
  NoteOverride,
  NoteSection,
  ServiceNoteDocument
} from './types'

export interface RegenerateNoteSectionsInput {
  priorDocument: ServiceNoteDocument
  sectionIds: readonly string[]
  packs: readonly NoteEvidencePack[]
  facts: readonly NoteFactOccurrence[]
  policy: ServiceNotesPolicy
  overrides?: readonly NoteOverride[]
}

export interface RegenerateNoteSectionsResult {
  document: ServiceNoteDocument
  preservedManualBlockIds: string[]
}

function collectManualLocked(section: NoteSection): NoteBlock[] {
  return section.blocks.filter((b) => b.kind === 'manual_locked')
}

function applyOverrides(
  document: ServiceNoteDocument,
  overrides: readonly NoteOverride[]
): ServiceNoteDocument {
  let sections = document.sections.map((s) => ({
    ...s,
    blocks: s.blocks.map((b) => structuredClone(b))
  }))

  for (const override of overrides) {
    if (override.kind === 'edit_claim' && override.targetClaimId) {
      const text = typeof override.payload.text === 'string' ? override.payload.text : null
      if (text == null) continue
      sections = sections.map((section) => ({
        ...section,
        blocks: section.blocks.map((block) => {
          if (block.kind !== 'claim' || block.claim.id !== override.targetClaimId) return block
          return { kind: 'claim', claim: { ...block.claim, text } }
        })
      }))
    }

    if (override.kind === 'mark_unsupported' && override.targetClaimId) {
      sections = sections.map((section) => ({
        ...section,
        blocks: section.blocks.map((block) => {
          if (block.kind !== 'claim' || block.claim.id !== override.targetClaimId) return block
          return { kind: 'claim', claim: { ...block.claim, unsupported: true } }
        })
      }))
    }

    if (override.kind === 'lock_manual' && override.targetSectionId) {
      const text =
        typeof override.payload.text === 'string' ? override.payload.text : 'Operator note'
      sections = sections.map((section) => {
        if (section.id !== override.targetSectionId) return section
        const already = section.blocks.some(
          (b) => b.kind === 'manual_locked' && b.manual.text === text
        )
        if (already) return section
        return {
          ...section,
          blocks: [
            ...section.blocks,
            {
              kind: 'manual_locked' as const,
              manual: {
                id: stableNoteId('manual', section.id, text),
                text
              }
            }
          ]
        }
      })
    }

    if (override.kind === 'unlock_manual' && override.targetSectionId) {
      const manualId =
        typeof override.payload.manualId === 'string' ? override.payload.manualId : null
      sections = sections.map((section) => {
        if (section.id !== override.targetSectionId) return section
        return {
          ...section,
          blocks: section.blocks.filter((block) => {
            if (block.kind !== 'manual_locked') return true
            if (manualId == null) return false
            return block.manual.id !== manualId
          })
        }
      })
    }
  }

  return { ...document, sections }
}

/**
 * Regenerate selected sections from packs while preserving manual_locked blocks.
 * Creates a new document version content (caller persists as a new DB version).
 */
export function regenerateNoteSections(
  input: RegenerateNoteSectionsInput
): RegenerateNoteSectionsResult {
  const { priorDocument, sectionIds, packs, facts, policy, overrides = [] } = input
  const target = new Set(sectionIds)
  const preservedManualBlockIds: string[] = []

  const rebuilt = draftServiceNotes({
    serviceRunId: priorDocument.serviceRunId,
    packs,
    facts,
    policy,
    documentId: priorDocument.id
  })

  const priorById = new Map(priorDocument.sections.map((s) => [s.id, s]))
  const rebuiltById = new Map(rebuilt.sections.map((s) => [s.id, s]))

  const mergedSections: NoteSection[] = rebuilt.sections.map((section) => {
    const prior = priorById.get(section.id)
    if (!prior) return section

    const shouldRegen =
      target.size === 0 ||
      target.has(section.id) ||
      (section.level === 'CHUNK' && section.packId != null && target.has(section.packId))

    if (!shouldRegen) {
      return structuredClone(prior)
    }

    const locked = collectManualLocked(prior)
    for (const block of locked) {
      if (block.kind === 'manual_locked') preservedManualBlockIds.push(block.manual.id)
    }

    // Prefer matching by packId / level when ids change across regenerations.
    const byPack =
      section.packId != null
        ? [...priorById.values()].find((s) => s.packId === section.packId)
        : undefined
    const lockedFromPrior = collectManualLocked(byPack ?? prior)

    const withoutDupManual = section.blocks.filter((b) => b.kind !== 'manual_locked')
    return {
      ...section,
      blocks: [...withoutDupManual, ...lockedFromPrior.map((b) => structuredClone(b))]
    }
  })

  // Keep prior-only sections that were not regenerated (e.g. operator-added).
  for (const prior of priorDocument.sections) {
    if (rebuiltById.has(prior.id)) continue
    if (target.has(prior.id)) continue
    mergedSections.push(structuredClone(prior))
  }

  let document: ServiceNoteDocument = {
    ...rebuilt,
    status: 'DRAFT',
    sections: mergedSections,
    provenance: {
      ...rebuilt.provenance,
      sourceHashes: {
        ...rebuilt.provenance.sourceHashes,
        regeneratedFromVersion: priorDocument.provenance.configVersion,
        regeneratedSectionCount: String(target.size || rebuilt.sections.length)
      }
    }
  }

  document = applyOverrides(document, overrides)
  return { document, preservedManualBlockIds }
}

export { applyOverrides as reapplyNoteOverrides }
