import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { detectDeterministicTaxonomySuggestions } from '../../../src/shared/songModel/deterministicTaxonomySuggestions'
import { applyTaxonomySuggestionsToTags } from '../../../src/shared/songModel/applyTaxonomySuggestions'
import { filterSuppressedTaxonomyFindings } from '../../../src/shared/songModel/taxonomyReviewTypes'

describe('deterministicTaxonomySuggestions (VRS-214)', () => {
  it('suggests worship theme from lyric aliases without SLM', () => {
    const source = buildSourceDocument([
      { id: 'line:1', text: 'We gather here to worship you\n' },
      { id: 'line:2', text: 'With praise and adoration' }
    ])
    const result = detectDeterministicTaxonomySuggestions({
      source,
      existingTags: []
    })
    expect(result.suggestions.some((entry) => entry.taxonomyId === 'theme:worship')).toBe(true)
  })

  it('maps accepted taxonomy IDs to registered tag names', () => {
    const applied = applyTaxonomySuggestionsToTags(
      [],
      [
        {
          findingKey: 'k1',
          taxonomyId: 'theme:worship',
          label: 'Worship',
          confidence: 0.9,
          explanation: 'test',
          evidenceSpanIds: ['line:1'],
          source: 'deterministic'
        }
      ]
    )
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    expect(applied.tags).toEqual(['Worship'])
  })

  it('suppresses dismissed findings for the same source hash', () => {
    const finding = {
      findingKey: 'abc',
      taxonomyId: 'theme:worship',
      label: 'Worship',
      confidence: 0.9,
      explanation: 'test',
      evidenceSpanIds: ['line:1'],
      source: 'deterministic' as const
    }
    const filtered = filterSuppressedTaxonomyFindings([finding], 'hash-1', [
      {
        songId: 's1',
        songVersionId: 'v1',
        findingKey: 'abc',
        sourceHash: 'hash-1',
        decision: 'dismissed',
        createdAt: new Date()
      }
    ])
    expect(filtered).toHaveLength(0)
  })
})
