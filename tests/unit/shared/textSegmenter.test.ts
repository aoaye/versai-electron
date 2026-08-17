import { segmentSentences } from '../../../src/shared/textSegmenter'

const EPHESIANS_1_3_14 =
  'Blessed be the God and Father of our Lord Jesus Christ, who has blessed us in Christ with every spiritual blessing in the heavenly places, even as he chose us in him before the foundation of the world, that we should be holy and blameless before him in love, having predestined us for adoption to himself as sons through Jesus Christ, according to the purpose of his will, to the praise of his glorious grace, with which he has blessed us in the Beloved.'

describe('textSegmenter', () => {
  it('segments Ephesians 1:3-14 joined text as one sentence', () => {
    const sentences = segmentSentences(EPHESIANS_1_3_14, 'en')
    expect(sentences).toHaveLength(1)
    expect(sentences[0]?.segment).toBe(EPHESIANS_1_3_14)
  })

  it('segments a multi-sentence verse into more than one sentence', () => {
    const text = 'God is love. We should love one another. Love never fails.'
    const sentences = segmentSentences(text, 'en')
    expect(sentences.length).toBeGreaterThan(1)
  })
})
