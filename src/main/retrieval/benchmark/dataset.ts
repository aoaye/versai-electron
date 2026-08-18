import { readFileSync } from 'node:fs'
import { degradeQuery } from './degrade'
import { isCanonicalVerseId } from '../../../shared/retrieval/canonicalRef'
import type { BenchmarkQuery, QueryClass, QuerySurface } from '../../../shared/retrieval/types'

const QUERY_CLASSES: readonly QueryClass[] = [
  'exact_quotation',
  'paraphrase',
  'conceptual',
  'sermon_phrasing',
  'multi_verse',
  'noisy_transcript'
]

const SURFACES: readonly QuerySurface[] = ['typed', 'spoken']

interface RawQuery {
  id: string
  query: string
  expected: string[]
  class: QueryClass
  language?: string
  surface: QuerySurface
  wordingSource?: string
  provenance?: string
}

function isQueryClass(value: string): value is QueryClass {
  return (QUERY_CLASSES as readonly string[]).includes(value)
}

function isSurface(value: string): value is QuerySurface {
  return (SURFACES as readonly string[]).includes(value)
}

export function parseBenchmarkQueries(raw: unknown): BenchmarkQuery[] {
  if (!Array.isArray(raw)) {
    throw new Error('Benchmark dataset must be a JSON array')
  }

  return raw.map((row, index) => {
    if (!row || typeof row !== 'object') {
      throw new Error(`Dataset row ${index} is not an object`)
    }
    const candidate = row as Partial<RawQuery>
    if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
      throw new Error(`Dataset row ${index} is missing id`)
    }
    if (typeof candidate.query !== 'string' || !candidate.query.trim()) {
      throw new Error(`Query ${candidate.id} is missing query text`)
    }
    if (!Array.isArray(candidate.expected) || candidate.expected.length === 0) {
      throw new Error(`Query ${candidate.id} needs expected canonical references`)
    }
    for (const id of candidate.expected) {
      if (!isCanonicalVerseId(id)) {
        throw new Error(`Query ${candidate.id} has invalid canonical id ${id}`)
      }
    }
    if (!candidate.class || !isQueryClass(candidate.class)) {
      throw new Error(`Query ${candidate.id} has invalid class`)
    }
    if (!candidate.surface || !isSurface(candidate.surface)) {
      throw new Error(`Query ${candidate.id} has invalid surface`)
    }
    if (candidate.class === 'noisy_transcript') {
      throw new Error(
        `Query ${candidate.id} must not pre-declare noisy_transcript; variants are generated`
      )
    }

    return {
      id: candidate.id,
      query: candidate.query.trim(),
      expected: candidate.expected,
      class: candidate.class,
      language: candidate.language ?? 'en',
      surface: candidate.surface,
      wordingSource: candidate.wordingSource,
      provenance: candidate.provenance
    }
  })
}

export function loadBenchmarkQueries(filePath: string): BenchmarkQuery[] {
  const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
  return parseBenchmarkQueries(parsed)
}

export function expandNoisyVariants(queries: readonly BenchmarkQuery[]): BenchmarkQuery[] {
  const noisy: BenchmarkQuery[] = queries
    .filter((query) => query.class !== 'noisy_transcript')
    .map((query, index) => {
      const degraded = degradeQuery(query.query, index)
      return {
        id: `${query.id}::noisy`,
        query: degraded.text,
        expected: query.expected,
        class: 'noisy_transcript' as const,
        language: query.language,
        surface: 'spoken' as const,
        wordingSource: query.wordingSource,
        provenance: `${degraded.kind} from ${query.id}`,
        sourceId: query.id,
        sourceClass: query.class
      }
    })
  return [...queries, ...noisy]
}

export function assertDatasetCoverage(queries: readonly BenchmarkQuery[]): void {
  const counts = new Map<QueryClass, number>()
  for (const query of queries) {
    counts.set(query.class, (counts.get(query.class) ?? 0) + 1)
  }
  for (const queryClass of QUERY_CLASSES) {
    const count = counts.get(queryClass) ?? 0
    if (count < 40) {
      throw new Error(`Dataset class ${queryClass} has ${count} queries; need at least 40`)
    }
  }
}

export { QUERY_CLASSES }
