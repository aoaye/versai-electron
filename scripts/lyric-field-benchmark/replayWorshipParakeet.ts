import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import { createLyricTrackingCoordinator } from '../../src/shared/lyricTracking/coordinator/lyricTrackingCoordinator'
import { createLexicalEvidenceMatcher } from '../../src/shared/lyricTracking/evidence/lexicalEvidenceMatcher'
import { ParakeetOfflineDecoder } from '../../src/main/transcription/parakeetOfflineDecoder'
import { WorshipFollowFeed } from '../../src/main/transcription/worshipFollowFeed'

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 ? process.argv[idx + 1] : undefined
}

function decodeAudioTo16kFloat32(
  audioPath: string,
  startSec?: number,
  durationSec?: number
): Float32Array {
  const bin = typeof ffmpegStatic === 'string' && ffmpegStatic.length > 0 ? ffmpegStatic : 'ffmpeg'
  const args = ['-v', 'error']
  if (startSec !== undefined && startSec > 0) args.push('-ss', String(startSec))
  args.push('-i', audioPath)
  if (durationSec !== undefined && durationSec > 0) args.push('-t', String(durationSec))
  args.push('-ar', '16000', '-ac', '1', '-f', 'f32le', 'pipe:1')
  const res = spawnSync(bin, args, { maxBuffer: 256 * 1024 * 1024 })
  if (res.status !== 0) {
    throw new Error(
      `ffmpeg failed (${res.error?.message ?? res.stderr?.toString('utf8') ?? 'unknown error'})`
    )
  }
  const buf = res.stdout as Buffer
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4))
}

async function main(): Promise<void> {
  const audioPath = argValue('--audio')
  const lyricsPath = argValue('--lyrics')
  const packDir = argValue('--pack')
  if (!audioPath || !lyricsPath || !packDir) {
    console.error(
      'Usage: npx tsx scripts/lyric-field-benchmark/replayWorshipParakeet.ts --audio <file> --lyrics <txt> --pack <parakeet-dir>'
    )
    process.exit(1)
  }

  const lyrics = readFileSync(lyricsPath, 'utf8')
  const startArg = argValue('--start-sec')
  const durationArg = argValue('--duration-sec')
  const pcm = decodeAudioTo16kFloat32(
    audioPath,
    startArg ? Number(startArg) : undefined,
    durationArg ? Number(durationArg) : undefined
  )
  const durationSec = pcm.length / 16000

  let clockMs = 0
  const coordinator = createLyricTrackingCoordinator({
    nowMs: () => clockMs,
    matcher: createLexicalEvidenceMatcher({
      config: { slideBagEnabled: true }
    }),
    policy: {
      crossSectionConfirmWindows: 2,
      crossSectionFastConfidence: 0.72
    },
    localScopeMinConfidence: 0.55,
    localFallbackMinScore: 0.4
  })

  const bound = coordinator.bindLiveSong({
    serviceRunId: 'replay-1',
    itemId: 'song-replay',
    songId: 'replay',
    lyrics,
    songUpdatedAt: '2026-01-01T00:00:00.000Z'
  })
  const slides = bound.document?.slides ?? []
  const occurrences = bound.document?.occurrencesById ?? {}
  const defForSlide = (slideId: string): string => {
    const slide = slides.find((s) => s.slideId === slideId)
    return (slide ? occurrences[slide.occurrenceId]?.definitionId : undefined) ?? slideId
  }
  const uniqueDefs = new Set(slides.map((s) => defForSlide(s.slideId)))

  const decoder = new ParakeetOfflineDecoder(packDir)
  if (!decoder.isAvailable()) {
    throw new Error(`Parakeet pack not available at ${packDir}`)
  }

  const transitions: Array<{ tSec: number; mode: string; slideId: string | null; def: string }> = []
  let trackingWindows = 0
  let totalWindows = 0
  const reachedDefs = new Set<string>()
  let lastSlideId: string | null = null

  const feed = new WorshipFollowFeed({
    decoder,
    windowMs: 5000,
    hopMs: 2500,
    onWindow: (window) => {
      clockMs = window.tMs ?? clockMs
      coordinator.ingestTranscriptWindow(window)
      const snap = coordinator.getSnapshot().tracker
      totalWindows += 1
      if (snap?.mode === 'TRACKING') {
        trackingWindows += 1
        if (snap.slideId) {
          const def = defForSlide(snap.slideId)
          reachedDefs.add(def)
          if (snap.slideId !== lastSlideId) {
            lastSlideId = snap.slideId
            transitions.push({
              tSec: Math.round(clockMs / 100) / 10,
              mode: snap.mode,
              slideId: snap.slideId,
              def
            })
          }
        }
      }
    }
  })

  feed.start()
  const hopSamples = 40_000
  const wallStart = performance.now()
  for (let offset = 0; offset < pcm.length; offset += hopSamples) {
    const end = Math.min(pcm.length, offset + hopSamples)
    clockMs = Math.round((end * 1000) / 16000)
    feed.pushFloat32(pcm.subarray(offset, end), { audioStartMs: clockMs })
    while (feed.isDecoding()) {
      await new Promise((r) => setTimeout(r, 10))
    }
  }
  const wallMs = performance.now() - wallStart
  const stats = feed.getStats()
  const lockPct = totalWindows > 0 ? Math.round((trackingWindows / totalWindows) * 1000) / 10 : 0

  console.log(
    JSON.stringify(
      {
        audioDurationSec: Math.round(durationSec * 10) / 10,
        wallDecodeSec: Math.round((wallMs / 1000) * 100) / 100,
        rtf: Math.round((wallMs / 1000 / durationSec) * 1000) / 1000,
        windowsDecoded: stats.windowsDecoded,
        windowsSkippedBusy: stats.windowsSkippedBusy,
        trackingLockPct: lockPct,
        uniqueSlidesReached: `${reachedDefs.size}/${uniqueDefs.size}`,
        slideTransitions: transitions.length,
        transitions
      },
      null,
      2
    )
  )
  feed.dispose()
}

void main()
