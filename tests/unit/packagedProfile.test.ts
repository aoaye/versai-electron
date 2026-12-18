import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { legacyProfile } from '../../src/main/packagedProfile'

it('preserves the original packaged library without redirecting custom or existing profiles', () => {
  const base = mkdtempSync(join(tmpdir(), 'versai-profile-'))
  try {
    const current = join(base, 'VersAI')
    const legacy = join(base, 'temp-scaffold')
    mkdirSync(legacy)
    expect(legacyProfile(base, current)).toBeUndefined()
    writeFileSync(join(legacy, 'database.db'), '')
    expect(legacyProfile(base, current)).toBe(legacy)
    expect(legacyProfile(base, join(base, 'custom'))).toBeUndefined()
    mkdirSync(current)
    expect(legacyProfile(base, current)).toBeUndefined()
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
