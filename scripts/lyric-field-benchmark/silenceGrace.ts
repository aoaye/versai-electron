// Local, aggregate-only diagnostic. No clips, transcripts or model outputs are written.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import ffmpeg from 'ffmpeg-static'
import { SileroVad } from '../../src/main/audio/sileroVad'
import { AUDIO_SAMPLE_RATE } from '../../src/shared/audioCapture'
import { VAD_DEFAULT_SENSITIVITY } from '../../src/shared/audioVad'

interface Span {
  startMs: number
  endMs: number
  kind: string
}
interface Clip {
  sha256?: string
  audio: string
  spans: Span[]
  durationMs: number
}
const root = process.argv[2]
if (!root || !ffmpeg) throw Error('Provide the local field directory and install bundled FFmpeg')
const bootstrap: Clip[] = JSON.parse(
  readFileSync(join(root, 'bootstrap/labels.draft.json'), 'utf8')
).recordings
const worship: Clip[] = JSON.parse(
  readFileSync(new URL('./loveworld-review.draft.json', import.meta.url), 'utf8')
).map((r: { audio: string; segments: { startSec: number; endSec: number; kind: string }[] }) => ({
  audio: r.audio,
  durationMs: Math.round(Math.max(...r.segments.map((s) => s.endSec)) * 1000),
  spans: r.segments.map((s) => ({
    startMs: Math.round(s.startSec * 1000),
    endMs: Math.round(s.endSec * 1000),
    kind: s.kind
  }))
}))
const detector = new SileroVad()
for (const [folder, clips] of [
  ['bootstrap', bootstrap],
  ['loveworld', worship]
] as const) {
  const phrases: number[] = []
  const breaks: { offset: number; gap: number }[][] = []
  let excluded = 0
  for (const clip of clips) {
    if (
      basename(clip.audio) !== clip.audio ||
      !Number.isFinite(clip.durationMs) ||
      clip.durationMs <= 0 ||
      clip.durationMs > 300000
    )
      throw Error('Invalid clip')
    const path = join(root, folder, clip.audio)
    if (
      folder === 'bootstrap' &&
      createHash('sha256').update(readFileSync(path)).digest('hex') !== clip.sha256
    )
      throw Error('Clip differs from draft manifest')
    const bytes = execFileSync(
      ffmpeg,
      [
        '-v',
        'error',
        '-nostdin',
        '-protocol_whitelist',
        'file',
        '-i',
        path,
        '-t',
        String(clip.durationMs / 1000),
        '-ar',
        String(AUDIO_SAMPLE_RATE),
        '-ac',
        '1',
        '-f',
        's16le',
        'pipe:1'
      ],
      { maxBuffer: 12 * 1024 * 1024 }
    )
    const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
    detector.reset()
    const regions: Span[] = []
    for (const span of clip.spans) {
      const last = regions.at(-1)
      if (last?.kind === span.kind && last.endMs === span.startMs) last.endMs = span.endMs
      else regions.push({ ...span })
    }
    const instrumental = new Map(
      regions
        .filter((s) => s.kind === 'instrumental')
        .map((s) => [s, [] as { offset: number; gap: number }[]])
    )
    breaks.push(...instrumental.values())
    let end: number | undefined
    for (let i = 0; i < samples.length; i += 512) {
      for (const event of detector.process(
        samples.subarray(i, i + 512),
        (1000 * i) / AUDIO_SAMPLE_RATE
      )) {
        if (event.type === 'speechEnd') {
          end = event.audioTimeMs
          continue
        }
        if (end === undefined) continue
        const start = end
        const region = regions.find((s) => s.startMs <= start && s.endMs >= event.audioTimeMs)
        const gap = event.audioTimeMs - start
        if (region?.kind === 'lyric') phrases.push(gap)
        else if (region?.kind === 'instrumental')
          instrumental.get(region)!.push({ offset: start - region.startMs, gap })
        else excluded++
        end = undefined
      }
    }
    if (end !== undefined) excluded++
  }
  console.log(
    JSON.stringify({
      folder,
      clips: clips.length,
      sensitivity: VAD_DEFAULT_SENSITIVITY,
      excluded,
      phrases: phrases.sort((a, b) => a - b),
      breaks,
      candidates: [1500, 2000, 2500, 3000, 4000].map((ms) => ({
        ms,
        phraseTriggers: phrases.filter((t) => t >= ms).length,
        missedRegions: breaks.filter((b) => b.length && !b.some((t) => t.gap >= ms)).length,
        observable: breaks.filter((b) => b.length).length
      }))
    })
  )
}
