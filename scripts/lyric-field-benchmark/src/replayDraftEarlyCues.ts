import { readFileSync, writeFileSync } from 'node:fs'
import { join, parse } from 'node:path'
import { createLyricTrackingCoordinator } from '../../../src/shared/lyricTracking/coordinator/lyricTrackingCoordinator.ts'
import { buildLyricsSlidesAndTracking } from '../../../src/shared/lyricTracking/buildLyricTrackingDocument.ts'

type Span = {
  startMs: number
  endMs: number
  kind: string
  occurrence?: string
  slide?: string
  referenceText?: string
}
type Recording = { audio: string; language?: string; spans: Span[] }
type Segment = { start: number; end: number; text: string; words?: { word: string; end: number }[] }

const [corpus, output] = process.argv.slice(2)
if (!corpus || !output) throw new Error('Usage: replayDraftEarlyCues.ts <corpus-dir> <report.json>')
const labels = JSON.parse(readFileSync(join(corpus, 'labels.draft.json'), 'utf8')) as {
  recordings: Recording[]
}
const results = []
for (const recording of labels.recordings) {
  const lines = recording.spans.filter((span) => span.kind === 'lyric')
  if (recording.language !== 'en' || lines.length === 0) continue
  const stem = parse(recording.audio).name
  const decoded = JSON.parse(
    readFileSync(join(corpus, 'drafts', `${stem}.alignment.json`), 'utf8')
  ) as { segments: Segment[] }
  const occurrences = Map.groupBy(lines, (line) => line.occurrence!)
  const lyrics = [...occurrences]
    .map(
      ([key, occurrence]) =>
        `[${key.startsWith('C') ? 'chorus' : 'verse'}]\n${occurrence.map((line) => line.referenceText).join('\n')}`
    )
    .join('\n\n')
  const { document } = buildLyricsSlidesAndTracking({ lyrics, idPrefix: stem, songId: stem })
  if (document.slides.length !== occurrences.size) continue
  const slides: { id: string; sourceSlideId: string; text: string }[] = []
  for (const [index, occurrence] of [...occurrences.values()].entries()) {
    for (const [id, page] of Map.groupBy(occurrence, (line) => line.slide!)) {
      slides.push({
        id,
        sourceSlideId: document.slides[index]!.slideId,
        text: page.map((line) => line.referenceText).join('\n')
      })
    }
  }
  let nowMs = 0
  let committed = ''
  let provisional = ''
  const coordinator = createLyricTrackingCoordinator({ nowMs: () => nowMs })
  coordinator.bindLiveSong({ serviceRunId: 'draft', itemId: stem, songId: stem, lyrics, slides })
  const visible = new Map<string, number>()
  const currentOnly = new Map<string, number>()
  const earlyCues: { slideId: string; timeMs: number; expectedSlideId: string | null }[] = []
  let previousEarly: string | null = null
  function record(tMs: number, finalText?: string): void {
    nowMs = Math.max(nowMs, tMs)
    const revision =
      finalText === undefined ? null : { previousCommitted: committed, committedText: finalText }
    if (finalText !== undefined) committed = finalText
    coordinator.ingestTranscript({
      display: { committedText: committed, provisionalTail: provisional },
      retrieval: { committedText: committed },
      revision,
      policyId: 'streaming-direct'
    })
    const suggestions = coordinator.getSnapshot().followSuggestions
    const expected =
      lines.find((line) => line.startMs <= nowMs && nowMs < line.endMs)?.slide ?? null
    const current = suggestions.find((s) => s.kind === 'current')?.slideId ?? null
    const early = suggestions.find((s) => s.kind === 'early')?.slideId ?? null
    if (early && early !== previousEarly)
      earlyCues.push({ slideId: early, timeMs: nowMs, expectedSlideId: expected })
    previousEarly = early
    if (expected && expected === current && !currentOnly.has(expected))
      currentOnly.set(expected, nowMs)
    if (expected && (expected === current || expected === early) && !visible.has(expected))
      visible.set(expected, nowMs)
  }
  for (const segment of decoded.segments) {
    if (/^\s*\[.*\]\s*$/.test(segment.text)) continue
    for (const word of segment.words ?? []) {
      provisional += word.word
      record(Math.round(word.end * 1000))
    }
    provisional = ''
    record(Math.round(segment.end * 1000), `${committed} ${segment.text}`.trim())
  }
  coordinator.stop()
  const gains = [...visible].flatMap(([slideId, timeMs]) => {
    const baseline = currentOnly.get(slideId)
    return baseline !== undefined && baseline > timeMs
      ? [{ slideId, leadMs: baseline - timeMs }]
      : []
  })
  results.push({
    recording: recording.audio,
    intendedSlides: slides.length,
    baselineCorrect: currentOnly.size,
    withEarlyCorrect: visible.size,
    earlyCues,
    gains
  })
}
writeFileSync(
  output,
  JSON.stringify(
    {
      evidence:
        'Draft end-of-word replay from offline decoder output with synthetic partials. Current-only and current-plus-early views use the same tracker snapshots. This does not measure live ASR latency or independent ground truth.',
      recordings: results
    },
    null,
    2
  ) + '\n'
)
