import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { parseCaptionCues, type RecordingLyrics } from '../shared/songModel/prepareLyrics'
import { resolveFfmpegPath } from './ffmpegService'

const run = promisify(execFile)
const maxBytes = 2 * 1024 * 1024

export function youtubeVideoUrl(value: string): string {
  const url = new URL(value)
  const host = url.hostname.toLowerCase()
  const id =
    host === 'youtu.be'
      ? url.pathname.slice(1)
      : ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)
        ? url.pathname === '/watch'
          ? url.searchParams.get('v')
          : /^\/(?:shorts|live|embed)\/([\w-]+)$/.exec(url.pathname)?.[1]
        : null
  if (url.protocol !== 'https:' || !id || !/^[\w-]{11}$/.test(id))
    throw new Error('Enter an HTTPS YouTube video link.')
  return 'https://www.youtube.com/watch?v=' + id
}

async function captionText(file: string): Promise<string> {
  if ((await fs.stat(file)).size > maxBytes) throw new Error('The caption file exceeds 2 MiB.')
  return fs.readFile(file, 'utf8')
}

function fromCaptions(source: string, raw: string): RecordingLyrics {
  const cues = parseCaptionCues(raw)
  if (!cues.length) throw new Error('No timed lyrics were found in this caption track.')
  return { source, cues }
}

