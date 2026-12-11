import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

import { replayDeck, scoreCues, scoreRecovery } from './replayMetrics.mjs'

const vadEnabled = process.env.VERSAI_LYRIC_VAD !== 'off'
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
    const { lyrics, pages, title } = replayDeck(recording)
    const pcm = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', join(corpus, name), '-ac', '1', '-ar', '16000', '-f', 's16le', '-'],
      { maxBuffer: 32 * 1024 * 1024 }
    )
    const data = await page.evaluate(
      async ({ pcm, lyrics, pages, title, name, performanceMode, songContext, vadEnabled }) => {
        const api = window.api
        const settings = await api.settings.update({
          audioCaptureEnabled: true,
          audioVadEnabled: vadEnabled
        })
        if (!settings.success) throw new Error(JSON.stringify(settings.error))
        const start = await api.transcription.start({ performanceMode })
        if (!start.success) throw new Error(JSON.stringify(start.error))
        await api.audio.setConsumerPaused(false)
        await api.audio.resetVadSession()
        const context = {
          serviceRunId: 'worship-replay',
          itemId: name,
          songId: name,
          title,
          lyrics
        }
        let bind = await api.lyricTracking.bindLiveSong(context)
        if (!bind.success) throw new Error(JSON.stringify(bind.error))
        if (pages.length) {
          const logical = bind.data.document.slides
          if (logical.length !== pages.length) throw new Error('Occurrence count mismatch')
          const slides = pages.flatMap((section, index) =>
            section.map((page, pageIndex) => ({
              ...page,
              sourceSlideId: logical[index].slideId,
              pageIndex,
              pageCount: section.length
            }))
          )
          bind = await api.lyricTracking.bindLiveSong({ ...context, slides })
          if (
            !bind.success ||
            slides.some((slide) => !bind.data.document?.slidesById[slide.id]?.lineIds.length)
          )
            throw new Error('Split slide did not bind')
        }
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
        const transcriptEvents = []
        const vadEvents = new Map()
        const collectVad = async () => {
          const snapshot = await api.audio.getVadSnapshot()
          if (!snapshot.success || snapshot.data.enabled !== vadEnabled)
            throw new Error('Unexpected VAD configuration')
          for (const event of snapshot.data.recentEvents)
            vadEvents.set(event.type + event.audioTimeMs, event)
        }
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
          transcriptEvents.push({ atMs: Math.round(performance.now() - started), snapshot: snap })
          if (snap.display.provisionalTail) partials++
          if (snap.revision) {
            commits++
            committedTranscript = snap.retrieval.committedText
          }
        })
        try {
          for (let i = 0; i < samples.length + 24000; i += 320) {
            if (i % 32000 === 0) await collectVad()
            const wait = started + i / 16 - performance.now()
            if (wait > 0) await new Promise((done) => setTimeout(done, wait))
            api.audio.pushFrame(
              i < samples.length ? samples.slice(i, i + 320) : new Int16Array(320)
            )
          }
          await new Promise((done) => setTimeout(done, 1000))
          await collectVad()
          return {
            vadEvents: [...vadEvents.values()],
            transcriptEvents,
            suggestions,
            partials,
            commits,
            committedTranscript,
            sections: bind.data.document?.occurrences,
            slides: bind.data.document?.slides,
            diagnostics: (await api.lyricTracking.getDiagnostics()).data,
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
      {
        pcm: pcm.toString('base64'),
        lyrics,
        pages,
        title,
        name,
        performanceMode,
        songContext,
        vadEnabled
      }
    )
    if (
      !data.diagnostics ||
      data.diagnostics.traces.some((trace) => trace.transitionReason === 'ignored_out_of_order')
    ) {
      throw new Error(`Invalid tracker clock during replay of ${name}`)
    }
    reports.push({
      recovery: scoreRecovery(recording, data.suggestions),
      name,
      ...scoreCues(recording.spans, data.suggestions, recording.arrangement),
      ...data
    })
    writeFileSync(
      output,
      JSON.stringify(
        {
          evidence:
            'Development audio with draft labels. Real-time IPC replay through Electron. Timing ends at renderer receipt and scores the intended split slides. Delays start at the draft slide onset.',
          performanceMode,
          vadEnabled,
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
