import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import { lyricsToSlidesWithDisplayFitAndTracking } from '../../../src/renderer/src/utils/lyricsSlidesWithDisplayFit'
import { createLexicalEvidenceMatcher } from '../../../src/shared/lyricTracking/evidence'
import { buildLyricsSlidesAndTracking } from '../../../src/shared/lyricTracking'
import {
  BoundedQueue,
  CoalesceSlot,
  createLyricTrackingCoordinator
} from '../../../src/shared/lyricTracking/coordinator'
import type { ServiceEvent } from '../../../src/shared/serviceEvents'
import type { StabilizedTranscriptSnapshot } from '../../../src/shared/transcriptStabilization'
import { parseLibrarySongIdFromAgendaItemId } from '../../../src/renderer/src/live/lyricTrackingLiveBind'

const LYRICS = `[verse]
Amazing grace how sweet the sound
That saved a wretch like me
[chorus]
How sweet the sound`

function factual(
  partial: Pick<ServiceEvent, 'eventType' | 'payload'> &
    Partial<Pick<ServiceEvent, 'id' | 'startMs' | 'dataLevel'>>
): ServiceEvent {
  return {
    id: partial.id ?? `evt-${Math.random().toString(36).slice(2)}`,
    serviceRunId: 'run-1',
    sequence: 1,
    eventType: partial.eventType,
    dataLevel: partial.dataLevel ?? 'FACTUAL',
    source: 'OPERATOR',
    startMs: partial.startMs ?? 0,
    endMs: null,
    observedAt: new Date(0),
    confidence: null,
    payload: partial.payload,
    parentEventId: null,
    supersedesEventId: null,
    createdAt: new Date(0)
  }
}

function transcript(
  committed: string,
  provisional = '',
  withRevision = true
): StabilizedTranscriptSnapshot {
  return {
    display: { committedText: committed, provisionalTail: provisional },
    retrieval: { committedText: committed },
    revision: withRevision ? { previousCommitted: '', committedText: committed } : null,
    policyId: 'local-agreement-2'
  }
}

