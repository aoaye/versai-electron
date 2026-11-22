import {
  createTranscriptDisplayPolishInput,
  transcriptDisplayPolishTask
} from '../../../src/shared/structuredGeneration/tasks/transcriptDisplayPolish'
import { validateDisplayPolishDiff } from '../../../src/shared/transcription/transcriptPolishDiffGuard'

describe('validateDisplayPolishDiff & transcriptDisplayPolishTask (AI-14)', () => {
  it('accepts punctuation, capitalization, minor phonetic fixes, and leftover parenthetical stripping', () => {
    expect(
      validateDisplayPolishDiff(
        'turn with me to mathew chapter 5 verse 3',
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
    expect(digitRes.errors.join(' ')).toMatch(/Number conservation failed/)

    const wordNumRes = validateDisplayPolishDiff(
      'Reading from First Timothy chapter 2 verse 1.',
      'Reading from Second Timothy chapter 2 verse 1.'
    )
    expect(wordNumRes.ok).toBe(false)
    expect(wordNumRes.errors.join(' ')).toMatch(/Number conservation failed/)
  })

  it('rejects dropped, swapped, or hallucinated Bible book names', () => {
    const swappedBook = validateDisplayPolishDiff(
      'Let us read from John chapter 3.',
      'Let us read from Luke chapter 3.'
    )
    expect(swappedBook.ok).toBe(false)
    expect(swappedBook.errors.join(' ')).toMatch(/Bible book dropped or changed: john/)
  })

  it('rejects unrelated semantic word substitutions and large rewrites', () => {
    const semanticSwap = validateDisplayPolishDiff(
      'Amazing grace how sweet the sound that saved a wretch like me.',
      'Amazing wrath how sweet the sound that saved a wretch like me.'
    )
    expect(semanticSwap.ok).toBe(false)
    expect(semanticSwap.errors.join(' ')).toMatch(/exceeds character distance limit/)

    const hallucinatedClause = validateDisplayPolishDiff(
      'Welcome to service this morning.',
      'Welcome to service this morning and please turn to Genesis chapter 1.'
    )
    expect(hallucinatedClause.ok).toBe(false)
  })

  it('validates schema envelope and diff guard inside transcriptDisplayPolishTask', () => {
    const input = createTranscriptDisplayPolishInput('turn to mathew chapter 5 verse 3')
    const valid = transcriptDisplayPolishTask.validate(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.0.0',
      polishedText: 'Turn to Matthew chapter 5, verse 3.'
    })
    expect(valid.ok).toBe(true)

    const invalid = transcriptDisplayPolishTask.validate(input, {
      schemaVersion: 1,
      sourceHash: input.document.hash,
      taskVersion: '1.0.0',
      polishedText: 'Turn to Matthew chapter 5, verse 4.'
    })
    expect(invalid.ok).toBe(false)
  })
})
