import {
  createTranscriptDisplayPolishInput,
  transcriptDisplayPolishTask
} from '../../../src/shared/structuredGeneration/tasks/transcriptDisplayPolish'
import { validateDisplayPolishDiff } from '../../../src/shared/transcription/transcriptPolishDiffGuard'

describe('validateDisplayPolishDiff & transcriptDisplayPolishTask (AI-14)', () => {
  it('accepts punctuation, capitalization, and removal of the truncated blank-audio marker', () => {
    expect(
      validateDisplayPolishDiff(
        'turn with me to matthew chapter 5 verse 3',
        'Turn with me to Matthew chapter 5, verse 3.'
      )
    ).toEqual({ ok: true, errors: [] })

    expect(
      validateDisplayPolishDiff('The Lord is my shepherd (bla', 'The Lord is my shepherd.')
    ).toEqual({ ok: true, errors: [] })
  })

  it('rejects any altered digits or number words', () => {
    const digitRes = validateDisplayPolishDiff(
      'Open your Bibles to John 3:16 today.',
      'Open your Bibles to John 3:17 today.'
    )
    expect(digitRes.ok).toBe(false)

    const wordNumRes = validateDisplayPolishDiff(
      'Reading from First Timothy chapter 2 verse 1.',
      'Reading from Second Timothy chapter 2 verse 1.'
    )
    expect(wordNumRes.ok).toBe(false)
  })

  it('rejects dropped, swapped, or hallucinated Bible book names', () => {
    const swappedBook = validateDisplayPolishDiff(
      'Let us read from John chapter 3.',
      'Let us read from Luke chapter 3.'
    )
    expect(swappedBook.ok).toBe(false)
  })

  it('rejects unrelated semantic word substitutions and large rewrites', () => {
    const semanticSwap = validateDisplayPolishDiff(
      'Amazing grace how sweet the sound that saved a wretch like me.',
      'Amazing wrath how sweet the sound that saved a wretch like me.'
    )
    expect(semanticSwap.ok).toBe(false)

    const hallucinatedClause = validateDisplayPolishDiff(
      'Welcome to service this morning.',
      'Welcome to service this morning and please turn to Genesis chapter 1.'
    )
    expect(hallucinatedClause.ok).toBe(false)
  })

  it.each([
    ['Recording by Eden Ray Hedrick', 'recording by eden ray hedrick'],
    ['Read John B. Frazier.', 'Read John B Frazier.'],
    ['we shall not go today', 'We shall now go today.'],
    ['pray pray with me', 'Pray with me.'],
    ['the reading (not today)', 'The reading.'],
    ['José is here', 'Jose is here.'],
    ['一起祷告', '一起唱歌'],
    ['costs 5 today', 'Costs $5 today.'],
    ['read 3:16', 'Read 3.16.']
  ])('rejects a lexical or numeric change in %s', (raw, candidate) => {
    expect(validateDisplayPolishDiff(raw, candidate).ok).toBe(false)
  })

  it('validates schema envelope and diff guard inside transcriptDisplayPolishTask', () => {
    const input = createTranscriptDisplayPolishInput('turn to matthew chapter 5 verse 3')
    const valid = transcriptDisplayPolishTask.validate(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.1.0',
      polishedText: 'Turn to Matthew chapter 5, verse 3.'
    })
    expect(valid.ok).toBe(true)

    const invalid = transcriptDisplayPolishTask.validate(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.1.0',
      polishedText: 'Turn to Matthew chapter 5, verse 4.'
    })
    expect(invalid.ok).toBe(false)
  })
})