describe('lyricTrackingCoordinator (VRS-167)', () => {
  it('accepts the opening words of a new song after a long prior song and advances at wall speed', () => {
    let nowMs = 0
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => nowMs })
    const context = {
      serviceRunId: 'run',
      itemId: 'first',
      songId: 'first',
      lyrics: 'Old familiar song'
    }
    coordinator.bindLiveSong(context)
    nowMs = 180000
    coordinator.ingestTranscript(transcript('Old familiar song'))
    coordinator.unbindLiveSong()
    const bound = coordinator.bindLiveSong({
      ...context,
      itemId: 'next',
      songId: 'next',
      lyrics: 'Amazing grace how sweet the sound'
    })
    nowMs += 800
    coordinator.ingestTranscript(transcript('Amazing grace how sweet the sound'))
    const tracker = coordinator.getSnapshot().tracker!
    expect(tracker.slideId).toBe('next-1')
    expect(tracker.tMs - bound.tracker!.tMs).toBeGreaterThanOrEqual(799)
    expect(tracker.sourceRevision).toBe(bound.document!.sourceRevision)
  })

  it('matches a complete committed line against the split deck after an anchor', () => {
    let nowMs = 0
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => nowMs })
    const first = 'Amazing grace how sweet the sound'
    const second = 'That saved a wretch like me'
    coordinator.bindLiveSong({
      serviceRunId: 'run',
      itemId: 'hymn',
      songId: 'hymn',
      lyrics: '[verse]\n' + first + '\n' + second,
      slides: [
        { id: 'first', sourceSlideId: 'hymn-1', text: first },
        { id: 'second', sourceSlideId: 'hymn-1', text: second }
      ],
      initialSlideId: 'first'
    })
    nowMs = 10000
    const committed = first + ' ' + first + ' ' + second
    coordinator.ingestTranscript({
      ...transcript(committed),
      revision: { previousCommitted: first + ' ' + first, committedText: committed }
    })
    expect(
      coordinator.getSnapshot().followSuggestions.find((s) => s.kind === 'current')?.slideId
    ).toBe('second')
  })

  it('recovers a skipped verse from fragmented finals after a long repeated chorus', () => {
    let nowMs = 0
    const matcher = createLexicalEvidenceMatcher()
    const match = jest.spyOn(matcher, 'match')
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => nowMs, matcher })
    const chorus = 'We sing together through the night'
    const target = 'Morning breaks across the hills'
    const { document } = coordinator.bindLiveSong({
      serviceRunId: 'run',
      itemId: 'song',
      songId: 'song',
      lyrics: '[chorus]\n' + chorus + '\n\n[verse]\nCome to the river\n\n[verse]\n' + target
    })
    let committed = ''
    for (const fragment of [
      chorus,
      chorus,
      chorus,
      chorus,
      'Morning',
      'breaks across',
      'the hills'
    ]) {
      const previousCommitted = committed
      committed = (committed + ' ' + fragment).trim()
      nowMs += 2000
      coordinator.ingestTranscript({
        ...transcript(committed),
        revision: { previousCommitted, committedText: committed }
      })
    }
    expect(match.mock.calls.at(-1)?.[0].committedText).toBe(target)
    expect(
      coordinator.getSnapshot().followSuggestions.find((s) => s.kind === 'current')?.slideId
    ).toBe(document!.slides[2]!.slideId)
  })

  it('maps repeated split pages to their own lines in pagination order', () => {
    const block = 'Lift every voice\nSing with joy'
    const context = {
      serviceRunId: 'run',
      itemId: 'song',
      songId: 'song',
      lyrics: [block, 'Join together\nRaise the song', block].join('\n')
    }
    const coordinator = createLyricTrackingCoordinator()
    const source = coordinator.bindLiveSong(context).document!.slides[0]!
    const pages = [block, 'Join together\nRaise the song', block].map((text, pageIndex) => ({
      id: 'page-' + pageIndex,
      sourceSlideId: source.slideId,
      pageIndex,
      pageCount: 3,
      text
    }))
    const deck = coordinator.bindLiveSong({ ...context, slides: pages.reverse() }).document!
    expect(deck.slidesById['page-0']!.lineIds).toEqual(source.lineIds.slice(0, 2))
    expect(deck.slidesById['page-2']!.lineIds).toEqual(source.lineIds.slice(4, 6))
  })

  it('cues the next slide from provisional words and withdraws it when they change', () => {
    let nowMs = 1000
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => nowMs })
    const bound = coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-a-1',
      songId: 'a',
      lyrics: '[verse]\nAmazing grace how sweet the sound\nThat saved a wretch like me',
      slides: [
        { id: 'page-1', sourceSlideId: 'song-a-1-1', text: 'Amazing grace how sweet the sound' },
        { id: 'page-2', sourceSlideId: 'song-a-1-1', text: 'That saved a wretch like me' }
      ]
    })
    const [current, next] = bound.document!.slides
    expect(next?.occurrenceId).toBe(current?.occurrenceId)
    const committed = 'Amazing grace how sweet the sound'
    coordinator.ingestTranscript(transcript(committed))
    expect(coordinator.getSnapshot().tracker?.slideId).toBe(current!.slideId)
    nowMs += 500

    coordinator.ingestTranscript(transcript(committed, 'that saved', false))
    expect(coordinator.getSnapshot().followSuggestions.some((s) => s.kind === 'early')).toBe(false)

    coordinator.ingestTranscript(transcript(committed, 'sweet the sound that saved a', false))
    const snapshot = coordinator.getSnapshot()
    expect(snapshot.tracker?.slideId).toBe(current!.slideId)
    expect(snapshot.followSuggestions.find((s) => s.kind === 'early')?.slideId).toBe(next!.slideId)
    expect(coordinator.getDiagnostics().traces.at(-1)?.suggestedSlideId).toBe(next!.slideId)

    coordinator.ingestTranscript(transcript(committed, 'that sounds familiar', false))
    expect(coordinator.getSnapshot().followSuggestions.some((s) => s.kind === 'early')).toBe(false)

    coordinator.ingestTranscript(transcript(committed, 'that saved a', false))
    const anchored = coordinator.manualAnchor({ slideId: next!.slideId })
    expect(anchored.tracker?.slideId).toBe(next!.slideId)
    expect(anchored.followSuggestions.some((s) => s.kind === 'early')).toBe(false)
  })

  it('does not cue an identical next-slide phrase from the current lyric', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    const bound = coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-a-1',
      songId: 'a',
      lyrics: '[chorus]\nHow sweet the sound\nHow sweet the sound forever',
      slides: [
        { id: 'page-1', sourceSlideId: 'song-a-1-1', text: 'How sweet the sound' },
        { id: 'page-2', sourceSlideId: 'song-a-1-1', text: 'How sweet the sound forever' }
      ]
    })
    expect(bound.document?.slides).toHaveLength(2)
    coordinator.ingestTranscript(transcript('How sweet the sound'))
    coordinator.ingestTranscript(transcript('How sweet the sound', 'how sweet the sound', false))
    expect(coordinator.getSnapshot().followSuggestions.some((s) => s.kind === 'early')).toBe(false)
  })

  it.each([
    [{ maxWords: 2 }, 'One Two Three Four', ['One Two', 'Three Four', 'Five Six']],
    [{ maxCharacters: 6 }, 'One Two Three Four', ['One', 'Two', 'Three', 'Four', 'Five', 'Six']],
    [{ linesPerSlide: 2 }, 'One\nTwo  \nOne\nTwo', ['One\nTwo', 'One\nTwo', 'Five Six']],
    [{ maxWords: 2 }, 'One Two Three\nFour', ['One Two', 'Three\nFour', 'Five Six']]
  ] as const)(
    'maps every projected page and anchor with %j and %s',
    async (splitRules, verse, expected) => {
      const lyrics = '[verse]\n' + verse + '\n[chorus]\nFive Six'
      const template = createBlankDisplayTemplate('manual-test')
      template.splitRules = splitRules
      const { slides, document: preview } = await lyricsToSlidesWithDisplayFitAndTracking(
        lyrics,
        'song:a',
        { songId: 'a', templates: [template], assignments: { defaults: { song: template.id } } }
      )
      expect(slides.map((s) => s.text)).toEqual(expected)
      for (const slide of slides) {
        const session = createLyricTrackingCoordinator().bindLiveSong({
          serviceRunId: 'run',
          itemId: 'song:a',
          songId: 'a',
          lyrics,
          slides,
          initialSlideId: slide.id
        })
        const doc = session.document!
        expect(session.tracker?.slideId).toBe(slide.id)
        for (const deck of [preview, doc]) {
          const content = deck.slidesById[slide.id].lineIds
            .map((id) => deck.linesById[id].displayText)
            .join(' ')
            .replace(/\s+/g, ' ')
          expect(content).toContain(slide.text.replace(/\s+/g, ' '))
        }
      }
    }
  )

  it('anchors the final custom split after a repeated lyric without shifting the chorus', () => {
    const lyrics = '[verse]\nOne\nTwo\nOne\nTwo\n[chorus]\nFive\nSix'
    const { slides } = buildLyricsSlidesAndTracking({
      lyrics,
      songId: 'a',
      idPrefix: 'song:a',
      splitRules: { linesPerSlide: 2 }
    })
    expect(slides).toHaveLength(3)
    const result = createLyricTrackingCoordinator().bindLiveSong({
      serviceRunId: 'run',
      itemId: 'song:a',
      songId: 'a',
      lyrics,
      slides,
      initialSlideId: slides[2].id
    })
    const doc = result.document!
    expect(doc.slides.map((s) => s.lineIds.map((id) => doc.linesById[id].displayText))).toEqual([
      ['One', 'Two'],
      ['One', 'Two'],
      ['Five', 'Six']
    ])
    expect(doc.slides[1].lineIds).not.toEqual(doc.slides[0].lineIds)
    expect(result.tracker?.slideId).toBe(slides[2].id)
  })

  it.each(['orig', 'copy'])(
    'keeps imported blank spacers out of lyric anchors for %s',
    (itemId) => {
      const slides = [
        '',
        'One',
        '  ',
        'Three',
        '',
        '[Instrumental]',
        '[Chorus]\nFour',
        '  [Verse] \rFive',
        '[Chorus]\r\nSix',
        '[Verse]\rSeven',
        '[Chorus] ',
        'Eight'
      ].map((text, index) => ({ id: 'orig-' + (index + 1), text }))
      const lyrics = slides.map((s) => s.text).join('\n\n')
      const result = createLyricTrackingCoordinator().bindLiveSong({
        serviceRunId: 'run',
        itemId,
        songId: itemId,
        lyrics,
        slides,
        initialSlideId: 'orig-4'
      })
      expect(result.tracker?.slideId).toBe('orig-4')
      const doc = result.document!
      expect(
        doc.slides.map((s) => [s.slideId, s.lineIds.map((id) => doc.linesById[id].displayText)])
      ).toEqual([
        ['orig-2', ['One']],
        ['orig-4', ['Three']],
        ['orig-7', ['Four']],
        ['orig-8', ['Five']],
        ['orig-9', ['Six']],
        ['orig-10', ['Seven']],
        ['orig-12', ['Eight']]
      ])
    }
  )

  it('anchors copied pages with foreign IDs only when the ordered lyrics still match', () => {
    const coordinator = createLyricTrackingCoordinator()
    const context = {
      serviceRunId: 'run',
      itemId: 'new-id',
      songId: 's',
      lyrics:
        '[verse]\nRadiant morning breaks\nGolden rivers carry us\n[chorus]\nRadiant morning breaks\nGolden rivers carry us',
      initialSlideId: 'c2',
      slides: [
        { id: 'v1', sourceSlideId: 'old-1', text: 'Radiant morning breaks' },
        { id: 'v2', sourceSlideId: 'old-1', text: 'Golden rivers carry us' },
        { id: 'c1', sourceSlideId: 'old-2', text: 'Radiant morning breaks' },
        { id: 'c2', sourceSlideId: 'old-2', text: 'Golden rivers carry us' }
      ]
    }
    const result = coordinator.bindLiveSong(context)
    const slides = result.document!.slides
    expect(slides.map((s) => s.slideId)).toEqual(['v1', 'v2', 'c1', 'c2'])
    expect(slides[1].occurrenceId).not.toEqual(slides[3].occurrenceId)
    expect(result.tracker?.slideId).toBe('c2')
    context.slides[0].text = 'Different song'
    const mismatch = coordinator.bindLiveSong(context)
    expect(mismatch.document?.slides).toHaveLength(0)
    expect(mismatch.health).toBe('DEGRADED')
    expect(mismatch.lastError).toContain('Advance slides manually')
  })

  it('withholds a provisional cue when another occurrence supports the same transition', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    const lyrics =
      '[verse]\nRadiant morning breaks\nGolden rivers carry us\n[chorus]\nRadiant morning breaks\nGolden rivers carry us'
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'repeat',
      songId: 'repeat',
      lyrics,
      slides: [
        { id: 'v1', sourceSlideId: 'repeat-1', text: 'Radiant morning breaks' },
        { id: 'v2', sourceSlideId: 'repeat-1', text: 'Golden rivers carry us' },
        { id: 'c1', sourceSlideId: 'repeat-2', text: 'Radiant morning breaks' },
        { id: 'c2', sourceSlideId: 'repeat-2', text: 'Golden rivers carry us' }
      ]
    })
    coordinator.manualAnchor({ slideId: 'v1' })
    coordinator.ingestTranscript(transcript('radiant morning breaks', 'golden rivers carry', false))
    const snapshot = coordinator.getSnapshot()
    expect(snapshot.tracker?.slideId).toBe('v1')
    expect(snapshot.followSuggestions.some((suggestion) => suggestion.kind === 'early')).toBe(false)
  })

  it('clears tracker position and queues on song switch bind', () => {
    const songB = `[verse]
Be thou my vision
O lord of my heart`

    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-a-1',
      songId: 'a',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestTranscript(transcript('amazing grace how sweet the sound'))
    expect(coordinator.getSnapshot().tracker?.lineId).not.toBeNull()

    const snapB = coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-b-1',
      songId: 'b',
      lyrics: songB,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(snapB.health).toBe('ACTIVE')
    expect(snapB.tracker?.lineId).toBeNull()
    expect(coordinator.queueStats().provisionalPending).toBe(false)
    expect(coordinator.queueStats().committed).toBe(0)
    expect(coordinator.queueStats().factual).toBe(0)
  })

  it('manualAnchor re-anchors without requiring factual operator events', () => {
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-abc-1',
      songId: 'abc',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const targetSlide = document.slides[0]!.slideId
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const snap = coordinator.manualAnchor({ slideId: targetSlide })
    expect(snap.tracker?.slideId).toBe(targetSlide)
    expect(snap.followSuggestions.some((s) => s.kind === 'current')).toBe(true)
  })

  it('labels repeated sections distinctly in followSuggestions', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    const snap = coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z',
      initialSlideId: buildLyricsSlidesAndTracking({
        lyrics: LYRICS,
        idPrefix: 'song-abc-1',
        songId: 'abc',
        songUpdatedAt: '2026-01-01T00:00:00.000Z'
      }).document.slides[0]!.slideId
    })
    const labels = snap.followSuggestions.map((s) => s.occurrenceLabel)
    expect(labels.some((label) => /#\d/.test(label))).toBe(true)
  })

  it('seeds a manual anchor from initialSlideId on bind (take/song-switch)', () => {
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-abc-1',
      songId: 'abc',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const targetSlide = document.slides[0]!.slideId
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    const snap = coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z',
      initialSlideId: targetSlide
    })
    expect(snap.health).toBe('ACTIVE')
    expect(snap.tracker?.slideId).toBe(targetSlide)
    expect(snap.tracker?.mode).toBe('TRACKING')
  })

  it('stays OFF until bindLiveSong and does not activate from factual alone', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    expect(coordinator.getSnapshot().health).toBe('OFF')

    coordinator.ingestFactualEvent(
      factual({
        eventType: 'SONG_STARTED',
        payload: { payloadVersion: 1, itemId: 'song-abc-1', title: 'Grace' }
      })
    )
    expect(coordinator.getSnapshot().health).toBe('OFF')

    const snap = coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(snap.health).toBe('ACTIVE')
    expect(snap.itemId).toBe('song-abc-1')
    expect(snap.tracker).not.toBeNull()
  })

  it('ignores INTERPRETED events so AI suggestions cannot become manual anchors', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-abc-1',
      songId: 'abc',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const targetSlide = document.slides[0]?.slideId
    expect(targetSlide).toBeTruthy()

    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })

    coordinator.ingestFactualEvent(
      factual({
        eventType: 'OPERATOR_ACTION',
        dataLevel: 'INTERPRETED',
        payload: { payloadVersion: 1, action: 'take' }
      })
    )
    coordinator.ingestFactualEvent(
      factual({
        eventType: 'SLIDE_DISPLAYED',
        dataLevel: 'INTERPRETED',
        payload: { payloadVersion: 1, slideId: targetSlide!, itemId: 'song-abc-1' }
      })
    )
    expect(coordinator.getSnapshot().tracker?.slideId).toBeNull()
  })

  it('re-anchors only after confirmed operator action + SLIDE_DISPLAYED', () => {
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-abc-1',
      songId: 'abc',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const targetSlide = document.slides[Math.min(1, document.slides.length - 1)]!.slideId

    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })

    // Slide alone must not anchor
    coordinator.ingestFactualEvent(
      factual({
        id: 'slide-alone',
        eventType: 'SLIDE_DISPLAYED',
        startMs: 5,
        payload: { payloadVersion: 1, slideId: targetSlide, itemId: 'song-abc-1' }
      })
    )
    expect(coordinator.getSnapshot().tracker?.slideId).toBeNull()

    coordinator.ingestFactualEvent(
      factual({
        id: 'op-2',
        eventType: 'OPERATOR_ACTION',
        startMs: 20,
        payload: { payloadVersion: 1, action: 'next' }
      })
    )
    coordinator.ingestFactualEvent(
      factual({
        id: 'slide-2',
        eventType: 'SLIDE_DISPLAYED',
        startMs: 21,
        payload: { payloadVersion: 1, slideId: targetSlide, itemId: 'song-abc-1' }
      })
    )

    expect(coordinator.getSnapshot().tracker?.slideId).toBe(targetSlide)
    const reanchor = coordinator
      .getDiagnostics()
      .traces.find((t) => t.operatorAction === 'reanchor' && t.displayedSlideId === targetSlide)
    expect(reanchor).toBeTruthy()
  })

  it('stops on song end and service end', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestFactualEvent(
      factual({
        eventType: 'SONG_ENDED',
        payload: { payloadVersion: 1, itemId: 'song-abc-1' }
      })
    )
    expect(coordinator.getSnapshot().health).toBe('OFF')

    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestFactualEvent(
      factual({ eventType: 'SERVICE_ENDED', payload: { payloadVersion: 1 } })
    )
    expect(coordinator.getSnapshot().health).toBe('OFF')
  })

  it('keeps tracking when interpreted persistence throws', async () => {
    const coordinator = createLyricTrackingCoordinator({
      nowMs: () => 1000,
      persistInterpreted: () => {
        throw new Error('db down')
      }
    })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(() =>
      coordinator.ingestTranscript(transcript('amazing grace how sweet the sound'))
    ).not.toThrow()
    expect(coordinator.getSnapshot().health).toBe('ACTIVE')
  })

  it('requires a fresh bind after stop (no stale position resume)', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestTranscript(transcript('amazing grace how sweet the sound'))
    const before = coordinator.getSnapshot().tracker?.lineId
    coordinator.stop('restart')
    expect(coordinator.getSnapshot().health).toBe('OFF')
    expect(coordinator.getSnapshot().tracker).toBeNull()

    const rebound = coordinator.bindLiveSong({
      serviceRunId: 'run-2',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(rebound.health).toBe('ACTIVE')
    expect(rebound.tracker?.lineId === before && before != null).toBe(false)
  })

  it('queue helpers enforce hard bounds and coalesce provisionals', () => {
    const q = new BoundedQueue<number>({ maxSize: 3 })
    for (let i = 1; i <= 40; i++) q.push(i)
    expect(q.size()).toBe(3)
    expect(q.droppedCount()).toBe(37)
    expect(q.drain()).toEqual([38, 39, 40])

    const slot = new CoalesceSlot<string>()
    for (let i = 0; i < 100; i++) slot.set(`v-${i}`)
    expect(slot.overwriteCount()).toBe(99)
    expect(slot.take()).toBe('v-99')
    expect(slot.hasValue()).toBe(false)
  })

  it('appends interpreted events with provenance fields when persistence is provided', async () => {
    const events: Array<{
      eventType: string
      confidence: number
      policyVersion: number
      sourceEventIds: string[]
      slideId: string | null
      itemId: string | null
      songId: string | null
    }> = []

    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-abc-1',
      songId: 'abc',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const targetSlide = document.slides[0]!.slideId

    const coordinator = createLyricTrackingCoordinator({
      nowMs: () => 1000,
      persistInterpreted: (e) => {
        events.push(e)
      }
    })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestFactualEvent(
      factual({
        id: 'op-a',
        eventType: 'OPERATOR_ACTION',
        startMs: 1,
        payload: { payloadVersion: 1, action: 'take' }
      })
    )
    coordinator.ingestFactualEvent(
      factual({
        id: 'slide-a',
        eventType: 'SLIDE_DISPLAYED',
        startMs: 2,
        payload: { payloadVersion: 1, slideId: targetSlide, itemId: 'song-abc-1' }
      })
    )

    await Promise.resolve()
    expect(events.length).toBeGreaterThan(0)
    const first = events[0]!
    expect(first.policyVersion).toBeGreaterThan(0)
    expect(first.sourceEventIds).toEqual(['op-a', 'slide-a'])
    expect(first.itemId).toBe('song-abc-1')
    expect(first.songId).toBe('abc')
    expect(typeof first.confidence).toBe('number')
  })
  it('degrades without unbinding when soft-failure is reported', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: LYRICS,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const snap = coordinator.degrade('transcription_stopped')
    expect(snap.health).toBe('DEGRADED')
    expect(snap.itemId).toBe('song-abc-1')
    expect(snap.lastError).toBe('transcription_stopped')
  })

  it('transitions TRACKING -> INSTRUMENTAL after sustained VAD silence and INSTRUMENTAL -> REACQUIRING on speechStart', () => {
    jest.useFakeTimers()
    try {
      let clock = 1000
      const persisted: string[] = []
      const coordinator = createLyricTrackingCoordinator({
        nowMs: () => clock,
        instrumentalSilenceDelayMs: 2000,
        persistInterpreted: (evt) => {
          persisted.push(`${evt.eventType}:${evt.mode}`)
        }
      })
      const { document } = buildLyricsSlidesAndTracking({
        lyrics: LYRICS,
        idPrefix: 'song-abc-1',
        songId: 'abc',
        songUpdatedAt: '2026-01-01T00:00:00.000Z'
      })
      const targetSlide = document.slides[0]!.slideId

      // IDLE must ignore speechEnd
      coordinator.bindLiveSong({
        serviceRunId: 'run-1',
        itemId: 'song-abc-1',
        songId: 'abc',
        lyrics: LYRICS,
        songUpdatedAt: '2026-01-01T00:00:00.000Z'
      })
      coordinator.ingestVadEvent({
        type: 'speechEnd',
        audioTimeMs: 500,
        wallTimeMs: 1500,
        backend: 'energy'
      })
      jest.advanceTimersByTime(2500)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('IDLE')

      // Anchor into TRACKING
      coordinator.manualAnchor({ slideId: targetSlide })

      // SpeechStart while already TRACKING must not wipe slideId or drop into REACQUIRING
      clock = 1100
      coordinator.ingestVadEvent({
        type: 'speechStart',
        audioTimeMs: 999_999,
        wallTimeMs: 2_000,
        backend: 'energy',
        reason: 'vad'
      })
      expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')
      expect(coordinator.getSnapshot().tracker?.slideId).toBe(targetSlide)

      // Synthetic disabled/reset speechEnd edges must be ignored
      clock = 1150
      coordinator.ingestVadEvent({
        type: 'speechEnd',
        audioTimeMs: 500,
        wallTimeMs: 2_100,
        backend: 'energy',
        reason: 'disabled'
      })
      jest.advanceTimersByTime(2500)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')

      // Brief 250ms pause cancelled by speechStart must NOT enter INSTRUMENTAL
      clock = 1200
      coordinator.ingestVadEvent({
        type: 'speechEnd',
        audioTimeMs: 1000,
        wallTimeMs: 2_150,
        backend: 'energy'
      })
      jest.advanceTimersByTime(300)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')
      coordinator.ingestVadEvent({
        type: 'speechStart',
        audioTimeMs: 1300,
        wallTimeMs: 2_450,
        backend: 'energy'
      })
      jest.advanceTimersByTime(2500)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')

      // Sustained VAD silence (>= 2000ms) moves TRACKING -> INSTRUMENTAL using coordinator monotonic clock
      clock = 2000
      coordinator.ingestVadEvent({
        type: 'speechEnd',
        audioTimeMs: 999_999,
        wallTimeMs: 3_000,
        backend: 'energy'
      })
      coordinator.ingestTranscript(transcript('Amazing grace how sweet the sound'))
      clock = 4000
      jest.advanceTimersByTime(2000)
      const instrumentalSnap = coordinator.getSnapshot()
      expect(instrumentalSnap.tracker?.mode).toBe('INSTRUMENTAL')
      expect(instrumentalSnap.tracker?.tMs).toBeLessThan(10_000)

      // Subsequent speechStart moves INSTRUMENTAL -> REACQUIRING
      clock = 4100
      coordinator.ingestVadEvent({
        type: 'speechStart',
        audioTimeMs: 0,
        wallTimeMs: 5_100,
        backend: 'energy'
      })
      expect(coordinator.getSnapshot().tracker?.mode).toBe('REACQUIRING')
      expect(persisted).toContain('LYRIC_TRACKER_STATE_CHANGED:INSTRUMENTAL')
      expect(persisted).toContain('LYRIC_TRACKER_STATE_CHANGED:REACQUIRING')
      expect(coordinator.queueStats()).toHaveProperty('vad', 0)
    } finally {
      jest.useRealTimers()
    }
  })

  it('recovers non-sequential jumps via global scope and ingests TranscriptWindow directly', () => {
    const songLyrics = [
      '[Verse 1]',
      'My heart sings praise to you',
      '',
      '[Verse 2]',
      'Line two filler words',
      '',
      '[Verse 3]',
      'Line three filler words',
      '',
      '[Verse 4]',
      'Line four filler words',
      '',
      '[Verse 5]',
      'Line five filler words',
      '',
      '[Verse 6]',
      'Line six filler words',
      '',
      '[Verse 7]',
      'Line seven filler words',
      '',
      '[Verse 8]',
      'Line eight filler words',
      '',
      '[Verse 9]',
      'Line nine filler words',
      '',
      '[Bridge]',
      'Eternal gloria forevermore amen'
    ].join('\n')

    let clock = 1000
    const coordinator = createLyricTrackingCoordinator({
      nowMs: () => clock,
      localScopeMinConfidence: 0.55,
      localFallbackMinScore: 0.4
    })
    const bound = coordinator.bindLiveSong({
      serviceRunId: 'run-jump',
      itemId: 'song-jump-1',
      songId: 'jump-1',
      lyrics: songLyrics,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const docSlides = bound.document!.slides

    coordinator.ingestTranscriptWindow({ committedText: 'My heart sings praise to you' })
    expect(coordinator.getSnapshot().tracker?.slideId).toBe(docSlides[0]!.slideId)

    clock = 2000
    coordinator.ingestTranscriptWindow({ committedText: 'Eternal gloria forevermore amen' })
    expect(coordinator.getSnapshot().tracker?.slideId).toBe(
      docSlides[docSlides.length - 1]!.slideId
    )
    expect(coordinator.getDiagnostics().traces.at(-1)?.evidence.scope).toBe('global')
  })
})

