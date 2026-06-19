import React, { useState } from 'react'

export interface OutputPreviewProps {
  currentSlideText?: string
}

export const OutputPreview: React.FC<OutputPreviewProps> = ({ currentSlideText = '' }) => {
  const [isBlackout, setIsBlackout] = useState(false)
  const [isLogoOnly, setIsLogoOnly] = useState(false)

  return (
    <div className="flex flex-col h-full bg-background select-none">
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <div className="flex items-center gap-xs">
          <span className="h-2 w-2 rounded-full bg-status-live animate-pulse" />
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Live Output Preview
          </span>
        </div>
        <div className="flex gap-xs">
          <button
            onClick={() => setIsLogoOnly((prev) => !prev)}
            className={`px-sm py-[2px] text-[10px] font-bold rounded-pill border transition-all duration-fast ${
              isLogoOnly
                ? 'bg-action-accent text-white border-transparent shadow-xs'
                : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
            }`}
          >
            Logo
          </button>
          <button
            onClick={() => setIsBlackout((prev) => !prev)}
            className={`px-sm py-[2px] text-[10px] font-bold rounded-pill border transition-all duration-fast ${
              isBlackout
                ? 'bg-status-recording text-white border-transparent shadow-xs'
                : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
            }`}
          >
            Black
          </button>
        </div>
      </div>

      {/* Screen Simulator */}
      <div className="flex-1 p-md flex items-center justify-center bg-[#050608]">
        <div className="w-full h-full max-w-[320px] max-h-[140px] aspect-video bg-black border border-border/20 rounded-md relative flex items-center justify-center p-sm shadow-inner text-center overflow-hidden">
          {/* Output text */}
          {!isBlackout && !isLogoOnly && currentSlideText && (
            <span className="text-white text-xs font-bold font-sans drop-shadow-md leading-normal">
              {currentSlideText}
            </span>
          )}

          {/* Logo overlay */}
          {!isBlackout && isLogoOnly && (
            <span className="text-indigo-400 font-extrabold text-sm tracking-wider animate-pulse">
              VersAI Logo
            </span>
          )}

          {/* Blackout indicator overlay */}
          {isBlackout && (
            <span className="text-[10px] text-text-muted/40 font-semibold uppercase tracking-wider">
              Blackout Active
            </span>
          )}

          {/* Resolution tag */}
          <div className="absolute bottom-xs right-xs text-[8px] text-text-muted/60 font-mono">
            1920x1080 (NDI)
          </div>
        </div>
      </div>
    </div>
  )
}
