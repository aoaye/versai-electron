/**
 * VRS-326 — Diagnostics redaction helpers for Epic 33 verification reports.
 *
 * Secrets are stripped. Recorded audio buffers and lyrics are omitted by default
 * so verification artefacts never embed private worship/media content.
 */

const SECRET_KEY_RE =
  /^(.*[_-]?)?(password|passwd|secret|token|api[_-]?key|authorization|auth|cookie|credential|private[_-]?key)([_-].*)?$/i

const AUDIO_KEY_RE =
  /^(.*[_-]?)?(audio|pcm|wav|samples|recordedAudio|audioBuffer|audioPayload|audioBytes)([_-].*)?$/i

const LYRICS_KEY_RE = /^(.*[_-]?)?(lyrics|lyricText|lyricLines|songLyrics)([_-].*)?$/i

export interface DiagnosticsRedactionOptions {
  /** When true, keep audio payload fields (default false — omit). */
  includeAudio?: boolean
  /** When true, keep lyrics fields (default false — omit). */
  includeLyrics?: boolean
  /** Replacement string for secret values. */
  secretPlaceholder?: string
}

export type RedactedValue = string | number | boolean | null | RedactedObject | RedactedValue[]

export interface RedactedObject {
  [key: string]: RedactedValue
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Strip secret-bearing keys from a diagnostics object (deep clone).
 * Non-secret fields are copied; secret values become the placeholder.
 */
export function redactSecrets(input: unknown, placeholder = '[REDACTED]'): RedactedValue {
  if (input === null || typeof input !== 'object') {
    return input as RedactedValue
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSecrets(item, placeholder))
  }
  const out: RedactedObject = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SECRET_KEY_RE.test(key)) {
      out[key] = placeholder
      continue
    }
    out[key] = redactSecrets(value, placeholder)
  }
  return out
}

/**
 * Redact a diagnostics payload for Epic 33 verification artefacts.
 * Secrets are always stripped. Audio / lyrics omitted unless explicitly included.
 */
export function redactDiagnosticsPayload(
  input: unknown,
  options: DiagnosticsRedactionOptions = {}
): RedactedValue {
  const includeAudio = options.includeAudio === true
  const includeLyrics = options.includeLyrics === true
  const placeholder = options.secretPlaceholder ?? '[REDACTED]'

  function walk(value: unknown): RedactedValue {
    if (value === null || typeof value !== 'object') {
      return value as RedactedValue
    }
    if (Array.isArray(value)) {
      return value.map((item) => walk(item))
    }
    if (!isPlainObject(value)) {
      return null
    }
    const out: RedactedObject = {}
    for (const [key, child] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(key)) {
        out[key] = placeholder
        continue
      }
      if (!includeAudio && AUDIO_KEY_RE.test(key)) {
        continue
      }
      if (!includeLyrics && LYRICS_KEY_RE.test(key)) {
        continue
      }
      out[key] = walk(child)
    }
    return out
  }

  return walk(input)
}

/** Count remaining secret-looking keys after redaction (should be 0 for values still unredacted). */
export function countUnredactedSecrets(input: unknown): number {
  if (input === null || typeof input !== 'object') return 0
  if (Array.isArray(input)) {
    return input.reduce<number>((sum, item) => sum + countUnredactedSecrets(item), 0)
  }
  let count = 0
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SECRET_KEY_RE.test(key) && value !== '[REDACTED]') {
      count += 1
    }
    count += countUnredactedSecrets(value)
  }
  return count
}

export function countAudioPayloadKeys(input: unknown): number {
  if (input === null || typeof input !== 'object') return 0
  if (Array.isArray(input)) {
    return input.reduce<number>((sum, item) => sum + countAudioPayloadKeys(item), 0)
  }
  let count = 0
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (AUDIO_KEY_RE.test(key)) count += 1
    count += countAudioPayloadKeys(value)
  }
  return count
}

export function countLyricsKeys(input: unknown): number {
  if (input === null || typeof input !== 'object') return 0
  if (Array.isArray(input)) {
    return input.reduce<number>((sum, item) => sum + countLyricsKeys(item), 0)
  }
  let count = 0
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (LYRICS_KEY_RE.test(key)) count += 1
    count += countLyricsKeys(value)
  }
  return count
}
