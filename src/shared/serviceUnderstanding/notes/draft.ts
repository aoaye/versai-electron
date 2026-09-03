import type { NoteEvidencePack } from './packs'
import type { ServiceNotesPolicy } from './policy'
import {
  NOTES_CONFIG_VERSION,
  NOTES_FEATURE_ID,
  NOTES_TASK_ID,
  type NoteBlock,
  type NoteFactOccurrence,
  type NoteSection,
  type ServiceNoteDocument
} from './types'

export interface DraftServiceNotesInput {
  serviceRunId: string
  packs: readonly NoteEvidencePack[]
  facts: readonly NoteFactOccurrence[]
  policy: ServiceNotesPolicy
  documentId?: string
}

const SCRIPTURE_KINDS = new Set(['DISPLAYED_SCRIPTURE', 'MENTIONED_SCRIPTURE'])
const SONG_KINDS = new Set(['DISPLAYED_SONG'])
const ACTIVE_FACT_STATUSES = new Set(['PROPOSED', 'CONFIRMED', 'UNRESOLVED'])

/** Pure deterministic id — no Node crypto (shared must stay renderer-safe). */
export function stableNoteId(prefix: string, ...parts: Array<string | number>): string {
  let hash = 2166136261
  const raw = parts.map(String).join('|')
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const digest = (hash >>> 0).toString(16).padStart(8, '0')
  return `${prefix}-${digest}`
}

function claimTextFromSnippet(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return 'Spoken content in this window.'
  const sentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned
  return sentence.length > 180 ? `${sentence.slice(0, 177)}...` : sentence
}

function factsById(facts: readonly NoteFactOccurrence[]): Map<string, NoteFactOccurrence> {
  return new Map(facts.map((f) => [f.id, f]))
}

function collectClaimEvidence(sections: readonly NoteSection[], limit: number): string[] {
  const ids: string[] = []
  for (const section of sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'claim') continue
      for (const id of block.claim.evidenceIds) {
        if (!ids.includes(id)) ids.push(id)
        if (ids.length >= limit) return ids
      }
    }
  }
  return ids
}

function buildFactualLists(
  pack: NoteEvidencePack,
  byId: ReadonlyMap<string, NoteFactOccurrence>
): NoteBlock[] {
  const scriptureIds: string[] = []
  const songIds: string[] = []
  for (const id of pack.factOccurrenceIds) {
    const fact = byId.get(id)
    if (!fact) continue
    if (!ACTIVE_FACT_STATUSES.has(fact.status)) continue
    if (SCRIPTURE_KINDS.has(fact.kind)) scriptureIds.push(fact.id)
    if (SONG_KINDS.has(fact.kind)) songIds.push(fact.id)
  }

  const blocks: NoteBlock[] = []
  if (scriptureIds.length > 0) {
    blocks.push({
      kind: 'factual_list',
      factualList: {
        id: stableNoteId('flist-scripture', pack.id),
        listKind: 'scripture',
        factOccurrenceIds: [...new Set(scriptureIds)]
      }
    })
  }
  if (songIds.length > 0) {
    blocks.push({
      kind: 'factual_list',
      factualList: {
        id: stableNoteId('flist-song', pack.id),
        listKind: 'song',
        factOccurrenceIds: [...new Set(songIds)]
      }
    })
  }
  return blocks
}

function buildQuoteBlocks(
  pack: NoteEvidencePack,
  byId: ReadonlyMap<string, NoteFactOccurrence>
): NoteBlock[] {
  const blocks: NoteBlock[] = []
  for (const id of pack.factOccurrenceIds) {
    const fact = byId.get(id)
    if (!fact || fact.kind !== 'EXACT_QUOTE') continue
    if (!ACTIVE_FACT_STATUSES.has(fact.status)) continue
    const quoteText = fact.payload.quoteText
    if (!quoteText) continue
    blocks.push({
      kind: 'exact_quote',
      exactQuote: {
        id: stableNoteId('quote', pack.id, fact.id),
        factOccurrenceId: fact.id,
        quoteText,
        evidenceIds: [fact.id]
      }
    })
  }
  return blocks
}

function buildChunkSection(
  pack: NoteEvidencePack,
  byId: ReadonlyMap<string, NoteFactOccurrence>,
  policy: ServiceNotesPolicy
): NoteSection {
  const blocks: NoteBlock[] = []
  let claimCount = 0
  for (const snippet of pack.tipSnippets) {
    if (claimCount >= policy.maxClaimsPerChunk) break
    if (!pack.allowlistedEvidenceIds.includes(snippet.segmentId)) continue
    blocks.push({
      kind: 'claim',
      claim: {
        id: stableNoteId('claim', pack.id, snippet.segmentId, claimCount),
        text: claimTextFromSnippet(snippet.text),
        evidenceIds: [snippet.segmentId]
      }
    })
    claimCount += 1
  }

  blocks.push(...buildFactualLists(pack, byId))
  blocks.push(...buildQuoteBlocks(pack, byId))

  if (blocks.length === 0) {
    const evidenceIds = pack.allowlistedEvidenceIds.slice(0, 1)
    blocks.push({
      kind: 'uncertainty',
      uncertainty: {
        id: stableNoteId('unc', pack.id),
        text: 'No retained tip evidence in this window.',
        ...(evidenceIds.length > 0 ? { evidenceIds } : {})
      }
    })
  }

  const phaseLabel = pack.phase ?? 'Topic'
  return {
    id: stableNoteId('sec-chunk', pack.id),
    level: 'CHUNK',
    title: `${phaseLabel} chunk ${pack.startServiceUs}–${pack.endServiceUs}`,
    startServiceUs: pack.startServiceUs,
    endServiceUs: pack.endServiceUs,
    childSectionIds: [],
    blocks,
    packId: pack.id
  }
}

