import { resolveReferenceCanonicalIds } from '../../../src/main/retrieval/retrievalEngine'

describe('resolveReferenceCanonicalIds fused-digit splitting (AI-18)', () => {
  const validCanon = new Set([
    'JHN.1.1',
    'JHN.2.1',
    'JHN.3.1',
    'JHN.3.16',
    'PSA.1.1',
    'PSA.2.1',
    'PSA.23.1',
    'PSA.119.1',
    'PSA.119.105',
    'ROM.1.1',
    'ROM.2.1',
    'ROM.8.1',
    'ROM.8.28'
  ])
  const getOrdinal = (id: string): number | null => (validCanon.has(id) ? 1 : null)

  it('splits fused ASR digits into valid Chapter.Verse canonical IDs', () => {
    expect(
      resolveReferenceCanonicalIds(['JHN.316.1', 'PSA.231.1', 'ROM.828.1'], getOrdinal)
    ).toEqual(['JHN.3.16', 'PSA.23.1', 'ROM.8.28'])
  })

  it('preserves already-valid multi-digit chapter and verse references untouched', () => {
    expect(resolveReferenceCanonicalIds(['JHN.3.16', 'PSA.119.105'], getOrdinal)).toEqual([
      'JHN.3.16',
      'PSA.119.105'
    ])
  })
})
