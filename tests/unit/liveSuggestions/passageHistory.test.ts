import {
  createPassageHistoryState,
  extractScripturePassageKey,
  goBackPassageHistory,
  passageChapterId,
  peekPreviousPassage,
  pushPassageHistory
} from '../../../src/shared/liveSuggestions/passageHistory'
import type { ProjectSlide } from '../../../src/shared/types'

function makeScriptureSlide(id: string, reference: string, text = 'Sample text'): ProjectSlide {
  return {
    id,
    text,
    contentKind: 'scripture',
    scripture: {
      arrangement: 'stacked',
      primary: {
        reference,
        text,
        label: 'KJV'
      }
    }
  }
}

function pushSlide(
  state: ReturnType<typeof createPassageHistoryState>,
  slide: ProjectSlide,
  deck: ProjectSlide[] = [slide]
): { state: ReturnType<typeof createPassageHistoryState>; chapterId: string } {
  const extracted = extractScripturePassageKey(slide)
  if (!extracted) throw new Error(`Expected scripture key for ${slide.id}`)
  return {
    state: pushPassageHistory(state, {
      referenceLabel: extracted.referenceLabel,
      passageKey: extracted.key,
      slides: deck,
      activeSlideId: slide.id,
      updatedAtMs: 1000
    }),
    chapterId: passageChapterId(extracted.key)
  }
}

describe('passageHistory', () => {
  it('collapses sequential verses from the same book and chapter in place', () => {
    let state = createPassageHistoryState()
    const v21 = makeScriptureSlide('scripture-KJV-11-18-21', '1 Kings 18:21')
    const v22 = makeScriptureSlide('scripture-KJV-11-18-22', '1 Kings 18:22')
    const v23 = makeScriptureSlide('scripture-KJV-11-18-23', '1 Kings 18:23')

    state = pushSlide(state, v21).state
    state = pushSlide(state, v22).state
    const res = pushSlide(state, v23)

    expect(res.state.entries).toHaveLength(1)
    expect(res.state.entries[0]?.referenceLabel).toBe('1 Kings 18:23')
    expect(peekPreviousPassage(res.state, res.chapterId)).toBeNull()
  })

  it('pushes cross-book and cross-chapter jumps and supports bounce-back', () => {
    let state = createPassageHistoryState()
    const kings21 = makeScriptureSlide('scripture-KJV-11-18-21', '1 Kings 18:21')
    const kings22 = makeScriptureSlide('scripture-KJV-11-18-22', '1 Kings 18:22')
    const matt53 = makeScriptureSlide('scripture-KJV-40-5-3', 'Matthew 5:3')

    state = pushSlide(state, kings21).state
    state = pushSlide(state, kings22).state
    const jumped = pushSlide(state, matt53)
    state = jumped.state

    expect(state.entries).toHaveLength(2)
    expect(peekPreviousPassage(state, jumped.chapterId)?.referenceLabel).toBe('1 Kings 18:22')

    const back1 = goBackPassageHistory(state, jumped.chapterId)
    expect(back1.target?.referenceLabel).toBe('1 Kings 18:22')
    expect(
      peekPreviousPassage(back1.nextState, passageChapterId(back1.target!.passageKey))
        ?.referenceLabel
    ).toBe('Matthew 5:3')

    // Same book, different chapter does NOT collapse
    const kings19 = pushSlide(
      back1.nextState,
      makeScriptureSlide('scripture-KJV-11-19-1', '1 Kings 19:1')
    )
    expect(kings19.state.entries).toHaveLength(3)
  })

  it('bounds history capacity to maxEntries and evicts oldest entries', () => {
    let state = createPassageHistoryState(20)
    for (let ch = 1; ch <= 25; ch += 1) {
      state = pushSlide(
        state,
        makeScriptureSlide(`scripture-KJV-19-${ch}-1`, `Psalms ${ch}:1`)
      ).state
    }
    expect(state.entries).toHaveLength(20)
    expect(state.entries[0]?.referenceLabel).toBe('Psalms 6:1')
    expect(state.entries[19]?.referenceLabel).toBe('Psalms 25:1')
  })

  it('parses paginated IDs, continuous ranges, and non-standard agenda slide IDs', () => {
    const paged = extractScripturePassageKey(
      makeScriptureSlide('scripture-KJV-11-18-22-p2', '1 Kings 18:22')
    )
    expect(paged?.key).toMatchObject({
      bookKey: '1 kings',
      chapter: 18,
      verseStart: 22,
      verseEnd: 22,
      translationId: 'KJV',
      bookNumber: 11
    })

    const cont = extractScripturePassageKey(
      makeScriptureSlide('scripture-KJV-19-23-1-3-continuous', 'Psalms 23:1-3')
    )
    expect(cont?.key).toMatchObject({
      bookKey: 'psalms',
      chapter: 23,
      verseStart: 1,
      verseEnd: 3,
      translationId: 'KJV',
      bookNumber: 19
    })

    const contHyphen = extractScripturePassageKey(
      makeScriptureSlide('scripture-KJV-1769-19-23-1-3-continuous', 'Psalms 23:1-3')
    )
    expect(contHyphen?.key).toMatchObject({
      bookKey: 'psalms',
      chapter: 23,
      verseStart: 1,
      verseEnd: 3,
      translationId: 'KJV-1769',
      bookNumber: 19
    })

    const custom = extractScripturePassageKey(
      makeScriptureSlide('agenda-slide-42', '2 Corinthians 5:17')
    )
    expect(custom?.key).toMatchObject({
      bookKey: '2 corinthians',
      chapter: 5,
      verseStart: 17,
      verseEnd: 17
    })

    // Hyphenated translation IDs, multi-word books, and international book names
    const hyphen = extractScripturePassageKey(
      makeScriptureSlide('scripture-KJV-1769-22-2-1', 'Song of Solomon 2:1')
    )
    expect(hyphen?.key).toMatchObject({
      bookKey: 'song of solomon',
      chapter: 2,
      verseStart: 1,
      translationId: 'KJV-1769',
      bookNumber: 22
    })

    const intl = extractScripturePassageKey(makeScriptureSlide('custom-1', 'Génesis 1:1'))
    expect(intl?.key).toMatchObject({
      bookKey: 'génesis',
      chapter: 1,
      verseStart: 1
    })
  })

  it('preserves stack without duplicating top when returning from a non-scripture slide (null chapter)', () => {
    let state = createPassageHistoryState()
    state = pushSlide(state, makeScriptureSlide('scripture-KJV-11-18-22', '1 Kings 18:22')).state
    state = pushSlide(state, makeScriptureSlide('scripture-KJV-40-5-3', 'Matthew 5:3')).state

    const fromSong = goBackPassageHistory(state, null)
    expect(fromSong.target?.referenceLabel).toBe('Matthew 5:3')
    expect(fromSong.nextState.entries.map((e) => e.referenceLabel)).toEqual([
      '1 Kings 18:22',
      'Matthew 5:3'
    ])
    expect(
      peekPreviousPassage(fromSong.nextState, passageChapterId(fromSong.target!.passageKey))
        ?.referenceLabel
    ).toBe('1 Kings 18:22')
  })
})
