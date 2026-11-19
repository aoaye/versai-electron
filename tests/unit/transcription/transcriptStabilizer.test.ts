import type { TranscriptionHypothesis } from '../../../src/shared/transcription'
import { TranscriptStabilizer } from '../../../src/main/transcription/transcriptStabilizer'
import { createAlignAttStubPolicy } from '../../../src/main/transcription/policies/alignAttStub'
import { createLocalAgreement2Policy } from '../../../src/main/transcription/policies/localAgreement2'
import { normalizeEnglish } from '../../../src/main/transcription/normalizeEnglish'

function hypothesis(
  text: string,
  kind: TranscriptionHypothesis['kind'] = 'partial',
  overrides: Partial<TranscriptionHypothesis> = {}
): TranscriptionHypothesis {
  return {
    text,
    kind,
    audioTimeMs: 0,
    wallTimeMs: 0,
    backendId: 'test',
    profileId: 'moonshine-base-unified-2000-v1',
    hypothesisContract: 'sliding-window-merged',
    windowStartMs: 0,
    windowEndMs: 1000,
    hopMs: 1000,
    ...overrides
  }
}

describe('normalizeEnglish', () => {
  it('collapses whitespace and optionally strips fillers', () => {
    expect(normalizeEnglish('  hello   there  ')).toBe('hello there')
    expect(normalizeEnglish('well um hello uh there', { stripFillers: true })).toBe(
      'well hello there'
    )
  })
})

describe('LocalAgreement-2', () => {
  it('produces a monotonic committed prefix from a scripted sequence', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
    const first = stabilizer.ingest(hypothesis('in the beginning god'))
    expect(first).not.toBeNull()
    expect(first!.display.committedText).toBe('')
    expect(first!.display.provisionalTail.toLowerCase()).toBe('in the beginning god')

    const second = stabilizer.ingest(hypothesis('in the beginning god created'))
    expect(second!.display.committedText.toLowerCase()).toBe('in the beginning god')
    expect(second!.display.provisionalTail.toLowerCase()).toBe('created')
    expect(second!.display.provisionalTail.toLowerCase()).not.toContain('in the beginning')
    expect(second!.retrieval.committedText).toBe(second!.display.committedText)
    expect(second!.revision).toEqual({
      previousCommitted: '',
      committedText: second!.display.committedText
    })

    const third = stabilizer.ingest(hypothesis('in the beginning god created the heavens'))
    expect(third!.display.committedText.toLowerCase()).toBe('in the beginning god created')
    expect(third!.display.committedText.toLowerCase().startsWith('in the beginning god')).toBe(true)
    expect(third!.display.provisionalTail.toLowerCase()).toBe('the heavens')
    expect(third!.revision?.previousCommitted).toBe(second!.display.committedText)
  })

  it('emits a revision when committed text changes including corrections', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
    stabilizer.ingest(hypothesis('the lord is my shepherd'))
    const agreed = stabilizer.ingest(hypothesis('the lord is my shepherd'))
    expect(agreed!.display.committedText.toLowerCase()).toBe('the lord is my shepherd')
    const corrected = stabilizer.ingest(hypothesis('the lord is my'))
    expect(corrected!.display.committedText.toLowerCase()).toBe('the lord is my')
    expect(corrected!.revision).toEqual({
      previousCommitted: agreed!.display.committedText,
      committedText: corrected!.display.committedText
    })
  })

  it('freezes the previous window when the next hypothesis shares no prefix', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
    stabilizer.ingest(hypothesis('hello there'))
    const next = stabilizer.ingest(hypothesis('my friends'))
    expect(next!.display.committedText.toLowerCase()).toBe('hello there')
    expect(next!.display.provisionalTail.toLowerCase()).toBe('my friends')
  })

  it('stabilizes shifted overlapping windows without dropping stable text', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
    stabilizer.ingest(hypothesis('in the beginning god', 'partial', { windowStartMs: 0 }))
    const second = stabilizer.ingest(
      hypothesis('beginning god created', 'partial', { windowStartMs: 500 })
    )
    expect(second!.display.committedText.toLowerCase()).toBe('in the beginning god')
    expect(second!.display.provisionalTail.toLowerCase()).toBe('created')

    const third = stabilizer.ingest(
      hypothesis('god created the heavens', 'partial', { windowStartMs: 1000 })
    )
    expect(third!.display.committedText.toLowerCase()).toBe('in the beginning god created')
    expect(third!.display.provisionalTail.toLowerCase()).toBe('the heavens')
  })

  it('starts a new provisional tail after final without rewriting the last commit', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
    const done = stabilizer.ingest(hypothesis('amen', 'final'))
    expect(done!.display.committedText.toLowerCase()).toBe('amen')
    expect(done!.display.provisionalTail).toBe('')
    const next = stabilizer.ingest(hypothesis('next verse'))
    expect(next!.display.committedText.toLowerCase()).toBe('amen')
    expect(next!.display.provisionalTail.toLowerCase()).toBe('next verse')
    expect(next!.revision).toBeNull()
  })

  it('skips whitespace-only hypotheses', () => {
    const stabilizer = new TranscriptStabilizer()
    expect(stabilizer.ingest(hypothesis('   '))).toBeNull()
    expect(stabilizer.getSnapshot().display.committedText).toBe('')
  })

  it('commits the remainder on final and clears the provisional tail', () => {
    const policy = createLocalAgreement2Policy()
    policy.ingest('partial one', 'partial')
    const done = policy.ingest('partial one done', 'final')
    expect(done.committedText.toLowerCase()).toContain('done')
    expect(done.provisionalTail).toBe('')
  })

  it('commits streaming-direct partials immediately and switches policy cleanly', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    const p1 = stabilizer.ingest(hypothesis('in the book of', 'partial'))
    expect(p1?.display.committedText).toBe('')
    expect(p1?.display.provisionalTail).toBe('in the book of')

    const f1 = stabilizer.ingest(hypothesis('in the book of habakkuk', 'final'))
    expect(f1?.display.committedText).toBe('In the book of habakkuk')
    expect(f1?.display.provisionalTail).toBe('')
    expect(f1?.revision).toEqual({
      previousCommitted: '',
      committedText: 'In the book of habakkuk'
    })

    const la2 = stabilizer.setPolicy('local-agreement-2')
    expect(la2.policyId).toBe('local-agreement-2')
    expect(la2.display.committedText).toBe('')
  })
})

describe('AlignAtt stub', () => {
  it('keeps text provisional until a final hypothesis', () => {
    const policy = createAlignAttStubPolicy()
    const partial = policy.ingest('hello world', 'partial')
    expect(partial.committedText).toBe('')
    expect(partial.provisionalTail.toLowerCase()).toBe('hello world')
    const finals = policy.ingest('hello world', 'final')
    expect(finals.committedText.toLowerCase()).toBe('hello world')
    expect(finals.provisionalTail).toBe('')
  })
})
