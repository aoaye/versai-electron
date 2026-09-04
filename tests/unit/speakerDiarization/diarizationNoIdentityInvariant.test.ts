/**
 * VRS-276 — static invariant: diarization schema and shared contracts must
 * never expose person/identity/enrollment columns (AC #2). Enforcing this at
 * the test layer catches future contract drift into VRS-277 territory.
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  FORBIDDEN_IDENTITY_COLUMNS,
  anonymousClusterLabelSchema,
  assertAnonymousClusterLabel
} from '../../../src/shared/speakerDiarization'

const REPO_ROOT = path.resolve(__dirname, '../../..')

const FILES_UNDER_REVIEW = [
  'src/db/migrations/0035_speaker_diarization.sql',
  'src/shared/speakerDiarization/diarizationRun.ts',
  'src/shared/speakerDiarization/adapter.ts',
  'src/db/repositories/diarizationRepository.ts',
  'src/main/speakerDiarization/manualBaselineAdapter.ts',
  'src/main/speakerDiarization/speakerDiarizationHost.ts'
]

// Schema declarations for diarization tables live inside src/db/schema.ts.
// We only search the diarization-scoped table blocks to avoid matching
// unrelated (e.g. `name` columns in songs/media).
const SCHEMA_FILE = path.join(REPO_ROOT, 'src/db/schema.ts')
const DIARIZATION_SCHEMA_TABLE_NAMES = ['diarizationRuns', 'speakerClusters', 'speakerTurns']

function loadDiarizationSchemaBlock(): string {
  const raw = fs.readFileSync(SCHEMA_FILE, 'utf8')
  const blocks: string[] = []
  for (const table of DIARIZATION_SCHEMA_TABLE_NAMES) {
    const anchor = raw.indexOf(`export const ${table} = sqliteTable`)
    if (anchor === -1) {
      throw new Error(`Diarization table not found in schema.ts: ${table}`)
    }
    // Best-effort block termination — every diarization table declaration
    // ends with `)\n` at the top level. Scan until a balanced closing paren.
    let depth = 0
    let end = anchor
    for (let i = anchor; i < raw.length; i++) {
      const ch = raw[i]!
      if (ch === '(') depth += 1
      else if (ch === ')') {
        depth -= 1
        if (depth === 0) {
          end = i + 1
          break
        }
      }
    }
    blocks.push(raw.slice(anchor, end))
  }
  return blocks.join('\n')
}

/**
 * We look for forbidden names in declaration contexts only, not prose commentary:
 *   - TS interface / object fields:  `foo:` or `foo?:`
 *   - Drizzle column declarations:   `text('foo'` / `integer('foo'` / `real('foo'` / `blob('foo'`
 *   - SQL column declarations:       `` `foo` <type> ``
 * A test-only violation match includes what would have to change to fix it.
 */
function findForbiddenDeclarations(contents: string, forbidden: string): string[] {
  const patterns: RegExp[] = [
    new RegExp(`\\b${forbidden}\\??\\s*:`),
    new RegExp(`(?:text|integer|real|blob)\\(\\s*['"]${forbidden}['"]`),
    new RegExp('`' + forbidden + '`\\s+(?:text|integer|real|blob)')
  ]
  const hits: string[] = []
  for (const p of patterns) {
    const match = contents.match(p)
    if (match) hits.push(match[0])
  }
  return hits
}

describe('diarization schema + contracts contain no identity columns (VRS-276 AC #2)', () => {
  it('lists a non-empty forbidden columns manifest', () => {
    expect(FORBIDDEN_IDENTITY_COLUMNS.length).toBeGreaterThan(0)
  })

  it.each(FILES_UNDER_REVIEW)('%s declares no forbidden identity column/field', (relPath) => {
    const contents = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
    for (const forbidden of FORBIDDEN_IDENTITY_COLUMNS) {
      const hits = findForbiddenDeclarations(contents, forbidden)
      expect(hits).toEqual([])
    }
  })

  it('diarization schema block declares no forbidden identity column', () => {
    const block = loadDiarizationSchemaBlock()
    for (const forbidden of FORBIDDEN_IDENTITY_COLUMNS) {
      const hits = findForbiddenDeclarations(block, forbidden)
      expect(hits).toEqual([])
    }
  })

  it('accepts anonymous cluster labels only (unknown | speaker_* | cluster_*)', () => {
    for (const good of ['unknown', 'speaker_a', 'speaker_1', 'cluster_foo']) {
      expect(anonymousClusterLabelSchema.safeParse(good).success).toBe(true)
      expect(() => assertAnonymousClusterLabel(good)).not.toThrow()
    }
    for (const bad of ['Alice', 'pastor_bob', 'known:jim', 'John Smith', '']) {
      expect(anonymousClusterLabelSchema.safeParse(bad).success).toBe(false)
      expect(() => assertAnonymousClusterLabel(bad)).toThrow()
    }
  })
})
