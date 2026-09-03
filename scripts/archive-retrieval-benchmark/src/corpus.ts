/**
 * Synthetic archive retrieval corpora (VRS-268).
 * Licence-safe fixture text — no copyrighted sermon transcripts.
 */

import { createHash } from 'node:crypto'
import type { ArchiveCorpusSizeClass } from '../../../src/shared/serviceArchive/archiveRetrievalProfile'

export type ArchiveChunkKind = 'transcript' | 'topic' | 'note'

export interface ArchiveCorpusDocument {
  id: string
  serviceRunId: string
  kind: ArchiveChunkKind
  text: string
  /** Deterministic content hash for rebuildability claims. */
  contentHash: string
  tags: readonly string[]
}

export interface ArchiveCorpusQuery {
  id: string
  text: string
  kind: ArchiveChunkKind | 'mixed'
  /** Expected document ids (relevance judgments). */
  relevantIds: readonly string[]
  filter?: {
    kind?: ArchiveChunkKind
    serviceRunId?: string
    tag?: string
  }
}

export interface ArchiveSyntheticCorpus {
  version: 1
  sizeClass: ArchiveCorpusSizeClass
  modelId: string
  dimension: number
  documents: ArchiveCorpusDocument[]
  queries: ArchiveCorpusQuery[]
}

function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

const TOPICS = [
  'grace and forgiveness',
  'community outreach',
  'worship planning',
  'youth discipleship',
  'scripture meditation',
  'pastoral care',
  'mission partnership',
  'hospitality ministry'
] as const

const NOTE_TEMPLATES = [
  'Action item: follow up with volunteers about {topic}.',
  'Observation: congregation responded well to teaching on {topic}.',
  'Reference note linking {topic} to next week plan.'
] as const

const TRANSCRIPT_TEMPLATES = [
  'Today we gather to reflect on {topic} and how it shapes our week.',
  'Let us consider practical steps for {topic} in our neighbourhood.',
  'The reading reminds us that {topic} is central to our shared life.',
  'Questions from the floor about {topic} will be taken after the close.'
] as const

function doc(
  id: string,
  serviceRunId: string,
  kind: ArchiveChunkKind,
  text: string,
  tags: readonly string[]
): ArchiveCorpusDocument {
  return {
    id,
    serviceRunId,
    kind,
    text,
    contentHash: hashText(`${kind}:${text}`),
    tags
  }
}

function buildSizedCorpus(sizeClass: ArchiveCorpusSizeClass): ArchiveSyntheticCorpus {
  const targetDocs = sizeClass === 'small' ? 48 : sizeClass === 'medium' ? 400 : 4_000
  const serviceCount = sizeClass === 'small' ? 4 : sizeClass === 'medium' ? 20 : 80
  const documents: ArchiveCorpusDocument[] = []

  for (let i = 0; i < targetDocs; i += 1) {
    const topic = TOPICS[i % TOPICS.length]!
    const serviceRunId = `run-${(i % serviceCount) + 1}`
    const kind: ArchiveChunkKind = i % 5 === 0 ? 'topic' : i % 5 === 1 ? 'note' : 'transcript'
    const tag = topic.split(' ')[0]!
    let text: string
    if (kind === 'topic') {
      text = `Topic boundary: ${topic}`
    } else if (kind === 'note') {
      text = NOTE_TEMPLATES[i % NOTE_TEMPLATES.length]!.replace('{topic}', topic)
    } else {
      text = TRANSCRIPT_TEMPLATES[i % TRANSCRIPT_TEMPLATES.length]!.replace('{topic}', topic)
    }
    documents.push(doc(`doc-${sizeClass}-${i + 1}`, serviceRunId, kind, text, [tag, kind]))
  }

  const queries: ArchiveCorpusQuery[] = []
  // Lexical-friendly queries that share tokens with gold docs
  for (let q = 0; q < Math.min(16, TOPICS.length * 2); q += 1) {
    const topic = TOPICS[q % TOPICS.length]!
    const gold = documents.filter((d) => d.text.includes(topic)).slice(0, 5)
    if (gold.length === 0) continue
    const first = gold[0]!
    const filter =
      q % 3 === 0 ? { kind: first.kind } : q % 3 === 1 ? { tag: first.tags[0] } : undefined
    const relevantIds = filter
      ? gold
          .filter((d) => {
            if (filter.kind && d.kind !== filter.kind) return false
            if (filter.tag && !d.tags.includes(filter.tag)) return false
            return true
          })
          .map((d) => d.id)
      : gold.map((d) => d.id)
    if (relevantIds.length === 0) continue
    queries.push({
      id: `q-${sizeClass}-${q + 1}`,
      text: topic,
      kind: 'mixed',
      relevantIds,
      filter
    })
  }

  // Exact-ish phrase from a specific transcript
  const anchor = documents.find((d) => d.kind === 'transcript')
  if (anchor) {
    const words = anchor.text.split(/\s+/).slice(2, 6).join(' ')
    queries.push({
      id: `q-${sizeClass}-anchor`,
      text: words,
      kind: 'transcript',
      relevantIds: [anchor.id],
      filter: { serviceRunId: anchor.serviceRunId }
    })
  }

  return {
    version: 1,
    sizeClass,
    modelId: 'hash-32',
    dimension: 32,
    documents,
    queries
  }
}

export function buildSyntheticCorpus(sizeClass: ArchiveCorpusSizeClass): ArchiveSyntheticCorpus {
  return buildSizedCorpus(sizeClass)
}

export function buildAllSyntheticCorpora(): Record<'small' | 'medium', ArchiveSyntheticCorpus> {
  return {
    small: buildSyntheticCorpus('small'),
    medium: buildSyntheticCorpus('medium')
  }
}

/** Large corpus is generated on demand for soak — not required for CI PASS. */
export function buildLargeSyntheticCorpus(): ArchiveSyntheticCorpus {
  return buildSyntheticCorpus('large')
}

export function stableStringify(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}
