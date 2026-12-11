import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const songContext = process.env.VERSAI_LYRIC_CONTEXT === '1'
const performanceMode = process.env.VERSAI_ASR_MODE ?? 'balanced'
const [corpus, output, ...names] = process.argv.slice(2)
if (!corpus || !output || !names.length)
  throw new Error('Supply corpus, report path and recording filenames')
const labels = JSON.parse(readFileSync(join(corpus, 'labels.draft.json'), 'utf8'))
const profile = mkdtempSync(join(tmpdir(), 'versai-lyric-field-'))
let app
try {
  app = await electron.launch({
    executablePath: process.env.VERSAI_ELECTRON_BINARY || undefined,
    args: [
      `--user-data-dir=${profile}`,
      ...(process.env.VERSAI_ELECTRON_BINARY ? [] : [resolve('out/main/index.js')])
    ]
  })
  let page
  const deadline = Date.now() + 20000
  while (!page && Date.now() < deadline) {
    page = app.windows().find((window) => window.url().includes('index.html'))
    if (!page) await new Promise((done) => setTimeout(done, 100))
  }
  if (!page) throw new Error('Main VersAI window did not appear')
  await page.waitForFunction(() => window.api?.lyricTracking)
  const reports = []
  for (const name of names) {
    const recording = labels.recordings.find((item) => item.audio === name)
    if (!recording) throw new Error(`Unknown recording ${name}`)
    const sections = new Map()
    for (const span of recording.spans.filter((item) => item.kind === 'lyric')) {
      const section = sections.get(span.occurrence) ?? []
      section.push(span.referenceText)
      sections.set(span.occurrence, section)
    }
    const lyrics =
      [...sections]
        .map(([id, lines]) => `[${id.startsWith('C') ? 'chorus' : 'verse'}]\n${lines.join('\n')}`)
        .join('\n\n') ||
      '[verse]\nAmazing grace how sweet the sound\n[chorus]\nI once was lost but now am found'
    const pcm = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', join(corpus, name), '-ac', '1', '-ar', '16000', '-f', 's16le', '-'],
      { maxBuffer: 32 * 1024 * 1024 }
    )
    const data = await page.evaluate(
      async ({ pcm, lyrics, name, performanceMode, songContext }) => {
        const api = window.api
        const settings = await api.settings.update({ audioCaptureEnabled: true })
        if (!settings.success) throw new Error(JSON.stringify(settings.error))
        const start = await api.transcription.start({ performanceMode })
        if (!start.success) throw new Error(JSON.stringify(start.error))
        await api.audio.setConsumerPaused(false)
        await api.audio.resetVadSession()
        const bind = await api.lyricTracking.bindLiveSong({
          serviceRunId: 'worship-replay',
          itemId: name,
          songId: name,
          lyrics
        })
        if (!bind.success) throw new Error(JSON.stringify(bind.error))
        if (songContext) {
          const phrases = [
            ...new Set(lyrics.split('\n').filter((line) => line && !line.startsWith('[')))
          ].slice(0, 24)
          const context = await api.transcription.updateContext({
            mode: 'song',
            current: phrases,
            recent: []
          })
          if (!context.success) throw new Error(JSON.stringify(context.error))
        }
        const bytes = Uint8Array.from(atob(pcm), (char) => char.charCodeAt(0))
        const samples = new Int16Array(bytes.buffer)
        const started = performance.now()
        const suggestions = []
        let previous = ''
        let partials = 0
        let commits = 0
        let committedTranscript = ''
        const unlisten = api.lyricTracking.onSnapshot((snap) => {
          const current = snap.followSuggestions.find((item) => item.kind === 'current')
          const early = snap.followSuggestions.find((item) => item.kind === 'early')
          const key = `${current?.slideId}/${early?.slideId}`
          if (key !== previous)
            suggestions.push({
              atMs: Math.round(performance.now() - started),
              current: current?.slideId ?? null,
              early: early?.slideId ?? null
            })
          previous = key
        })
        const unsubscribe = api.transcription.onStabilized((snap) => {
          if (snap.display.provisionalTail) partials++
          if (snap.revision) {
            commits++
            committedTranscript = snap.retrieval.committedText
          }
        })
        try {
          for (let i = 0; i < samples.length + 24000; i += 320) {
            const wait = started + i / 16 - performance.now()
            if (wait > 0) await new Promise((done) => setTimeout(done, wait))
            api.audio.pushFrame(
              i < samples.length ? samples.slice(i, i + 320) : new Int16Array(320)
            )
          }
          await new Promise((done) => setTimeout(done, 1000))
          return {
            suggestions,
            partials,
            commits,
            committedTranscript,
            sections: bind.data.document?.occurrences,
            slides: bind.data.document?.slides,
            audio: await api.audio.getStats(),
            backend: start.data?.backendId
          }
        } finally {
          unlisten()
          unsubscribe()
          await api.lyricTracking.unbindLiveSong()
          await api.transcription.stop()
        }
      },
      { pcm: pcm.toString('base64'), lyrics, name, performanceMode, songContext }
    )
    const ids = [...sections.keys()]
    const firstCorrect = new Map()
    const earlyOutsideLabel = data.suggestions.filter((event, index) => {
      if (!event.early || event.early === data.suggestions[index - 1]?.early) return false
      const span = recording.spans.find(
        (item) => item.startMs <= event.atMs && event.atMs < item.endMs
      )
      const expected = data.sections?.[ids.indexOf(span?.occurrence)]?.id
      return data.slides?.find((item) => item.slideId === event.early)?.occurrenceId !== expected
    }).length
    const falseCueDurationMs = recording.spans
      .filter((span) => span.kind === 'spoken' || span.kind === 'instrumental')
      .reduce(
        (total, span) =>
          total +
          data.suggestions.reduce((duration, event, index) => {
            if (!event.current && !event.early) return duration
            return (
              duration +
              Math.max(
                0,
                Math.min(span.endMs, data.suggestions[index + 1]?.atMs ?? span.endMs) -
                  Math.max(span.startMs, event.atMs)
              )
            )
          }, 0),
        0
      )
    let correctDurationMs = 0
    let labelledDurationMs = 0
    for (const span of recording.spans.filter((item) => item.kind === 'lyric')) {
      labelledDurationMs += span.endMs - span.startMs
      const expected = data.sections?.[ids.indexOf(span.occurrence)]?.id
      for (const [index, event] of data.suggestions.entries()) {
        const start = Math.max(span.startMs, event.atMs)
        const end = Math.min(span.endMs, data.suggestions[index + 1]?.atMs ?? span.endMs)
        if (start >= end || !expected) continue
        const ids =
          data.slides
            ?.filter((item) => item.occurrenceId === expected)
            .map((item) => item.slideId) ?? []
        if (!ids.includes(event.current) && !ids.includes(event.early)) continue
        correctDurationMs += end - start
        if (!firstCorrect.has(expected)) {
          const firstSpan = recording.spans.find((item) => item.occurrence === span.occurrence)
          firstCorrect.set(expected, {
            occurrence: span.occurrence,
            delayMs: start - firstSpan.startMs
          })
        }
      }
    }
    reports.push({
      name,
      expectedOccurrences: sections.size,
      firstCorrect: [...firstCorrect.values()],
      earlyOutsideLabel,
      falseCueDurationMs,
      correctDurationMs,
      labelledDurationMs,
      ...data
    })
    writeFileSync(
      output,
      JSON.stringify(
        {
          evidence:
            'Development audio with draft labels. Real-time IPC replay through Electron. Timing ends at renderer receipt and uses one slide per occurrence.',
          performanceMode,
          songContext,
          reports
        },
        null,
        2
      ) + '\n'
    )
  }
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true })
}