describe('parseLibrarySongIdFromAgendaItemId', () => {
  it('extracts library song id from agenda item ids', () => {
    expect(parseLibrarySongIdFromAgendaItemId('song-lib123-1710000000000')).toBe('lib123')
    expect(parseLibrarySongIdFromAgendaItemId('song-uuid-with-dashes-1710000000000')).toBe(
      'uuid-with-dashes'
    )
    expect(parseLibrarySongIdFromAgendaItemId('scripture-1')).toBeNull()
  })
})

it('does not restart grace for duplicate ends or carry a pending break to another song', () => {
  jest.useFakeTimers()
  try {
    const session = createLyricTrackingCoordinator()
    const anchor = (id: string): void => {
      const bound = session.bindLiveSong({ songId: id, itemId: id, lyrics: LYRICS })
      session.manualAnchor({ slideId: bound.document!.slides[0]!.slideId })
    }
    const end = (): void => {
      session.ingestVadEvent({
        type: 'speechEnd',
        backend: 'silero',
        audioTimeMs: 1000,
        wallTimeMs: Date.now()
      })
    }
    anchor('a')
    end()
    jest.advanceTimersByTime(2000)
    anchor('b')
    jest.advanceTimersByTime(2501)
    expect(session.getSnapshot().tracker?.mode).toBe('TRACKING')
    end()
    jest.advanceTimersByTime(2000)
    end()
    jest.advanceTimersByTime(500)
    expect(session.getSnapshot().tracker?.mode).toBe('INSTRUMENTAL')
    session.stop()
  } finally {
    jest.useRealTimers()
  }
})
