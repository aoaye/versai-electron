/** Shared Neat / WebGL motion-background configs. Names must match MediaBrowser systemLoops. */
import { classifyMediaPath } from '../../../../shared/mediaPath'

export const NEAT_CONFIGS = {
  'Ambient Purple Motion': {
    colors: [
      { color: '#55048F', enabled: true },
      { color: '#970359', enabled: true },
      { color: '#000000', enabled: true },
      { color: '#000000', enabled: true },
      { color: '#440474', enabled: true },
      { color: '#D9007E', enabled: true }
    ],
    speed: 2.5,
    horizontalPressure: 3,
    verticalPressure: 4,
    waveFrequencyX: 2,
    waveFrequencyY: 3,
    waveAmplitude: 5,
    shadows: 1,
    highlights: 5,
    colorBrightness: 1,
    colorSaturation: 7,
    wireframe: false,
    colorBlending: 9,
    backgroundColor: '#003FFF',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 1,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  },
  'Ethereal Cloud Slow': {
    colors: [
      { color: '#1E293B', enabled: true },
      { color: '#0F172A', enabled: true },
      { color: '#1E1B4B', enabled: true },
      { color: '#312E81', enabled: true },
      { color: '#38BDF8', enabled: true }
    ],
    speed: 1,
    horizontalPressure: 2,
    verticalPressure: 3,
    waveFrequencyX: 1,
    waveFrequencyY: 2,
    waveAmplitude: 3,
    shadows: 1,
    highlights: 3,
    colorBrightness: 0.8,
    colorSaturation: 5,
    wireframe: false,
    colorBlending: 7,
    backgroundColor: '#020617',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 0.5,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  },
  'Golden Particle Spark': {
    colors: [
      { color: '#7C2D12', enabled: true },
      { color: '#451A03', enabled: true },
      { color: '#9A3412', enabled: true },
      { color: '#B45309', enabled: true },
      { color: '#F59E0B', enabled: true }
    ],
    speed: 1.5,
    horizontalPressure: 2.5,
    verticalPressure: 3.5,
    waveFrequencyX: 1.5,
    waveFrequencyY: 2.5,
    waveAmplitude: 4,
    shadows: 1,
    highlights: 4,
    colorBrightness: 0.9,
    colorSaturation: 6,
    wireframe: false,
    colorBlending: 8,
    backgroundColor: '#0c0a09',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 0.7,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  },
  'Midnight Deep Blue Wave': {
    colors: [
      { color: '#0C4A6E', enabled: true },
      { color: '#082F49', enabled: true },
      { color: '#075985', enabled: true },
      { color: '#0369A1', enabled: true },
      { color: '#38BDF8', enabled: true }
    ],
    speed: 1.2,
    horizontalPressure: 2.2,
    verticalPressure: 3.2,
    waveFrequencyX: 1.2,
    waveFrequencyY: 2.2,
    waveAmplitude: 3.5,
    shadows: 1,
    highlights: 3.5,
    colorBrightness: 0.85,
    colorSaturation: 5.5,
    wireframe: false,
    colorBlending: 7.5,
    backgroundColor: '#082f49',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 0.6,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  }
}

export type NeatConfigName = keyof typeof NEAT_CONFIGS

/** Built-in solid black background (Background Media / loops). */
export const SOLID_BLACK_BACKGROUND = 'Black'

/** Prefix for custom solid color backgrounds, e.g. `color:#1e293b`. */
export const SOLID_COLOR_PREFIX = 'color:'

export function isNeatConfigName(name: string): name is NeatConfigName {
  return Object.prototype.hasOwnProperty.call(NEAT_CONFIGS, name)
}

/** Parse a solid-color built-in id (`Black` or `color:#rrggbb`) → CSS hex, else null. */
export function parseSolidColorBackground(name: string): string | null {
  if (!name) return null
  if (name === SOLID_BLACK_BACKGROUND) return '#000000'
  if (name.startsWith(SOLID_COLOR_PREFIX)) {
    const hex = name.slice(SOLID_COLOR_PREFIX.length)
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) return hex
  }
  return null
}

export function makeSolidColorBackground(hex: string): string {
  const normalized = hex.startsWith('#') ? hex : `#${hex}`
  return `${SOLID_COLOR_PREFIX}${normalized.toLowerCase()}`
}

export function isSolidColorBackground(name: string): boolean {
  return parseSolidColorBackground(name) !== null
}

/** Neat loops + solid color/black built-ins (not file paths). */
export function isBuiltInBackground(name: string): boolean {
  return isNeatConfigName(name) || isSolidColorBackground(name)
}

/** True for real video/image/audio files — not Neat loop names, solids, or theme labels. */
export function isPlayableMediaPath(path: string): boolean {
  if (!path) return false
  if (isBuiltInBackground(path)) return false
  const norm = path.replace(/\\/g, '/')
  if (/^[a-zA-Z]:\//.test(norm) || norm.startsWith('/') || norm.includes('/')) {
    return true
  }
  return classifyMediaPath(norm) !== null
}

/**
 * True when a media path should open Media Preview / hide lyric overlay.
 * Background Media, Neat loops, solids, and path heuristics for loops stay Output Preview BG only.
 */
export function isForegroundMediaPath(
  path: string | null | undefined,
  mediaType?: string | null
): boolean {
  if (!path) return false
  if (isBuiltInBackground(path)) return false
  if (mediaType === 'background') return false
  const norm = path.replace(/\\/g, '/').toLowerCase()
  if (norm.includes('loop') || norm.includes('background')) return false
  return classifyMediaPath(norm) !== null
}

export function gradientBackground(preset: (typeof NEAT_CONFIGS)[NeatConfigName]): string {
  const colors = preset.colors.filter(({ enabled }) => enabled).map(({ color }) => color)
  return `radial-gradient(ellipse at 12% 18%, ${colors[0]}, transparent 75%), radial-gradient(ellipse at 86% 90%, ${colors.at(-1)}, transparent 75%), linear-gradient(120deg, ${colors.join(',')})`
}
