// Run with node --import tsx so this exercises the production coordinator.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createLyricTrackingCoordinator } from '../../src/shared/lyricTracking/coordinator/lyricTrackingCoordinator.ts'
import { createLexicalEvidenceMatcher } from '../../src/shared/lyricTracking/evidence/lexicalEvidenceMatcher.ts'
import { replayDeck, scoreCues, scoreRecovery } from './replayMetrics.mjs'

const [corpus, output, capture] = process.argv.slice(2)
if (!output) throw new Error('Supply corpus, output, and optionally a packaged replay report')
const labels = JSON.parse(readFileSync(join(corpus, 'labels.draft.json'), 'utf8'))
// Optional verbatim words from a listening pass independent of ASR output.
const timingPath = join(corpus, 'reviewed-words.json')
const timedRecordings = existsSync(timingPath)
  ? JSON.parse(readFileSync(timingPath, 'utf8')).recordings
  : []
const captureReport = capture ? JSON.parse(readFileSync(capture, 'utf8')) : null
const captured = captureReport?.reports ?? []
const reports = []
for (const recording of labels.recordings) {
  const { lyrics, pages, title } = replayDeck(recording)
  const live = captured.find((report) => report.name === recording.audio)
  let committed = ''
  const reference = []
  const reviewed = timedRecordings.find((r) => r.audio === recording.audio)
  const segments =
    reviewed?.segments ??
    recording.spans
      .filter((s) => s.kind === 'lyric' && !s.clipped)
      .map((span) => {
        const words = span.referenceText.trim().split(/\s+/)
        return {
          words: words.map((word, i) => ({
            word,
            endMs: span.startMs + Math.round(((span.endMs - span.startMs) * (i + 1)) / words.length)
          }))
        }
      })
  let lastMs = 0
  for (const segment of segments) {
    const words = []
    for (const [index, item] of segment.words.entries()) {
      if (
        !Number.isFinite(item.endMs) ||
        item.endMs < lastMs ||
        item.endMs > recording.durationMs ||
        !item.word?.trim()
      )
        throw new Error(`Invalid reference word timing in ${recording.audio}`)
      lastMs = item.endMs
      words.push(item.word.trim())
      const previous = committed
      const final = index === segment.words.length - 1
      if (final) committed = (committed + ' ' + words.join(' ')).trim()
      reference.push({
        atMs: item.endMs,
        snapshot: {
          display: {
            committedText: committed,
            provisionalTail: final ? '' : words.join(' ')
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
    reports.push({
      name: recording.audio,
      recovery: scoreRecovery(recording, suggestions),
      source,
      timing:
        source === 'captured'
          ? (captureReport.timing ?? 'renderer-receipt')
          : reviewed
            ? 'reviewed-words'
            : 'draft-interpolated',
      ...scoreCues(recording.spans, suggestions, recording.arrangement)
    })
  }
}
writeFileSync(
  output,
  JSON.stringify(
    {
      evidence:
        'Transcript-only diagnostic. Reference timing comes from reviewed-words.json where supplied, otherwise from interpolation within draft lyric intervals. Captured snapshots retain receipt times; both paths use production matcher weights without embeddings and omit VAD events.',
      inputEvidence: captureReport?.evidence,
      reports
    },
    null,
    2
  ) + '\n'
)
