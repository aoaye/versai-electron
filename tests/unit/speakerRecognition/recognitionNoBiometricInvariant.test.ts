/**
 * VRS-279 — static invariant: the new `src/shared/speakerRecognition/`
 * module ships no biometric template / embedding / voiceprint field, and
 * the harness likewise never carries a template on its type surface.
 *
 * The existing VRS-277 invariant (`identityNoBiometricInvariant.test.ts`)
 * covers `src/shared/speakerIdentity/`. Together they enforce that no
 * ticket in Epic 45 (through VRS-279) leaks a template into the shared
 * contract layer. VRS-280 owns biometric derivatives in dedicated
 * consent-gated tables that live outside these directories.
 */

import fs from 'node:fs'
import path from 'node:path'
import { FORBIDDEN_BIOMETRIC_COLUMNS } from '../../../src/shared/speakerIdentity'

const REPO_ROOT = path.resolve(__dirname, '../../..')

const FILES_UNDER_REVIEW = [
  'src/shared/speakerRecognition/recognitionProfile.ts',
  'tests/harnesses/speakerRecognition/recognitionGates/types.ts',
  'tests/harnesses/speakerRecognition/recognitionGates/evaluateGates.ts',
  'tests/harnesses/speakerRecognition/recognitionGates/index.ts',
  'src/shared/speakerRecognition/index.ts'
]

/**
 * Look for forbidden names in declaration contexts only, not prose. The three
 * families are TS interface/object fields, Drizzle column declarations, and
 * SQL column declarations. Matches VRS-277 detector.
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

describe('speakerRecognition module declares no biometric fields (VRS-279)', () => {
  it.each(FILES_UNDER_REVIEW)('%s declares no biometric column/field', (relPath) => {
    const contents = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
    for (const forbidden of FORBIDDEN_BIOMETRIC_COLUMNS) {
      const hits = findForbiddenDeclarations(contents, forbidden)
      expect(hits).toEqual([])
    }
  })
})
