import {
  buildSourceDocument,
  hashSourceDocument,
  validateSpanCoverage
} from '../../../src/shared/structuredGeneration/sourceSpans'
import {
  lyricFormattingFixture,
  validateLyricFormattingProposal,
  LYRIC_FORMATTING_TASK_VERSION
} from '../../../src/shared/structuredGeneration/tasks/lyricFormatting'
import {
  validateSlideGroupingProposal,
  SLIDE_GROUPING_TASK_VERSION
} from '../../../src/shared/structuredGeneration/tasks/slideGrouping'
import { validateAnomalyClassificationProposal } from '../../../src/shared/structuredGeneration/tasks/anomalyClassification'
import {
  taxonomySuggestionFixture,
  validateTaxonomySuggestionProposal
} from '../../../src/shared/structuredGeneration/tasks/taxonomySuggestion'
import {
  STRUCTURED_TASK_IDS,
  getStructuredTask
} from '../../../src/shared/structuredGeneration/taskRegistry'

describe('structuredGeneration validators (VRS-209)', () => {
  const atoms = [
    { id: 'a1', text: 'Line one\n' },
    { id: 'a2', text: 'Line two\n' }
  ]

  it('hashes source documents deterministically', () => {
    const h1 = hashSourceDocument(atoms)
    const h2 = hashSourceDocument(atoms)
    expect(h1).toBe(h2)
    expect(h1.length).toBeGreaterThan(0)
  })

  it('validates a conserving lyric formatting proposal', () => {
    const input = lyricFormattingFixture(atoms)
    const result = validateLyricFormattingProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ['a1', 'a2'],
          slides: [{ sourceSpanIds: ['a1', 'a2'] }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(true)
  })

  it('rejects duplicate span usage', () => {
    const input = lyricFormattingFixture(atoms)
    const result = validateLyricFormattingProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ['a1', 'a1'],
          slides: [{ sourceSpanIds: ['a1'] }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(false)
  })

  it('rejects spans reused across sections', () => {
    const input = lyricFormattingFixture(atoms)
    const result = validateLyricFormattingProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ['a1'],
          slides: [{ sourceSpanIds: ['a1'] }]
        },
        {
          proposedType: 'chorus',
          sourceSpanIds: ['a1'],
          slides: [{ sourceSpanIds: ['a1'] }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(false)
  })

  it('validates slide grouping coverage', () => {
    const doc = buildSourceDocument(atoms)
    const result = validateSlideGroupingProposal(
      { document: doc },
      {
        schemaVersion: 1,
        sourceHash: doc.hash,
        taskVersion: SLIDE_GROUPING_TASK_VERSION,
        groups: [{ sourceSpanIds: ['a1', 'a2'] }],
        warnings: []
      }
    )
    expect(result.ok).toBe(true)
  })

  it('rejects duplicate span usage in slide grouping', () => {
    const doc = buildSourceDocument(atoms)
    const result = validateSlideGroupingProposal(
      { document: doc },
      {
        schemaVersion: 1,
        sourceHash: doc.hash,
        taskVersion: SLIDE_GROUPING_TASK_VERSION,
        groups: [{ sourceSpanIds: ['a1', 'a1'] }],
        warnings: []
      }
    )
    expect(result.ok).toBe(false)
  })

  it('rejects slide grouping proposals with forbidden fit fields', () => {
    const doc = buildSourceDocument(atoms)
    const result = validateSlideGroupingProposal(
      { document: doc },
      {
        schemaVersion: 1,
        sourceHash: doc.hash,
        taskVersion: SLIDE_GROUPING_TASK_VERSION,
        groups: [{ sourceSpanIds: ['a1', 'a2'], resolvedFontScale: 0.5 }],
        warnings: []
      }
    )
    expect(result.ok).toBe(false)
  })

  it('rejects disallowed taxonomy ids', () => {
    const input = taxonomySuggestionFixture(atoms, ['theme:worship'])
    const result = validateTaxonomySuggestionProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.0.0',
      suggestions: [{ taxonomyId: 'theme:invalid', confidence: 0.5, evidenceSpanIds: ['a1'] }]
    })
    expect(result.ok).toBe(false)
  })

  it('rejects taxonomy proposals with forbidden free-form labels', () => {
    const input = taxonomySuggestionFixture(atoms, ['theme:worship'])
    const result = validateTaxonomySuggestionProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.0.0',
      freeFormLabel: 'Custom Theme',
      suggestions: [{ taxonomyId: 'theme:worship', confidence: 0.5, evidenceSpanIds: ['a1'] }]
    })
    expect(result.ok).toBe(false)
  })

  it('rejects taxonomy proposals with sensitive copyright inference', () => {
    const input = taxonomySuggestionFixture(atoms, ['theme:worship'])
    const result = validateTaxonomySuggestionProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.0.0',
      suggestions: [
        {
          taxonomyId: 'theme:worship',
          confidence: 0.5,
          evidenceSpanIds: ['a1'],
          explanation: 'Copyright owner is Hillsong'
        }
      ]
    })
    expect(result.ok).toBe(false)
  })

  it('registers all epic task ids', () => {
    expect(STRUCTURED_TASK_IDS).toEqual(
      expect.arrayContaining([
        'lyric-formatting',
        'slide-grouping',
        'anomaly-classification',
        'taxonomy-suggestion',
        'topic-consolidation'
      ])
    )
    for (const id of STRUCTURED_TASK_IDS) {
      expect(getStructuredTask(id).id).toBe(id)
    }
  })

  it('detects missing spans in coverage helper', () => {
    expect(validateSpanCoverage(atoms, ['a1']).length).toBeGreaterThan(0)
  })

  it('rejects proposals with replacement lyric fields', () => {
    const input = lyricFormattingFixture(atoms)
    const result = validateLyricFormattingProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      replacementText: 'rewritten',
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ['a1', 'a2'],
          slides: [{ sourceSpanIds: ['a1', 'a2'] }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(false)
  })

  it('validates grapheme split offsets on Unicode fixtures', () => {
    const unicodeAtoms = [{ id: 'u1', text: 'café\n' }]
    const input = lyricFormattingFixture(unicodeAtoms)
    const result = validateLyricFormattingProposal(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ['u1'],
          slides: [{ sourceSpanIds: ['u1'], splitOffsets: [99] }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(false)
  })

  it('accepts anomaly classification with known spans', () => {
    const doc = buildSourceDocument(atoms)
    const result = validateAnomalyClassificationProposal(
      { document: doc },
      {
        schemaVersion: 1,
        sourceHash: doc.hash,
        taskVersion: '1.0.0',
        anomalies: [
          {
            code: 'long_line',
            severity: 'info',
            sourceSpanIds: ['a1'],
            explanation: 'Long'
          }
        ]
      }
    )
    expect(result.ok).toBe(true)
  })

  it('rejects anomaly proposals with forbidden mutation fields', () => {
    const doc = buildSourceDocument(atoms)
    const result = validateAnomalyClassificationProposal(
      { document: doc },
      {
        schemaVersion: 1,
        sourceHash: doc.hash,
        taskVersion: '1.0.0',
        mergedLyrics: 'rewritten',
        anomalies: [
          {
            code: 'long_line',
            severity: 'info',
            sourceSpanIds: ['a1'],
            explanation: 'Long'
          }
        ]
      }
    )
    expect(result.ok).toBe(false)
  })
})
