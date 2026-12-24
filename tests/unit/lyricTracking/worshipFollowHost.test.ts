import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let tempDir = ''

jest.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: () => tempDir
  },
  BrowserWindow: jest.fn(),
  screen: { getPrimaryDisplay: jest.fn(), getAllDisplays: jest.fn(() => []) },
  ipcMain: { handle: jest.fn() }
}))

import {
  bindTrackingSong,
  isLiveSongActive,
  setLyricTrackingEnabled,
  stopLyricTracking,
  feedLyricTrackingFactual,
  feedLyricTrackingTranscript,
  getLyricTrackingCoordinator,
  installVadLyricTrackingBridge,
  setLyricTrackingCoordinatorForTests,
  setWorshipFollowDecoderForTests
} from '../../../src/main/lyricTracking/lyricTrackingHost'
import { getVadPipeline } from '../../../src/main/audio/vadPipeline'
import { TranscriptionContextStack } from '../../../src/main/transcription/transcriptionContextStack'
import {
  getTranscriptionHost,
  setTranscriptionHostForTests,
  TranscriptionHost
} from '../../../src/main/transcription/transcriptionHost'

describe('WorshipFollowHost & mode-scoped vocabulary swap', () => {
  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'vrs-352-host-'))
  })

  afterEach(() => {
    setWorshipFollowDecoderForTests(undefined)
    setLyricTrackingCoordinatorForTests(null)
    setTranscriptionHostForTests(null)
    if (tempDir) rmSync(tempDir, { recursive: true, force: true })
  })

  it('pauses and resumes only the current song, preserving speaker suppression until unbind', () => {
    const song = {
      serviceRunId: 'run',
      itemId: 'first',
      songId: 'first',
      lyrics: '[Verse]\nFirst line\nSecond line'
    }
    const tracker = getLyricTrackingCoordinator()
    expect(bindTrackingSong(song, false).health).toBe('OFF')
    expect(isLiveSongActive()).toBe(true)
    setLyricTrackingEnabled(true)
    expect(tracker.getSnapshot().itemId).toBe('first')
    setLyricTrackingEnabled(false)
    expect(tracker.getSnapshot().health).toBe('OFF')
    expect(isLiveSongActive()).toBe(true)
    bindTrackingSong({ ...song, itemId: 'second', songId: 'second' }, false)
    const ended = {
      serviceRunId: 'run',
      dataLevel: 'FACTUAL',
      eventType: 'SONG_ENDED',
      payload: { itemId: 'first' }
    } as import('../../../src/shared/serviceEvents').ServiceEvent
    feedLyricTrackingFactual([ended])
    setLyricTrackingEnabled(true)
    expect(tracker.getSnapshot().itemId).toBe('second')
    setLyricTrackingEnabled(false)
    feedLyricTrackingFactual([{ ...ended, payload: { itemId: 'second', payloadVersion: 1 } }])
    setLyricTrackingEnabled(true)
    expect(tracker.getSnapshot().health).toBe('OFF')
    expect(isLiveSongActive()).toBe(false)
    bindTrackingSong(song, false)
    stopLyricTracking('service_ended')
    setLyricTrackingEnabled(true)
    expect(isLiveSongActive()).toBe(false)
  })

  it('suppresses Bible hotwords while a Song is live and restores them when it ends', async () => {
    const contexts: Array<{ mode?: string; vocabulary?: readonly string[] }> = []
    const host = new TranscriptionHost({
      inProcess: true,
      contextStack: new TranscriptionContextStack({
        listBookDisplayNames: () => ['Genesis', 'Habakkuk', 'Revelation']
      }),
      createEngine: () => ({
        id: 'inject',
        capabilities: { languages: ['en'], contextPrompt: true },
        start: async () => undefined,
        pushAudio: () => undefined,
        onHypothesis: () => () => undefined,
        updateContext: async (ctx) => {
          contexts.push({ mode: ctx.mode, vocabulary: ctx.vocabulary })
        },
        stop: async () => undefined
      })
    })
    setTranscriptionHostForTests(host)
    await host.start({ backendId: 'zipformer-en-sherpa' })

    // Enter scripture mode first
    const scriptureCtx = await host.updateContext({ mode: 'scripture', language: 'en' })
    expect(scriptureCtx.mode).toBe('scripture')
    expect(scriptureCtx.vocabulary).toContain('Genesis')
    expect(scriptureCtx.vocabulary).toContain('Habakkuk')

    // Bind live song -> Bible hotwords suppressed and Parakeet feed pauses regular capture
    setWorshipFollowDecoderForTests({
      isAvailable: () => true,
      transcribe: async () => 'praises from my heart to you'
    })
    const coordinator = getLyricTrackingCoordinator()
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-1',
      songId: 's1',
      title: 'Praises From My Heart',
      lyrics: '[Chorus]\nPraises from my heart to you',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })

    await Promise.resolve()
    const songCtx = getTranscriptionHost().getContext()
    expect(songCtx.mode).toBe('song')
    expect(songCtx.vocabulary).not.toContain('Genesis')
    expect(songCtx.vocabulary).not.toContain('Habakkuk')
    expect(songCtx.vocabulary).toContain('praises from my heart to you')
    expect(host.isCapturePaused()).toBe(true)

    // Renderer context updates mid-song must not leak Bible hotwords or clobber song lyrics
    await host.updateContext({ mode: 'scripture', session: ['Sermon Notes'] })
    expect(getTranscriptionHost().getContext().mode).toBe('song')
    expect(getTranscriptionHost().getContext().vocabulary).not.toContain('Genesis')

    // Unbind -> restores scripture Bible hotwords and resumes regular ASR capture
    setLyricTrackingEnabled(false)
    await Promise.resolve()
    const restoredCtx = getTranscriptionHost().getContext()
    expect(restoredCtx.mode).toBe('scripture')
    expect(restoredCtx.vocabulary).toContain('Genesis')
    expect(restoredCtx.vocabulary).toContain('Habakkuk')
    expect(host.isCapturePaused()).toBe(false)

    await host.stop()
  })

  it('drives tracking via VadPipeline -> WorshipFollowFeed, suppresses regular ASR transcripts, aborts on song switch, and falls back when Parakeet is missing', async () => {
    const host = new TranscriptionHost({
      inProcess: true,
      contextStack: new TranscriptionContextStack({ listBookDisplayNames: () => ['Genesis'] }),
      createEngine: () => ({
        id: 'inject',
        capabilities: { languages: ['en'], contextPrompt: true },
        start: async () => undefined,
        pushAudio: () => undefined,
        onHypothesis: () => () => undefined,
        updateContext: async () => undefined,
        stop: async () => undefined
      })
    })
    setTranscriptionHostForTests(host)
    await host.start({ backendId: 'zipformer-en-sherpa' })

    const vad = getVadPipeline()
    installVadLyricTrackingBridge(vad)

    let resolveSongA: (text: string) => void = () => undefined
    const transcribe = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveSongA = resolve
          })
      )
      .mockResolvedValue('amazing grace how sweet the sound')

    setWorshipFollowDecoderForTests({ isAvailable: () => true, transcribe })
    const coordinator = getLyricTrackingCoordinator()
    coordinator.bindLiveSong({
      serviceRunId: 'run-vad',
      itemId: 'song-a',
      songId: 'sa',
      lyrics: '[Verse 1]\nPraises from my heart to you\n\n[Chorus]\nKing of glory God of grace',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })

    // Regular stabilized transcript is suppressed while WorshipFollowFeed is active
    feedLyricTrackingTranscript({
      display: { committedText: 'King of glory God of grace', provisionalTail: '' },
      retrieval: { committedText: 'King of glory God of grace' }
    })
    expect(coordinator.getSnapshot().tracker?.mode).toBe('IDLE')

    // Feed 2.5 s of 16 kHz PCM (40,000 samples) through VadPipeline -> WorshipFollowFeed
    const frame = new Int16Array(320).fill(500)
    for (let i = 0; i < 125; i += 1) {
      vad.consumeFrame(frame, i * 20)
    }
    expect(transcribe).toHaveBeenCalledTimes(1)

    // Direct Song A -> Song B switch must abort Song A's in-flight decode
    const songB = coordinator.bindLiveSong({
      serviceRunId: 'run-vad',
      itemId: 'song-b',
      songId: 'sb',
      lyrics: '[Verse 1]\nAmazing grace how sweet the sound',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    resolveSongA('King of glory God of grace')
    await new Promise((r) => setImmediate(r))
    expect(coordinator.getSnapshot().tracker?.mode).toBe('IDLE')

    for (let i = 0; i < 125; i += 1) {
      vad.consumeFrame(frame, (125 + i) * 20)
    }
    await new Promise((r) => setImmediate(r))
    expect(coordinator.getSnapshot().tracker?.slideId).toBe(songB.document!.slides[0]!.slideId)

    coordinator.unbindLiveSong('song_ended')

    // Missing Parakeet pack -> capture stays unpaused and regular transcripts drive coordinator
    setWorshipFollowDecoderForTests(null)
    const fallbackBound = coordinator.bindLiveSong({
      serviceRunId: 'run-vad',
      itemId: 'song-c',
      songId: 'sc',
      lyrics: '[Verse 1]\nHoly holy holy lord God almighty',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(host.isCapturePaused()).toBe(false)
    feedLyricTrackingTranscript({
      display: { committedText: 'Holy holy holy lord God almighty', provisionalTail: '' },
      retrieval: { committedText: 'Holy holy holy lord God almighty' },
      revision: {
        revision: 1,
        previousCommitted: '',
        committedText: 'Holy holy holy lord God almighty'
      }
    })
    expect(coordinator.getSnapshot().tracker?.slideId).toBe(
      fallbackBound.document!.slides[0]!.slideId
    )

    coordinator.unbindLiveSong('song_ended')
    await host.stop()
  })
})