function uniqueFactualLists(sections: readonly NoteSection[]): NoteBlock[] {
  const seen = new Set<string>()
  const out: NoteBlock[] = []
  for (const section of sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'factual_list') continue
      const key = `${block.factualList.listKind}:${block.factualList.factOccurrenceIds.join(',')}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        kind: 'factual_list',
        factualList: {
          ...block.factualList,
          id: stableNoteId('flist-consol', key)
        }
      })
    }
  }
  return out
}

/**
 * Deterministic hierarchical notes draft from bounded evidence packs.
 * Status is always DRAFT; every claim cites ≥1 allowlisted evidence id.
 */
export function draftServiceNotes(input: DraftServiceNotesInput): ServiceNoteDocument {
  const { serviceRunId, packs, facts, policy } = input
  const byId = factsById(facts)
  const chunkSections = packs.map((pack) => buildChunkSection(pack, byId, policy))

  const sermonChunks = chunkSections.filter((s) => {
    const pack = packs.find((p) => p.id === s.packId)
    return pack?.phase === 'SERMON' || pack?.phase === 'MINISTRY' || pack?.phase == null
  })
  const nonSermonChunks = chunkSections.filter((s) => !sermonChunks.includes(s))

  const packAllowlist = packs.flatMap((p) => p.allowlistedEvidenceIds)
  const fallbackEvidence = packAllowlist.slice(0, 1)

  const sermonSection: NoteSection | null =
    sermonChunks.length > 0
      ? (() => {
          const sermonStart = Math.min(...sermonChunks.map((s) => s.startServiceUs))
          const sermonEnd = Math.max(...sermonChunks.map((s) => s.endServiceUs))
          const evidenceIds = collectClaimEvidence(sermonChunks, 8)
          const resolved =
            evidenceIds.length > 0
              ? evidenceIds
              : fallbackEvidence.length > 0
                ? fallbackEvidence
                : []
          const blocks: NoteBlock[] =
            resolved.length > 0
              ? [
                  {
                    kind: 'claim',
                    claim: {
                      id: stableNoteId('claim-sermon', serviceRunId),
                      text: `Consolidates ${sermonChunks.length} chunk section(s).`,
                      evidenceIds: resolved
                    }
                  },
                  ...uniqueFactualLists(sermonChunks)
                ]
              : [
                  {
                    kind: 'uncertainty',
                    uncertainty: {
                      id: stableNoteId('unc-sermon', serviceRunId),
                      text: 'Sermon consolidation has no resolvable evidence.'
                    }
                  }
                ]
          return {
            id: stableNoteId('sec-sermon', serviceRunId, sermonStart, sermonEnd),
            level: 'SERMON' as const,
            title: 'Sermon consolidation',
            startServiceUs: sermonStart,
            endServiceUs: sermonEnd,
            childSectionIds: sermonChunks.map((s) => s.id),
            blocks
          }
        })()
      : null

  const allChunks = [...chunkSections]
  const serviceStart =
    allChunks.length > 0 ? Math.min(...allChunks.map((s) => s.startServiceUs)) : 0
  const serviceEnd = allChunks.length > 0 ? Math.max(...allChunks.map((s) => s.endServiceUs)) : 0

  const childIds = [
    ...(sermonSection ? [sermonSection.id] : []),
    ...nonSermonChunks.map((s) => s.id)
  ]

  const serviceEvidence = packAllowlist.slice(0, 8)
  const serviceResolved =
    serviceEvidence.length > 0
      ? serviceEvidence
      : fallbackEvidence.length > 0
        ? fallbackEvidence
        : []
  const serviceBlocks: NoteBlock[] =
    serviceResolved.length > 0
      ? [
          {
            kind: 'claim',
            claim: {
              id: stableNoteId('claim-service', serviceRunId),
              text: sermonSection
                ? `Organizes sermon consolidation and ${nonSermonChunks.length} non-sermon chunk(s).`
                : `Organizes ${allChunks.length} chunk section(s).`,
              evidenceIds: serviceResolved
            }
          },
          ...uniqueFactualLists(allChunks)
        ]
      : [
          {
            kind: 'uncertainty',
            uncertainty: {
              id: stableNoteId('unc-service', serviceRunId),
              text: 'No bounded evidence packs available for this service.'
            }
          }
        ]

  const serviceSection: NoteSection = {
    id: stableNoteId('sec-service', serviceRunId),
    level: 'SERVICE',
    title: 'Service organization',
    startServiceUs: serviceStart,
    endServiceUs: serviceEnd,
    childSectionIds: childIds,
    blocks: serviceBlocks
  }

  const sections: NoteSection[] = [
    ...chunkSections,
    ...(sermonSection ? [sermonSection] : []),
    serviceSection
  ]

  const sourceHashes: Record<string, string> = {
    packCount: String(packs.length),
    factCount: String(facts.length),
    tipSnippetCount: String(packs.reduce((n, p) => n + p.tipSnippets.length, 0))
  }

  return {
    id: input.documentId ?? stableNoteId('doc', serviceRunId, policy.configVersion),
    serviceRunId,
    status: 'DRAFT',
    configVersion: policy.configVersion || NOTES_CONFIG_VERSION,
    sections,
    provenance: {
      featureId: NOTES_FEATURE_ID,
      taskId: NOTES_TASK_ID,
      configVersion: policy.configVersion || NOTES_CONFIG_VERSION,
      sourceHashes
    }
  }
}
