import { createReviewClock } from '../../../src/shared/serviceReview/dualClock'
import {
  chunkTranscriptForSlm,
  formatSlmStudyGuideMarkdown,
  formatSlmSummaryMarkdown,
  formatSlmYouTubeChapters,
  isSlmOrManualNoteVersion,
  normalizeServiceTags,
  parseSlmReviewResponse,
  resolveSeriesSuggestion,
  SLM_REVIEW_SOURCE_KEY
} from '../../../src/shared/serviceReview/slmReview'

describe('slmReview helpers (VRS-434)', () => {
  test('isSlmOrManualNoteVersion rejects legacy deterministic note dumps', () => {
    expect(isSlmOrManualNoteVersion(null)).toBe(false)
    expect(
      isSlmOrManualNoteVersion({
        sourceHashes: { transcript: 'abc' },
        document: {
          sections: [
            {
              id: 's1',
              level: 'CHUNK',
              title: 'Chunk 1',
              startServiceUs: 0,
              endServiceUs: 1000,
              childSectionIds: [],
              blocks: [{ kind: 'claim', claim: { id: 'c1', text: 'raw fragment' } as never }]
            }
          ]
        }
      })
    ).toBe(false)
    expect(
      isSlmOrManualNoteVersion({
        sourceHashes: { [SLM_REVIEW_SOURCE_KEY]: 'deterministic-parser' },
        document: { sections: [] }
      })
    ).toBe(false)
  })

  test('isSlmOrManualNoteVersion accepts SLM-generated and manually locked notes', () => {
    expect(
      isSlmOrManualNoteVersion({
        sourceHashes: { [SLM_REVIEW_SOURCE_KEY]: 'qwen2.5-3b-instruct' },
        document: { sections: [] }
      })
    ).toBe(true)
    expect(
      isSlmOrManualNoteVersion({
        sourceHashes: {},
        document: {
          sections: [
            {
              id: 's1',
              level: 'SERVICE',
              title: 'Summary',
              startServiceUs: 0,
              endServiceUs: 0,
              childSectionIds: [],
              blocks: [
                {
                  kind: 'manual_locked',
                  manual: { id: 'm1', text: 'Operator authored summary' }
                }
              ]
            }
          ]
        }
      })
    ).toBe(true)
  })

  test('chunkTranscriptForSlm bounds chunk size and preserves timestamps', () => {
    const chunks = chunkTranscriptForSlm(
      [
        { startServiceUs: 0, endServiceUs: 5_000_000, text: 'A'.repeat(120) },
        { startServiceUs: 60_000_000, endServiceUs: 65_000_000, text: 'B'.repeat(120) },
        { startServiceUs: 120_000_000, endServiceUs: 125_000_000, text: 'C'.repeat(120) }
      ],
      200
    )
    expect(chunks.length).toBeGreaterThanOrEqual(2)
    expect(chunks[0]!.startMs).toBe(0)
    expect(chunks[0]!.text).toContain('[00:00]')
  })

  test('resolveSeriesSuggestion snaps existing series case-insensitively and flags new series', () => {
    expect(resolveSeriesSuggestion('kingdom rhythms', ['Kingdom Rhythms', 'Romans'])).toEqual({
      name: 'Kingdom Rhythms',
      isNew: false
    })
    expect(
      resolveSeriesSuggestion(
        'Faith Under Pressure',
        ['Romans'],
        'Pastor announced part 1 of a new series'
      )
    ).toEqual({
      name: 'Faith Under Pressure',
      isNew: true,
      reason: 'Pastor announced part 1 of a new series'
    })
    expect(resolveSeriesSuggestion('   ', ['Romans'])).toBeNull()
  })

  test('normalizeServiceTags deduplicates case-insensitively and trims', () => {
    expect(normalizeServiceTags(['  Prayer ', 'prayer', 'Hope', '', 42])).toEqual([
      'Prayer',
      'Hope'
    ])
  })

  test('parseSlmReviewResponse extracts fenced JSON and validates structure', () => {
    const raw = `Here is your summary:
\`\`\`json
{
  "mainTheme": "Walking in grace during trials.",
  "keyPoints": ["Grace sustains us", "Community matters"],
  "coreScriptures": ["2 Corinthians 12:9"],
  "nextSteps": ["Join a midweek group"],
  "suggestedTags": ["grace", "trials", "Grace"],
  "suggestedSeries": { "name": "Unshakeable", "reason": "Announced as week 1 of a new series" },
  "discussionQuestions": ["Where do you need grace this week?"],
  "topicalChapters": [
    { "timestamp": "00:00", "title": "Opening" },
    { "timestamp": "05:00", "title": "Grace in weakness" }
  ]
}
\`\`\``
    const review = parseSlmReviewResponse(raw, ['Romans'])
    expect(review.mainTheme).toBe('Walking in grace during trials.')
    expect(review.suggestedTags).toEqual(['grace', 'trials'])
    expect(review.suggestedSeries).toEqual({
      name: 'Unshakeable',
      isNew: true,
      reason: 'Announced as week 1 of a new series'
    })
    expect(review.topicalChapters).toEqual([
      { startMs: 0, title: 'Opening' },
      { startMs: 300_000, title: 'Grace in weakness' }
    ])
    expect(formatSlmSummaryMarkdown(review)).toContain('## Next Steps / Takeaways')
    expect(() => parseSlmReviewResponse('not json')).toThrow(/valid JSON/i)
  })

  test('formatSlmStudyGuideMarkdown hydrates verse text and deduplicates scriptures', () => {
    const md = formatSlmStudyGuideMarkdown({
      title: 'Sunday Morning',
      dateLabel: 'Dec 25, 2026',
      series: 'Unshakeable',
      tags: ['Grace', 'Hope'],
      review: {
        mainTheme: 'Strength in weakness.',
        keyPoints: ['Depend on Christ'],
        coreScriptures: ['2 Corinthians 12:9'],
        nextSteps: ['Read 2 Corinthians 12 this week'],
        suggestedTags: ['Grace'],
        suggestedSeries: null,
        discussionQuestions: ['What weakness can you surrender?'],
        topicalChapters: []
      },
      scriptures: [
        {
          reference: '2 Corinthians 12:9',
          translation: 'KJV',
          text: 'My grace is sufficient for thee.'
        },
        {
          reference: '2 corinthians 12:9',
          translation: 'KJV',
          text: 'My grace is sufficient for thee.'
        }
      ],
      highlights: ['His power is made perfect in weakness.']
    })
    expect(md).toContain('**Series:** Unshakeable')
    expect(md).toContain('**Tags:** Grace, Hope')
    expect(md).toContain('> My grace is sufficient for thee.')
    expect(md.match(/### 2 Corinthians 12:9/gi)?.length).toBe(1)
    expect(md).toContain('1. What weakness can you surrender?')
  })

  test('formatSlmYouTubeChapters enforces 00:00 start, 10s spacing, dedupe, and >= 3 chapters', () => {
    const clock = createReviewClock({ startedAt: null, trimStartMs: 0, trimEndMs: null })
    const chapters = formatSlmYouTubeChapters({
      markers: [
        { serviceUs: 0, title: 'Opening Prayer', kind: 'Marker' },
        { serviceUs: 5_000_000, title: 'Too Close', kind: 'Marker' },
        { serviceUs: 60_000_000, title: '2 Corinthians 12:9', kind: 'Scripture' },
        { serviceUs: 90_000_000, title: '2 Corinthians 12:9', kind: 'Scripture' }
      ],
      topicalChapters: [
        { startMs: 120_000, title: 'Grace in Weakness' },
        { startMs: 240_000, title: 'Response & Prayer' }
      ],
      clock,
      endMs: 300_000
    })
    const lines = chapters.split('\n')
    expect(lines[0]).toBe('00:00 Opening Prayer')
    expect(lines).toContain('01:00 2 Corinthians 12:9')
    expect(lines).toContain('02:00 Grace in Weakness')
    expect(lines).toContain('04:00 Response & Prayer')
    expect(lines.some((l) => l.includes('Too Close'))).toBe(false)
    expect(lines.filter((l) => l.includes('2 Corinthians 12:9')).length).toBe(1)

    expect(() =>
      formatSlmYouTubeChapters({
        markers: [{ serviceUs: 0, title: 'Only One', kind: 'Marker' }],
        topicalChapters: [],
        clock,
        endMs: 60_000
      })
    ).toThrow(/at least three chapters/i)
  })
})
