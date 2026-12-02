export const DEFAULT_OUTPUT_ASPECT_RATIO = '16:9' as const
export const OUTPUT_ASPECT_RATIO_PRESETS = ['16:9', '16:10', '4:3'] as const
export type OutputAspectRatioPreset = (typeof OUTPUT_ASPECT_RATIO_PRESETS)[number]

export const MIN_OUTPUT_ASPECT_RATIO = 0.25
export const MAX_OUTPUT_ASPECT_RATIO = 6
export const MIN_ASPECT_COMPONENT = 1
export const MAX_ASPECT_COMPONENT = 10000

export interface ParsedOutputAspectRatio {
  width: number
  height: number
  ratio: number
  canonical: string
  cssAspectRatio: string
}

function formatAspectComponent(value: number): string {
  return String(value)
}

/**
 * Parses an operator-configured aspect ratio string (`"W:H"`) into validated dimensions
 * and CSS formatting. Rejects zero/negative, non-finite, malformed, and extreme ratios.
 */
export function parseOutputAspectRatio(raw: unknown): ParsedOutputAspectRatio | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/)
  if (!match) return null

  const rawWidth = Number(match[1])
  const rawHeight = Number(match[2])
  if (!Number.isFinite(rawWidth) || !Number.isFinite(rawHeight)) {
    return null
  }

  const width = Math.round(rawWidth * 100) / 100
  const height = Math.round(rawHeight * 100) / 100
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < MIN_ASPECT_COMPONENT ||
    height < MIN_ASPECT_COMPONENT ||
    width > MAX_ASPECT_COMPONENT ||
    height > MAX_ASPECT_COMPONENT
  ) {
    return null
  }

  const ratio = width / height
  if (
    !Number.isFinite(ratio) ||
    ratio < MIN_OUTPUT_ASPECT_RATIO ||
    ratio > MAX_OUTPUT_ASPECT_RATIO
  ) {
    return null
  }

  const wStr = formatAspectComponent(width)
  const hStr = formatAspectComponent(height)
  return {
    width,
    height,
    ratio,
    canonical: `${wStr}:${hStr}`,
    cssAspectRatio: `${wStr} / ${hStr}`
  }
}

export function isOutputAspectRatioPreset(value: string): value is OutputAspectRatioPreset {
  return (OUTPUT_ASPECT_RATIO_PRESETS as readonly string[]).includes(value)
}

export function normalizeOutputAspectRatio(raw: unknown): string {
  return parseOutputAspectRatio(raw)?.canonical ?? DEFAULT_OUTPUT_ASPECT_RATIO
}

export function resolveOutputAspectRatio(raw: unknown): ParsedOutputAspectRatio {
  return (
    parseOutputAspectRatio(raw) ?? {
      width: 16,
      height: 9,
      ratio: 16 / 9,
      canonical: '16:9',
      cssAspectRatio: '16 / 9'
    }
  )
}

export interface FitAspectBoxInput {
  maxWidth: number
  maxHeight: number
  ratio: number
}

export interface FitAspectBoxResult {
  width: number
  height: number
}

/**
 * Computes explicit integer pixel dimensions that fit inside `maxWidth` x `maxHeight`
 * while preserving `ratio` without CSS height/width clamping distortion.
 */
export function fitAspectBox({
  maxWidth,
  maxHeight,
  ratio
}: FitAspectBoxInput): FitAspectBoxResult {
  const safeMaxW = Number.isFinite(maxWidth) ? Math.max(1, Math.floor(maxWidth)) : 1
  const safeMaxH = Number.isFinite(maxHeight) ? Math.max(1, Math.floor(maxHeight)) : 1
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9

  const widthFromHeight = safeMaxH * safeRatio
  if (widthFromHeight <= safeMaxW) {
    const width = Math.min(safeMaxW, Math.max(1, Math.round(widthFromHeight)))
    return { width, height: safeMaxH }
  }

  const height = Math.min(safeMaxH, Math.max(1, Math.round(safeMaxW / safeRatio)))
  return { width: safeMaxW, height }
}
