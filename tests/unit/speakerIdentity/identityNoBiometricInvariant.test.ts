/**
 * VRS-277 — static invariant: identity contracts + schema + migration must
 * never expose biometric template / embedding / voiceprint columns.
 * VRS-280+ owns biometric derivatives in dedicated consent-gated tables.
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  FORBIDDEN_BIOMETRIC_COLUMNS,
  assertNoForbiddenIdentityField
} from '../../../src/shared/speakerIdentity'

const REPO_ROOT = path.resolve(__dirname, '../../..')

const FILES_UNDER_REVIEW = [
  'src/shared/speakerIdentity/person.ts',
  'src/shared/speakerIdentity/serviceParticipant.ts',
  'src/shared/speakerIdentity/speakerAssignment.ts',
  'src/shared/speakerIdentity/speakerSuggestion.ts',
  'src/shared/speakerIdentity/voiceEnrollmentConsent.ts',
  'src/shared/speakerIdentity/identityDeletion.ts',
  'src/shared/speakerIdentity/index.ts',
  'src/db/migrations/0036_speaker_identity.sql',
  'src/db/repositories/speakerIdentityRepository.ts'
]

const SCHEMA_FILE = path.join(REPO_ROOT, 'src/db/schema.ts')
const IDENTITY_SCHEMA_TABLE_NAMES = [
  'persons',
  'serviceParticipants',
  'speakerAssignments',
  'speakerSuggestions',
  'voiceEnrollmentConsents',
  'identityDeletionGenerations'
]

function loadIdentitySchemaBlock(): string {
  const raw = fs.readFileSync(SCHEMA_FILE, 'utf8')
  const blocks: string[] = []
  for (const table of IDENTITY_SCHEMA_TABLE_NAMES) {
    const anchor = raw.indexOf(`export const ${table} = sqliteTable`)
    if (anchor === -1) {
      throw new Error(`Identity table not found in schema.ts: ${table}`)
    }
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
 * Look for forbidden names in *declaration* contexts only, not prose. The
 * three families are TS interface/object fields, Drizzle column
 * declarations, and SQL column declarations.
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

describe('identity contracts + schema declare no biometric columns (VRS-277)', () => {
  it('lists a non-empty biometric forbidden manifest', () => {
    expect(FORBIDDEN_BIOMETRIC_COLUMNS.length).toBeGreaterThan(0)
    expect(FORBIDDEN_BIOMETRIC_COLUMNS).toContain('embedding')
    expect(FORBIDDEN_BIOMETRIC_COLUMNS).toContain('voiceprint')
    expect(FORBIDDEN_BIOMETRIC_COLUMNS).toContain('template')
  })

  it.each(FILES_UNDER_REVIEW)('%s declares no biometric column/field', (relPath) => {
    const contents = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
    for (const forbidden of FORBIDDEN_BIOMETRIC_COLUMNS) {
      const hits = findForbiddenDeclarations(contents, forbidden)
      expect(hits).toEqual([])
    }
  })

  it('identity schema table block declares no biometric column', () => {
    const block = loadIdentitySchemaBlock()
    for (const forbidden of FORBIDDEN_BIOMETRIC_COLUMNS) {
      const hits = findForbiddenDeclarations(block, forbidden)
      expect(hits).toEqual([])
    }
  })

  it('assertNoForbiddenIdentityField throws for every biometric field name', () => {
    for (const forbidden of FORBIDDEN_BIOMETRIC_COLUMNS) {
      expect(() =>
        assertNoForbiddenIdentityField({ [forbidden]: 'anything' } as unknown as object)
      ).toThrow(/biometric/)
    }
  })
})
