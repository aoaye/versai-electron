import React from 'react'
import { useOutputStore, usePresentationStore, useMediaStore, useSettingsStore } from '../../stores'
import { Play } from '@phosphor-icons/react'
import { NeatGradientBg } from './NeatGradientBg'
import { motion, AnimatePresence } from 'framer-motion'
import versaiLogoWhite from '../../assets/logos/versai-white.png'

const NEAT_CONFIGS = {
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
    speed: 1.2,
    horizontalPressure: 2,
    verticalPressure: 2,
    waveFrequencyX: 1.5,
    waveFrequencyY: 1.5,
    waveAmplitude: 3,
    shadows: 2,
    highlights: 4,
    colorBrightness: 0.8,
    colorSaturation: 5,
    wireframe: false,
    colorBlending: 7,
    backgroundColor: '#090D16',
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
  'Golden Particle Spark': {
    colors: [
      { color: '#7C2D12', enabled: true },
      { color: '#78350F', enabled: true },
      { color: '#000000', enabled: true },
      { color: '#451A03', enabled: true },
      { color: '#F59E0B', enabled: true }
    ],
    speed: 3.0,
    horizontalPressure: 4,
    verticalPressure: 4,
    waveFrequencyX: 3,
    waveFrequencyY: 3,
    waveAmplitude: 6,
    shadows: 1,
    highlights: 6,
    colorBrightness: 1.1,
    colorSaturation: 8,
    wireframe: false,
    colorBlending: 9,
    backgroundColor: '#1E0E02',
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
  'Midnight Deep Blue Wave': {
    colors: [
      { color: '#172554', enabled: true },
      { color: '#1E3A8A', enabled: true },
      { color: '#0F172A', enabled: true },
      { color: '#115E59', enabled: true },
      { color: '#0D9488', enabled: true }
    ],
    speed: 2.0,
    horizontalPressure: 3,
    verticalPressure: 3,
    waveFrequencyX: 2.5,
    waveFrequencyY: 2.5,
    waveAmplitude: 4,
    shadows: 2,
    highlights: 5,
    colorBrightness: 0.9,
    colorSaturation: 6,
    wireframe: false,
    colorBlending: 8,
    backgroundColor: '#020617',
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
  }
}

const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

export const OutputPreview: React.FC = () => {
  const { isBlackout, isLogoOnly, isClear, liveOutputText } = useOutputStore()
  const { slides, activeSlideId, countdownTimeLeft, isTimerActive, goLive } = usePresentationStore()
  const { previewBackgroundMedia, liveBackgroundMedia } = useMediaStore()
  const { defaultTransition, defaultTransitionDuration } = useSettingsStore()

  // Derive border/ring class based on active output mode
  const liveRingClass = isBlackout
    ? 'border-status-recording/40 ring-1 ring-status-recording/20'
    : isLogoOnly
      ? 'border-action-accent/40 ring-1 ring-action-accent/20'
      : isClear
        ? 'border-status-warning/40 ring-1 ring-status-warning/20'
        : 'border-status-live/40 ring-1 ring-status-live/20'

  const liveDotClass = isBlackout
    ? 'bg-status-recording'
    : isLogoOnly
      ? 'bg-action-accent'
      : isClear
        ? 'bg-status-warning'
        : 'bg-status-live animate-pulse'

  const activePreviewText = slides.find((slide) => slide.id === activeSlideId)?.text || ''

  const durationSec = defaultTransition === 'cut' ? 0 : defaultTransitionDuration / 1000
  const animMode = defaultTransition === 'dissolve' ? 'sync' : 'wait'

  const handleGoLive = (): void => {
    goLive()
  }

  return (
    <div className="flex flex-col h-full bg-background select-none animate-fade-in">
      <div className="flex-1 p-sm flex items-center justify-center bg-background-secondary/40 gap-sm min-h-0">
        {/* Left: Preview Display */}
        <div className="flex-1 flex flex-col items-center justify-center h-full min-w-0">
          <div className="w-full text-center mb-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Preview
            </span>
          </div>
          <div className="w-full max-w-[280px] aspect-video bg-black border border-border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden">
            {previewBackgroundMedia && NEAT_CONFIGS[previewBackgroundMedia] && (
              <NeatGradientBg config={NEAT_CONFIGS[previewBackgroundMedia]} type="preview" />
            )}
            <span className="relative z-10 text-white text-[10px] font-bold font-sans drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line px-xs">
              {activePreviewText || 'No Slide Selected'}
            </span>
            {isTimerActive && (
              <div className="absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white text-[7px] font-mono font-bold px-xs py-[2px] rounded-md border border-white/10 select-none">
                {formatTime(countdownTimeLeft)}
              </div>
            )}
            {/* Tag */}
            <div className="absolute bottom-[2px] left-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              PREVIEW ONLY
            </div>
          </div>
        </div>

        {/* Center: Transition Action */}
        <div className="flex flex-col justify-center items-center px-2xs h-full shrink-0">
          <button
            onClick={handleGoLive}
            className="flex items-center gap-xs px-sm py-2xs bg-action-primary hover:bg-action-primary-hover active:bg-action-primary-active text-white text-[10px] font-bold rounded-md transition-all duration-fast shadow-md hover:shadow-lg active:scale-95 cursor-pointer border-0"
          >
            <Play size={12} weight="fill" />
            <span>Go Live</span>
          </button>
        </div>

        {/* Right: Live Display */}
        <div className="flex-1 flex flex-col items-center justify-center h-full min-w-0">
          <div className="w-full text-center mb-2xs flex items-center justify-center gap-2xs">
            <span className={`h-1.5 w-1.5 rounded-full ${liveDotClass}`} />
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Live
            </span>
          </div>
          <div
            className={`w-full max-w-[280px] aspect-video bg-black border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden transition-all duration-fast ${liveRingClass}`}
          >
            {!isBlackout && liveBackgroundMedia && NEAT_CONFIGS[liveBackgroundMedia] && (
              <NeatGradientBg config={NEAT_CONFIGS[liveBackgroundMedia]} type="live" />
            )}

            {/* Output text */}
            <AnimatePresence mode={animMode}>
              {!isBlackout && !isLogoOnly && liveOutputText && (
                <motion.span
                  key={liveOutputText}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: durationSec, ease: 'easeInOut' }}
                  className="absolute inset-0 z-10 flex items-center justify-center p-xs text-white text-[10px] font-bold font-sans drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line text-center select-text"
                >
                  <span className="px-xs">{liveOutputText}</span>
                </motion.span>
              )}
            </AnimatePresence>

            {/* Logo overlay — real VersAI wordmark */}
            <AnimatePresence>
              {isLogoOnly && !isBlackout && (
                <motion.div
                  key="logo-overlay"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3, ease: 'easeInOut' }}
                  className="absolute inset-0 z-10 flex items-center justify-center bg-black"
                >
                  <img
                    src={versaiLogoWhite}
                    alt="VersAI Logo"
                    className="max-w-[70%] max-h-[60%] object-contain drop-shadow-[0_2px_12px_rgba(255,255,255,0.15)]"
                    draggable={false}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Blackout overlay */}
            <AnimatePresence>
              {isBlackout && (
                <motion.div
                  key="blackout-overlay"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeInOut' }}
                  className="absolute inset-0 z-20 bg-black flex items-center justify-center"
                >
                  <span className="text-[9px] text-text-muted/40 font-semibold uppercase tracking-wider">
                    Blackout Active
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Clear mode — blank live area indicator */}
            {isClear && !isBlackout && !isLogoOnly && (
              <span className="relative z-10 text-[9px] text-status-warning/40 font-semibold uppercase tracking-wider">
                Output Cleared
              </span>
            )}

            {!isBlackout && isTimerActive && (
              <div className="absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white text-[7px] font-mono font-bold px-xs py-[2px] rounded-md border border-white/10 select-none">
                {formatTime(countdownTimeLeft)}
              </div>
            )}

            {/* Resolution tag */}
            <div className="absolute bottom-[2px] right-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              1920x1080 (NDI)
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
