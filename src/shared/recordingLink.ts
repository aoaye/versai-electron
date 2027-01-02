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
  if (url.username || url.password || url.protocol !== 'https:' || !id || !/^[\w-]{11}$/.test(id))
    throw new Error('Enter an HTTPS YouTube video link.')
  return 'https://www.youtube.com/watch?v=' + id
}

const supported = new Set([
  '.mp4',
  '.m4v',
  '.mov',
  '.mkv',
  '.webm',
  '.mp3',
  '.wav',
  '.aiff',
  '.ogg',
  '.opus',
  '.aac',
  '.flac',
  '.m4a',
  '.srt',
  '.vtt'
])

export function directRecordingUrl(value: string): URL {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname.lastIndexOf('.') <= url.pathname.lastIndexOf('/') + 1 ||
    !supported.has(url.pathname.slice(url.pathname.lastIndexOf('.')).toLowerCase())
  )
    throw new Error(
      'Use a direct HTTPS audio, video, SRT or VTT link without embedded credentials.'
    )
  return url
}

export function classifyRecordingLink(value: string): 'youtube' | 'file' | 'invalid' {
  try {
    const url = new URL(value)
    if (/^(?:youtu\.be|(?:www\.|m\.|music\.)?youtube\.com)$/i.test(url.hostname)) {
      youtubeVideoUrl(value)
      return 'youtube'
    }
    directRecordingUrl(value)
    return 'file'
  } catch {
    return 'invalid'
  }
}

export type YtDlpSource = 'managed' | 'system' | 'none'

export interface YtDlpStatus {
  installed: boolean
  source: YtDlpSource
  path: string | null
  version: string | null
  bytes: number
}

export type OcrSource = 'bundled' | 'system' | 'none'

export type RecordingTools = {
  youtube: boolean
  youtubeSource?: YtDlpSource
  youtubeVersion?: string | null
  youtubeBytes?: number
  ocr: boolean
  ocrSource?: OcrSource
  ffmpeg: boolean
  ocrStatus: 'ready' | 'missing' | 'english' | 'failed'
}
export function ocrSetup(status: RecordingTools['ocrStatus']): string {
  switch (status) {
    case 'ready':
      return ''
    case 'english':
      return 'Add English (eng.traineddata) to the tessdata folder of your Tesseract installation. Then check again.'
    case 'failed':
      return 'Tesseract did not respond. Check that tesseract --list-langs runs and lists eng.'
    case 'missing':
      return 'For on-screen lyrics, install Tesseract OCR with English data and add its folder to PATH. Restart VersAI after changing PATH.'
  }
}
