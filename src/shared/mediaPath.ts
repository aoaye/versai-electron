import { fromLocalFileUrl } from './utils'

export type ClassifiedMediaKind = 'video' | 'audio' | 'image'

const VIDEO_EXT_RE = /\.(mp4|webm|mov|avi|mkv|ogg)$/i
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|flac)$/i
const IMAGE_EXT_RE = /\.(png|jpg|jpeg|gif|webp|bmp|svg)$/i

/**
 * Classify a local media file path by extension.
 * Shared across main, protocol, preview, and live renderers so all surfaces agree.
 */
export function classifyMediaPath(filePath: string | null | undefined): ClassifiedMediaKind | null {
  if (!filePath) return null
  const normalized = filePath.replace(/\\/g, '/').trim()
  if (!normalized) return null
  if (VIDEO_EXT_RE.test(normalized)) return 'video'
  if (AUDIO_EXT_RE.test(normalized)) return 'audio'
  if (IMAGE_EXT_RE.test(normalized)) return 'image'
  return null
}

/**
 * Normalize a media filesystem path or local-file:// URL into a comparison key
 * tolerant of mixed separators and Windows drive/UNC casing.
 */
export function normalizeMediaPathForMatch(rawPath: string | null | undefined): string {
  if (!rawPath) return ''
  const unwrapped = fromLocalFileUrl(rawPath).trim().replace(/\\/g, '/')
  if (!unwrapped) return ''
  const collapsed = unwrapped.startsWith('//')
    ? `//${unwrapped.slice(2).replace(/\/{2,}/g, '/')}`
    : unwrapped.replace(/\/{2,}/g, '/')
  if (/^[a-z]:\//i.test(collapsed) || collapsed.startsWith('//')) {
    return collapsed.toLowerCase()
  }
  return collapsed
}

export function mediaPathsMatch(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const na = normalizeMediaPathForMatch(a)
  const nb = normalizeMediaPathForMatch(b)
  return Boolean(na && nb && na === nb)
}
