import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * VRS-133 AC: installing a translation updates FTS only — vector/chunk artifacts stay pivot-scoped.
 * Asserted as a boundary on the install path (same style as textMeasurementBoundary tests).
 */
describe('multi-translation install boundary (VRS-133)', () => {
  it('bible install rebuilds verse FTS and does not rebuild chunks or vector indexes', () => {
    const src = readFileSync(
      join(__dirname, '../../../src/db/repositories/bibleRepository.ts'),
      'utf8'
    )
    expect(src).toMatch(/rebuildVerseFtsForTranslation\(/)
    expect(src).not.toMatch(/rebuildChunkFtsForPivot/)
    expect(src).not.toMatch(/generateChunks\(/)
    expect(src).not.toMatch(/IndexService/)
    expect(src).not.toMatch(/getIndexService/)
  })
})
