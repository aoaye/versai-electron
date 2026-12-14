import {
  WorshipFollowFeed,
  type WorshipFollowDecoder
} from '../../../src/main/transcription/worshipFollowFeed'
import type { TranscriptWindow } from '../../../src/shared/lyricTracking/evidence/types'

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

describe('WorshipFollowFeed', () => {
  it('emits rolling 5s / 2.5s TranscriptWindows with committedText set', async () => {
    const decoder: WorshipFollowDecoder = {
      isAvailable: () => true,
      transcribe: jest.fn(async (samples: Float32Array) => `decoded ${samples.length}`)
    }
    const windows: TranscriptWindow[] = []
    const feed = new WorshipFollowFeed({
      decoder,
      sampleRate: 16000,
      windowMs: 5000,
      hopMs: 2500,
      onWindow: (w) => windows.push(w)
    })

    expect(feed.start()).toBe(true)
    // First 2.5 s -> emits 40,000 samples (2.5 s warm-up)
    feed.pushFloat32(new Float32Array(40_000))
    await flushMicrotasks()
    expect(windows).toHaveLength(1)
    expect(windows[0]!.committedText).toBe('decoded 40000')
    expect(windows[0]!.provisionalTail).toBe('')

    // Next 2.5 s -> full 5 s rolling window (80,000 samples)
    feed.pushFloat32(new Float32Array(40_000))
    await flushMicrotasks()
    expect(windows).toHaveLength(2)
    expect(windows[1]!.committedText).toBe('decoded 80000')
  })

  it('skips busy hops instead of queuing behind a slow decoder', async () => {
    let resolveFirst: (text: string) => void = () => undefined
    const transcribe = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockResolvedValue('later window')

    const decoder: WorshipFollowDecoder = { isAvailable: () => true, transcribe }
    const windows: TranscriptWindow[] = []
    const feed = new WorshipFollowFeed({
      decoder,
      sampleRate: 16000,
      windowMs: 5000,
      hopMs: 2500,
      onWindow: (w) => windows.push(w)
    })

    feed.start()
    // Hop 1 starts decoding
    feed.pushFloat32(new Float32Array(40_000))
    expect(feed.isDecoding()).toBe(true)

    // Hops 2 and 3 arrive while hop 1 is still busy -> skipped, not queued
    feed.pushFloat32(new Float32Array(40_000))
    feed.pushFloat32(new Float32Array(40_000))
    expect(transcribe).toHaveBeenCalledTimes(1)
    expect(feed.getStats().windowsSkippedBusy).toBe(2)

    resolveFirst('first window')
    await flushMicrotasks()
    expect(windows).toHaveLength(1)
    expect(windows[0]!.committedText).toBe('first window')
  })

  it('no-ops cleanly when decoder is unavailable and aborts stale decodes on stop', async () => {
    const unavailable: WorshipFollowDecoder = {
      isAvailable: () => false,
      transcribe: jest.fn(async () => 'nope')
    }
    const disabledFeed = new WorshipFollowFeed({ decoder: unavailable })
    expect(disabledFeed.start()).toBe(false)
    disabledFeed.pushFloat32(new Float32Array(80_000))
    expect(unavailable.transcribe).not.toHaveBeenCalled()

    let abortedSignal: AbortSignal | undefined
    let resolveSlow: (text: string) => void = () => undefined
    const slowDecoder: WorshipFollowDecoder = {
      isAvailable: () => true,
      transcribe: jest.fn(
        (_samples, _sr, signal) =>
          new Promise<string>((resolve) => {
            abortedSignal = signal
            resolveSlow = resolve
          })
      )
    }
    const windows: TranscriptWindow[] = []
    const feed = new WorshipFollowFeed({
      decoder: slowDecoder,
      onWindow: (w) => windows.push(w)
    })
    feed.start()
    feed.pushFloat32(new Float32Array(40_000))
    feed.stop()
    expect(abortedSignal?.aborted).toBe(true)

    resolveSlow('stale song lyrics')
    await flushMicrotasks()
    expect(windows).toHaveLength(0)
  })

  it('supports pushPcm16, reset/re-entrant start aborts, dispose, and onUnavailable fallback on lazy failure', async () => {
    let abortedSignal: AbortSignal | undefined
    let resolveInFlight: (text: string) => void = () => undefined
    const windows: TranscriptWindow[] = []
    const onError = jest.fn()
    const disposeSpy = jest.fn()
    const decoder: WorshipFollowDecoder = {
      isAvailable: () => true,
      transcribe: jest
        .fn()
        .mockImplementationOnce(
          (_samples, _sr, signal) =>
            new Promise<string>((resolve) => {
              abortedSignal = signal
              resolveInFlight = resolve
            })
        )
        .mockRejectedValueOnce(new Error('decode crashed'))
        .mockResolvedValue('clean window'),
      dispose: disposeSpy
    }

    const feed = new WorshipFollowFeed({
      decoder,
      sampleRate: 16000,
      windowMs: 5000,
      hopMs: 2500,
      onWindow: (w) => windows.push(w),
      onError
    })
    feed.start()
    feed.pushPcm16(new Int16Array(40_000).fill(1000))
    expect(feed.isDecoding()).toBe(true)

    // Re-entrant start() (Song A -> Song B switch) must abort Song A's decode and clear ring
    expect(feed.start()).toBe(true)
    expect(abortedSignal?.aborted).toBe(true)
    expect(feed.isDecoding()).toBe(false)
    resolveInFlight('song A leaked lyrics')
    await flushMicrotasks()
    expect(windows).toHaveLength(0)

    // Error propagation via onError without breaking subsequent hops
    feed.pushFloat32(new Float32Array(40_000))
    await flushMicrotasks()
    expect(onError).toHaveBeenCalledTimes(1)

    feed.reset()
    feed.pushFloat32(new Float32Array(40_000))
    await flushMicrotasks()
    expect(windows).toHaveLength(1)
    expect(windows[0]!.committedText).toBe('clean window')

    feed.dispose()
    expect(disposeSpy).toHaveBeenCalledTimes(1)

    // Lazy createDecoder failing at runtime must stop feed and invoke onUnavailable
    const onUnavailable = jest.fn()
    const brokenLazyFeed = new WorshipFollowFeed({
      isAvailable: () => true,
      createDecoder: () => ({ isAvailable: () => false, transcribe: async () => '' }),
      onUnavailable
    })
    expect(brokenLazyFeed.start()).toBe(true)
    brokenLazyFeed.pushFloat32(new Float32Array(40_000))
    expect(brokenLazyFeed.isActive()).toBe(false)
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })
})
