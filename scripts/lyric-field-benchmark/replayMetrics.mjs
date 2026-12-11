/** Build the same split deck for packaged replay and transcript-only diagnostics. */
export function replayDeck(recording) {
  const sections = Map.groupBy(
    recording.spans.filter((span) => span.kind === 'lyric'),
    (span) => span.occurrence
  )
  const lyrics =
    [...sections]
      .map(
        ([id, lines]) =>
          `[${id.startsWith('C') ? 'chorus' : 'verse'}]\n${lines.map((span) => span.referenceText).join('\n')}`
      )
      .join('\n\n') ||
    '[verse]\nAmazing grace how sweet the sound\n[chorus]\nI once was lost but now am found'
  const pages = [...sections.values()].map((lines) =>
    [...Map.groupBy(lines, (line) => line.slide)].map(([id, page]) => ({
      id,
      text: page.map((line) => line.referenceText).join('\n')
    }))
  )
  // Local draft manifests can supply the same library title used in Live.
  const title = recording.title
  return { lyrics, pages, title }
}

/** Integrate the visible cues over labelled time. Unknown gaps have no target. */
export function scoreCues(spans, suggestions) {
  const earlyOutsideLabel = suggestions.filter((event, index) => {
    if (!event.early || event.early === suggestions[index - 1]?.early) return false
    const span = spans.find((s) => s.startMs <= event.atMs && event.atMs < s.endMs)
    return (
      span && span.kind !== 'unverified' && (span.kind !== 'lyric' || span.slide !== event.early)
    )
  }).length
  const slides = new Map()
  let correctDurationMs = 0
  let currentCorrectDurationMs = 0
  let falseCueDurationMs = 0
  let negativeDurationMs = 0
  let labelledDurationMs = 0
  for (const span of spans) {
    const lyric = span.kind === 'lyric'
    if (!lyric && span.kind !== 'spoken' && span.kind !== 'instrumental') continue
    if (lyric) {
      labelledDurationMs += span.endMs - span.startMs
      if (!slides.has(span.slide))
        slides.set(span.slide, { slide: span.slide, startMs: span.startMs, delayMs: null })
    } else {
      negativeDurationMs += span.endMs - span.startMs
    }
    for (const [index, event] of suggestions.entries()) {
      if (!event.current && !event.early) continue
      const start = Math.max(span.startMs, event.atMs)
      const end = Math.min(span.endMs, suggestions[index + 1]?.atMs ?? span.endMs)
      if (end <= start) continue
      if (!lyric) {
        falseCueDurationMs += end - start
      } else if (span.slide === event.current || span.slide === event.early) {
        correctDurationMs += end - start
        if (span.slide === event.current) currentCorrectDurationMs += end - start
        const first = slides.get(span.slide)
        first.delayMs ??= start - first.startMs
      }
    }
  }
  return {
    earlyOutsideLabel,
    firstCorrect: [...slides.values()],
    correctDurationMs,
    currentCorrectDurationMs,
    labelledDurationMs,
    falseCueDurationMs,
    negativeDurationMs
  }
}
