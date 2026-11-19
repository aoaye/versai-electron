import { join } from 'node:path'
import {
  applyLyricProposalPreservesSource,
  applySlideGroupingPreservesLines,
  buildEmptyStructureForConservationTest,
  buildSourceFromFixtureAtoms,
  lyricProposalConservesSource
} from '../../../tests/harnesses/structuredGeneration/verification/contentConservation'
import type { LyricFormattingProposal } from '../../../src/shared/structuredGeneration/tasks/lyricFormatting'
import type { SlideGroupingProposal } from '../../../src/shared/structuredGeneration/tasks/slideGrouping'
import { loadFixtures } from '../../../scripts/structured-generation-spike/src/harness'

const spikeRoot = join(__dirname, '../../../scripts/structured-generation-spike')

describe('structuredGeneration content conservation (VRS-215)', () => {
  const fixtures = loadFixtures(join(spikeRoot, 'fixtures'))

  it('conserves source text for every lyric-formatting fixture expected output', () => {
    const lyricFixtures = fixtures.filter((fixture) => fixture.taskId === 'lyric-formatting')
    expect(lyricFixtures.length).toBeGreaterThanOrEqual(4)
    for (const fixture of lyricFixtures) {
      const source = buildSourceFromFixtureAtoms(fixture.input.atoms)
      const proposal = fixture.expectedOutput as LyricFormattingProposal
      expect(lyricProposalConservesSource(source, proposal)).toBe(true)
    }
  })

  it('preserves source when applying lyric-formatting proposals', () => {
    const fixture = fixtures.find((entry) => entry.id === 'lyric-simple-verse-chorus')
    expect(fixture).toBeDefined()
    const source = buildSourceFromFixtureAtoms(fixture!.input.atoms)
    const structure = buildEmptyStructureForConservationTest(source)
    const proposal = {
      ...(fixture!.expectedOutput as LyricFormattingProposal),
      sourceHash: source.hash
    }
    expect(applyLyricProposalPreservesSource(structure, source, proposal)).toBe(true)
  })

  it('preserves line text when applying slide-grouping proposals', () => {
    const fixture = fixtures.find((entry) => entry.id === 'grouping-two-slides')
    expect(fixture).toBeDefined()
    const source = buildSourceFromFixtureAtoms(fixture!.input.atoms)
    const structure = buildEmptyStructureForConservationTest(source)
    structure.lines = [
      {
        id: 'line-1',
        definitionId: 'def-1',
        ordinal: 0,
        displayText: 'Welcome everyone',
        matchingText: 'welcome everyone'
      },
      {
        id: 'line-2',
        definitionId: 'def-1',
        ordinal: 1,
        displayText: 'We are glad you are here',
        matchingText: 'we are glad you are here'
      }
    ]
    const proposal = {
      ...(fixture!.expectedOutput as SlideGroupingProposal),
      sourceHash: source.hash
    }
    expect(applySlideGroupingPreservesLines(structure, source, proposal)).toBe(true)
  })

  it('rejects lyric proposals that drop duplicate text spans', () => {
    const source = buildSourceFromFixtureAtoms([
      { id: 'a', text: 'Hook\n' },
      { id: 'b', text: 'Hook\n' }
    ])
    const proposal: LyricFormattingProposal = {
      schemaVersion: 1,
      taskVersion: '1.0.0',
      sourceHash: source.hash,
      sections: [
        {
          proposedType: 'chorus',
          sourceSpanIds: ['a'],
          slides: [{ sourceSpanIds: ['a'] }]
        }
      ],
      warnings: []
    }
    expect(lyricProposalConservesSource(source, proposal)).toBe(false)
  })

  it('loads unicode and CRLF fixtures from spike corpus', () => {
    expect(fixtures.some((fixture) => fixture.id === 'lyric-unicode-script')).toBe(true)
    expect(fixtures.some((fixture) => fixture.id === 'lyric-crlf-atoms')).toBe(true)
    expect(fixtures.some((fixture) => fixture.id === 'lyric-repeat-chorus')).toBe(true)
  })
})
