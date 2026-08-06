/** Shared Neat / WebGL motion-background configs. Names must match MediaBrowser systemLoops. */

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
} as const

export type NeatConfigName = keyof typeof NEAT_CONFIGS

export function isNeatConfigName(name: string): name is NeatConfigName {
  return Object.prototype.hasOwnProperty.call(NEAT_CONFIGS, name)
}

/** True for real video/image/audio files — not Neat loop names or theme labels. */
export function isPlayableMediaPath(path: string): boolean {
  if (!path) return false
  if (isNeatConfigName(path)) return false
  const norm = path.replace(/\\/g, '/')
  if (/^[a-zA-Z]:\//.test(norm) || norm.startsWith('/') || norm.includes('/')) {
    return true
  }
  return /\.(mp4|webm|mov|ogg|avi|mp3|wav|m4a|aac|flac|png|jpg|jpeg|gif|webp|bmp)$/i.test(norm)
}
