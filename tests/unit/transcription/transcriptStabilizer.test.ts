import type { DisplayTranscript } from '../../../src/shared/transcriptStabilization'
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

describe('VRS-355 ordered dual-pass utterance reconciliation', () => {
  it('keeps U1 and U2 visible in provisionalTail and commits out-of-order finals strictly in arrival order', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })

    const p1 = stabilizer.ingest({
      ...hypothesis('in the beginning', 'partial'),
      utteranceId: 'u1',
      revision: 1
    })
    expect(p1?.display.provisionalTail).toBe('in the beginning')

    // U2 starts before U1 finalizes
    const p2 = stabilizer.ingest({
      ...hypothesis('god created the heavens', 'partial'),
      utteranceId: 'u2',
      revision: 1
    })
    expect(p2?.display.committedText).toBe('')
    expect(p2?.display.provisionalTail).toBe('in the beginning god created the heavens')

    // U2 finalizes before U1 (out-of-order finality) -> U2 waits behind U1
    const f2Early = stabilizer.ingest({
      ...hypothesis('God created the heavens.', 'final'),
      utteranceId: 'u2',
      revision: 2
    })
    expect(f2Early?.display.committedText).toBe('')
    expect(f2Early?.display.provisionalTail).toBe('in the beginning God created the heavens.')
    expect(f2Early?.revision).toBeNull()

    // Late partial for already-finalized queued U2 is ignored
    expect(
      stabilizer.ingest({
        ...hypothesis('stale overwrite attempt', 'partial'),
        utteranceId: 'u2',
        revision: 3
      })
    ).toBeNull()

    // U1 finalizes -> drains both U1 and waiting U2 in strict order
    const f1Late = stabilizer.ingest({
      ...hypothesis('In the beginning', 'final'),
      utteranceId: 'u1',
      revision: 2
    })
    expect(f1Late?.display.committedText).toBe('In the beginning God created the heavens.')
    expect(f1Late?.display.provisionalTail).toBe('')
    expect(f1Late?.revision).toEqual({
      previousCommitted: '',
      committedText: 'In the beginning God created the heavens.'
    })
  })

  it('retires an empty U1 final cleanly and promotes waiting U2', () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    stabilizer.ingest({
      ...hypothesis('uh', 'partial', { hypothesisContract: 'streaming-incremental' }),
      utteranceId: 'u1',
      revision: 1
    })
    stabilizer.ingest({
      ...hypothesis('john three sixteen', 'partial', {
        hypothesisContract: 'streaming-incremental'
      }),
      utteranceId: 'u2',
      revision: 1
    })
    const retired = stabilizer.ingest({
      ...hypothesis('', 'final', { hypothesisContract: 'streaming-incremental' }),
      utteranceId: 'u1',
      revision: 2
    })
    expect(retired?.display.committedText).toBe('')
    expect(retired?.display.provisionalTail).toBe('john three sixteen')

    const committed = stabilizer.ingest({
      ...hypothesis('John 3:16.', 'final', { hypothesisContract: 'cumulative-utterance' }),
      utteranceId: 'u2',
      revision: 2
    })
    expect(committed?.display.committedText).toBe('John 3:16.')
    expect(committed?.display.provisionalTail).toBe('')

    // Empty retirement when queue empties clears streamingDirect lastPartial so an identical U2 partial is not skipped
    stabilizer.ingest({
      ...hypothesis('uh', 'partial', { hypothesisContract: 'streaming-incremental' }),
      utteranceId: 'u3',
      revision: 1
    })
    stabilizer.ingest({
      ...hypothesis('', 'final', { hypothesisContract: 'streaming-incremental' }),
      utteranceId: 'u3',
      revision: 2
    })
    const u4SameText = stabilizer.ingest({
      ...hypothesis('uh', 'partial', { hypothesisContract: 'streaming-incremental' }),
      utteranceId: 'u4',
      revision: 1
    })
    expect(u4SameText?.display.provisionalTail).toBe('uh')

    // Unseen empty final returns null cleanly
    expect(
      stabilizer.ingest({
        ...hypothesis('', 'final', { hypothesisContract: 'streaming-incremental' }),
        utteranceId: 'u-unseen',
        revision: 1
      })
    ).toBeNull()
  })
})

it('does not repeat an agreed prefix when a second utterance queues or a first word changes', () => {
  const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
  function emit(
    text: string,
    utteranceId: string,
    revision: number,
    kind: 'partial' | 'final' = 'partial'
  ): DisplayTranscript {
    return stabilizer.ingest(
      hypothesis(text, kind, { utteranceId, revision, hypothesisContract: 'cumulative-utterance' })
    )!.display
  }
  emit('put on', 'a', 1)
  emit('put on the armour', 'a', 2)
  expect(emit('stand therefore', 'b', 1)).toEqual({
    committedText: 'Put on',
    provisionalTail: 'the armour stand therefore'
  })
  expect(emit('now put on the armour', 'a', 3)).toEqual({
    committedText: '',
    provisionalTail: 'now put on the armour stand therefore'
  })
  expect(emit('now put on the armour', 'a', 4, 'final')).toEqual({
    committedText: 'Now put on the armour',
    provisionalTail: 'stand therefore'
  })
  expect(emit('', 'b', 2, 'final').committedText).toBe('Now put on the armour')
  expect(emit('another reading', 'c', 1).provisionalTail).toBe('another reading')
})

it('restores the full pending utterance after inserting an earlier final', () => {
  const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
  const later = {
    utteranceId: 'b',
    windowStartMs: 5000,
    hypothesisContract: 'cumulative-utterance' as const
  }
  stabilizer.ingest(hypothesis('put on', 'partial', { ...later, revision: 1 }))
  stabilizer.ingest(hypothesis('put on the armour', 'partial', { ...later, revision: 2 }))
  const inserted = stabilizer.ingest(
    hypothesis('be strong', 'final', {
      utteranceId: 'a',
      windowStartMs: 0,
      revision: 1,
      hypothesisContract: 'cumulative-utterance'
    })
  )
  expect(inserted?.display).toEqual({
    committedText: 'Be strong',
    provisionalTail: 'put on the armour'
  })
  expect(
    stabilizer.ingest(hypothesis('put on the armour', 'final', { ...later, revision: 3 }))?.display
      .committedText
  ).toBe('Be strong put on the armour')
})
