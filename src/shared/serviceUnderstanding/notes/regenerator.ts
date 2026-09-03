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

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

function collectManualLocked(section: NoteSection): NoteBlock[] {
  return section.blocks.filter((b) => b.kind === 'manual_locked')
}

/**
 * Resolve a rebuilt section to a prior section even when pack indices / section ids shift.
 * Marks the matched prior id in `usedPriorIds` so each prior is consumed at most once.
 */
export function matchPriorSection(
  priorSections: readonly NoteSection[],
  section: NoteSection,
  usedPriorIds: ReadonlySet<string>
): NoteSection | undefined {
  const available = priorSections.filter((s) => !usedPriorIds.has(s.id))

  const byId = available.find((s) => s.id === section.id)
  if (byId) return byId

  if (section.packId != null) {
    const byPack = available.find((s) => s.packId === section.packId)
    if (byPack) return byPack
  }

  if (section.level === 'CHUNK') {
    const byWindow = available.find(
      (s) =>
        s.level === 'CHUNK' &&
        overlaps(s.startServiceUs, s.endServiceUs, section.startServiceUs, section.endServiceUs)
    )
    if (byWindow) return byWindow
  }

  if (section.level === 'SERMON' || section.level === 'SERVICE') {
    return available.find((s) => s.level === section.level)
  }

  return undefined
}

function expandTargets(
  sectionIds: ReadonlySet<string>,
  priorDocument: ServiceNoteDocument,
  rebuilt: ServiceNoteDocument
): Set<string> {
  if (sectionIds.size === 0) return new Set()
  const expanded = new Set(sectionIds)

  for (const prior of priorDocument.sections) {
    if (!sectionIds.has(prior.id) && !(prior.packId != null && sectionIds.has(prior.packId))) {
      continue
    }
    expanded.add(prior.id)
    if (prior.packId) expanded.add(prior.packId)

    for (const rebuiltSection of rebuilt.sections) {
      if (rebuiltSection.id === prior.id) {
        expanded.add(rebuiltSection.id)
        continue
      }
      if (
        prior.packId != null &&
        rebuiltSection.packId != null &&
        prior.packId === rebuiltSection.packId
      ) {
        expanded.add(rebuiltSection.id)
        expanded.add(rebuiltSection.packId)
        continue
      }
      if (
        prior.level === 'CHUNK' &&
        rebuiltSection.level === 'CHUNK' &&
        overlaps(
          prior.startServiceUs,
          prior.endServiceUs,
          rebuiltSection.startServiceUs,
          rebuiltSection.endServiceUs
        )
      ) {
        expanded.add(rebuiltSection.id)
        if (rebuiltSection.packId) expanded.add(rebuiltSection.packId)
      }
      if (
        (prior.level === 'SERMON' || prior.level === 'SERVICE') &&
        rebuiltSection.level === prior.level
      ) {
        expanded.add(rebuiltSection.id)
      }
    }
  }

  return expanded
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

    // revert_section is applied once in the repository (restores from a prior version).
    // Replaying it during regenerate would be ambiguous after pack reindex.
  }

  return { ...document, sections }
}

/**
 * Regenerate selected sections from packs while preserving manual_locked blocks.
 * Creates a new document version content (caller persists as a new DB version).
 *
 * The rebuilt draft is the authoritative hierarchy — prior sections are matched by
 * id / packId / overlapping window / level so manuals survive pack reindex, and
 * unmatched prior sections are dropped (no duplicate CHUNK/SERMON/SERVICE rows).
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

  const expandedTargets = expandTargets(target, priorDocument, rebuilt)
  const usedPriorIds = new Set<string>()

  const mergedSections: NoteSection[] = rebuilt.sections.map((section) => {
    const prior = matchPriorSection(priorDocument.sections, section, usedPriorIds)
    if (prior) usedPriorIds.add(prior.id)

    const shouldRegen =
      expandedTargets.size === 0 ||
      expandedTargets.has(section.id) ||
      (prior != null && expandedTargets.has(prior.id)) ||
      (section.packId != null && expandedTargets.has(section.packId)) ||
      (prior?.packId != null && expandedTargets.has(prior.packId))

    if (prior && !shouldRegen) {
      return structuredClone(prior)
    }

    const lockedFromPrior = prior ? collectManualLocked(prior) : []
    for (const block of lockedFromPrior) {
      if (block.kind === 'manual_locked') preservedManualBlockIds.push(block.manual.id)
    }

    const withoutDupManual = section.blocks.filter((b) => b.kind !== 'manual_locked')
    return {
      ...section,
      blocks: [...withoutDupManual, ...lockedFromPrior.map((b) => structuredClone(b))]
    }
  })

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
