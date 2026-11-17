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
