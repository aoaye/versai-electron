// Run with node --import tsx so this exercises the production coordinator.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createLyricTrackingCoordinator } from '../../src/shared/lyricTracking/coordinator/lyricTrackingCoordinator.ts'
import { createLexicalEvidenceMatcher } from '../../src/shared/lyricTracking/evidence/lexicalEvidenceMatcher.ts'
import { replayDeck, scoreCues } from './replayMetrics.mjs'

const [corpus, output, capture] = process.argv.slice(2)
if (!output) throw new Error('Supply corpus, output, and optionally a packaged replay report')
const labels = JSON.parse(readFileSync(join(corpus, 'labels.draft.json'), 'utf8'))
const captured = capture ? JSON.parse(readFileSync(capture, 'utf8')).reports : []
const reports = []
for (const recording of labels.recordings) {
  const { lyrics, pages, title } = replayDeck(recording)
  const live = captured.find((report) => report.name === recording.audio)
  let committed = ''
  const reference = []
  for (const span of recording.spans.filter((s) => s.kind === 'lyric')) {
    const words = span.referenceText.trim().split(/\s+/)
    for (let i = 1; i <= words.length; i++) {
      const previous = committed
      const final = i === words.length
      if (final) committed = (committed + ' ' + span.referenceText).trim()
      reference.push({
        atMs: span.startMs + Math.round(((span.endMs - span.startMs) * i) / words.length),
        snapshot: {
          display: {
            committedText: committed,
            provisionalTail: final ? '' : words.slice(0, i).join(' ')
          },
          revision: final ? { previousCommitted: previous, committedText: committed } : null,
          retrieval: { committedText: committed },
          policyId: 'streaming-direct'
        }
      })
    }
  }
  for (const [source, events] of [
    ['reference', reference],
    ...(live ? [['captured', live.transcriptEvents]] : [])
  ]) {
    let now = 0
    const coordinator = createLyricTrackingCoordinator({
      nowMs: () => now,
      matcher: createLexicalEvidenceMatcher({ config: { semanticEnabled: true } })
    })
    const context = {
      songId: recording.audio,
      itemId: recording.audio,
      serviceRunId: 'replay',
      title,
      lyrics
    }
    const logical = coordinator.bindLiveSong(context).document.slides
    if (pages.length)
      coordinator.bindLiveSong({
        ...context,
        slides: pages.flatMap((section, i) =>
          section.map((page, pageIndex) => ({
            ...page,
            sourceSlideId: logical[i].slideId,
            pageIndex,
            pageCount: section.length
          }))
        )
      })
    const suggestions = []
    for (const event of events) {
      now = event.atMs
      coordinator.ingestTranscript(event.snapshot)
      const cues = coordinator.getSnapshot().followSuggestions
      const current = cues.find((s) => s.kind === 'current')?.slideId ?? null
      const early = cues.find((s) => s.kind === 'early')?.slideId ?? null
      if (current !== suggestions.at(-1)?.current || early !== suggestions.at(-1)?.early)
        suggestions.push({ atMs: now, current, early })
    }
    coordinator.stop()
    reports.push({ name: recording.audio, source, ...scoreCues(recording.spans, suggestions) })
  }
}
writeFileSync(
  output,
  JSON.stringify(
    {
      evidence:
        'Transcript-only diagnostic. Reference words are interpolated within draft line intervals; independent word timing and non-lyric speech are unavailable. Captured snapshots retain receipt times; both paths use production matcher weights without embeddings and omit VAD events.',
      reports
    },
    null,
    2
  ) + '\n'
)