export async function youtubeCaptionLyrics(
  value: string,
  language: string,
  signal?: AbortSignal
): Promise<RecordingLyrics> {
  const url = youtubeVideoUrl(value)
  if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(language))
    throw new Error('Enter a caption language code, such as en or fr.')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-captions-'))
  try {
    try {
      await run(
        'yt-dlp',
        [
          '--ignore-config',
          '--no-playlist',
          '--skip-download',
          '--write-subs',
          '--write-auto-subs',
          '--sub-langs',
          language,
          '--sub-format',
          'vtt',
          '--socket-timeout',
          '10',
          '--retries',
          '1',
          '-o',
          path.join(dir, 'source.%(ext)s'),
          '--',
          url
        ],
        { signal, timeout: 60000, maxBuffer: maxBytes, windowsHide: true }
      )
    } catch (error) {
      throw new Error(
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? 'YouTube import requires yt-dlp on PATH. You can also open a VTT or SRT file.'
          : 'YouTube caption retrieval failed. Check video access or open a VTT or SRT file.'
      )
    }
    const filename = (await fs.readdir(dir)).find((name) => name.endsWith('.vtt'))
    if (!filename) throw new Error('This video has no available captions in the selected language.')
    return {
      youtubeId: new URL(url).searchParams.get('v')!,
      ...fromCaptions(
        'YouTube captions (' + language + ', may be automatic)',
        await captionText(path.join(dir, filename))
      )
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

export async function withYoutubeRecording(
  value: string,
  signal: AbortSignal,
  kind: 'audio' | 'video',
  read: (file: string) => Promise<RecordingLyrics>
): Promise<RecordingLyrics> {
  const url = youtubeVideoUrl(value)
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-lyric-video-'))
  try {
    try {
      await run(
        'yt-dlp',
        [
          '--ignore-config',
          '--no-playlist',
          '--no-progress',
          '--match-filter',
          'duration <= 600 & !is_live',
          '--max-filesize',
          '64M',
          '--socket-timeout',
          '10',
          '--retries',
          '1',
          '-f',
          kind === 'audio'
            ? 'ba[protocol=https][filesize<=?64M]'
            : 'bv*[height<=540][protocol=https][filesize<=?64M]',
          '-o',
          path.join(dir, 'source.%(ext)s'),
          '--',
          url
        ],
        { signal, timeout: 600000, maxBuffer: maxBytes, windowsHide: true }
      )
    } catch (error) {
      signal.throwIfAborted()
      if ((error as { killed?: boolean }).killed)
        throw new Error(
          'YouTube download timed out after ten minutes. Retry or select a local recording.'
        )
      throw new Error(
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? 'YouTube import requires yt-dlp on PATH.'
          : 'Could not retrieve this YouTube recording. Try a local video.'
      )
    }
    const filename = (await fs.readdir(dir)).find((name) =>
      /^source\.(mp4|m4a|webm|mkv|mov|3gp|opus)$/i.test(name)
    )
    if (!filename)
      throw new Error(
        'Choose a public video under ten minutes and 64 MiB with an available media format.'
      )
    const result = await read(path.join(dir, filename))
    return {
      ...result,
      youtubeId: new URL(url).searchParams.get('v')!,
      source: 'YouTube · ' + result.source
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

/** Tesseract TSV retains word confidence and block, paragraph and line boundaries. */
export function readLyricFrame(tsv: string): string[] {
  const lines = new Map<string, string[]>()
  let characters = 0
  let confidenceSum = 0
  let confidentWord = false
  for (const row of tsv.split(/\r?\n/)) {
    const columns = row.split('\t')
    if (columns[0] !== '5' || columns.length < 12) continue
    const text = columns.slice(11).join(' ').trim()
    const confidence = Number(columns[10])
    if (!text || !Number.isFinite(confidence) || confidence < 0) continue
    const count = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0
    if (count) {
      characters += count
      confidenceSum += confidence * count
      if (confidence >= (count === 1 ? 90 : 65)) confidentWord = true
    }
    const key = columns.slice(1, 5).join('/')
    const words = lines.get(key)
    if (words) words.push(text)
    else lines.set(key, [text])
  }
  // Score the whole frame so accepted lines keep uncertain spellings for review.
  if (!confidentWord || confidenceSum < 60 * characters) return []
  return [...lines.values()].map((words) => words.join(' '))
}

export async function localRecordingLyrics(
  file: string,
  method: 'captions' | 'ocr',
  signal?: AbortSignal,
  brightText = false,
  region: 'full' | 'center' | 'lower' = 'full',
  captionTrack = 1
): Promise<RecordingLyrics> {
  if (/\.(srt|vtt)$/i.test(file)) return fromCaptions('Caption file', await captionText(file))
  const ffmpeg = await resolveFfmpegPath()
  if (!ffmpeg) throw new Error('FFmpeg is required to read this recording.')
  const input = [
    '-nostdin',
    '-v',
    'error',
    '-protocol_whitelist',
    'file,pipe',
    '-format_whitelist',
    'mov,matroska,webm,wav,mp3,ogg,flac,aiff,aac',
    '-i',
    file
  ]
  if (method === 'captions') {
    if (!Number.isSafeInteger(captionTrack) || captionTrack < 1)
      throw new Error('Choose a positive whole number for the embedded caption track.')
    let output: string
    try {
      output = (
        await run(ffmpeg, [...input, '-map', `0:s:${captionTrack - 1}`, '-f', 'webvtt', 'pipe:1'], {
          signal,
          timeout: 60000,
          maxBuffer: maxBytes
        })
      ).stdout
    } catch {
      throw new Error(
        `Could not read embedded caption track ${captionTrack}. Choose another track, open a VTT or SRT file, or try on-screen text.`
      )
    }
    return fromCaptions(`Embedded captions (track ${captionTrack})`, output)
  }
  try {
    await run('tesseract', ['--version'], { signal, timeout: 5000 })
  } catch {
    throw new Error('On-screen text requires Tesseract with English language data on PATH.')
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-frame-text-'))
  try {
    // Limit both disk space and runtime. An extra frame detects an overlong input.
    await run(
      ffmpeg,
      [
        ...input,
        '-an',
        '-sn',
        '-vf',
        'fps=1/2,scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2' +
          (region === 'center'
            ? ',crop=iw:ih*0.56:0:ih*0.22'
            : region === 'lower'
              ? ',crop=iw*0.68:ih*0.20:iw*0.16:ih*0.747'
              : '') +
          (brightText ? ",format=gray,lut=y='if(gt(val,190),0,255)'" : ''),
        '-frames:v',
        '301',
        '-threads',
        '1',
        path.join(dir, '%04d.jpg')
      ],
      { signal, timeout: 120000, maxBuffer: maxBytes }
    )
    const frames = (await fs.readdir(dir)).sort()
    if (frames.length > 300)
      throw new Error('Select a recording of ten minutes or less for on-screen text.')
    const cues: RecordingLyrics['cues'] = []
    let previous = ''
    for (const [index, frame] of frames.entries()) {
      const { stdout } = await run(
        'tesseract',
        [path.join(dir, frame), 'stdout', '-l', 'eng', '--psm', '6', 'tsv'],
        {
          signal,
          timeout: 10000,
          maxBuffer: 512 * 1024,
          windowsHide: true,
          env: { ...process.env, OMP_THREAD_LIMIT: '1' }
        }
      )
      const lines = readLyricFrame(stdout)
      const text = lines.join('\n')
      if (text && text === previous) cues[cues.length - 1].endMs = (index + 1) * 2000
      else if (text) cues.push({ startMs: index * 2000, endMs: (index + 1) * 2000, lines })
      previous = text
    }
    if (!cues.length)
      throw new Error(
        'No clear English on-screen lyrics were recognized. Try another screen area, turn bright lettering on or off, or search by song name.'
      )
    return { source: 'On-screen text (English OCR, sampled every two seconds)', cues }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
