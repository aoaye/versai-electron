import React from 'react'
import { useOutputStore, usePresentationStore, useServiceFlowStore } from '../../stores'
import { Play } from '@phosphor-icons/react'

export const OutputPreview: React.FC = () => {
  const { isBlackout, isLogoOnly, liveOutputText, setLiveOutputText } = useOutputStore()
  const { slides, activeSlideId } = usePresentationStore()
  const { activeId: activeServiceId, setLiveId } = useServiceFlowStore()

  const activePreviewText = slides.find((slide) => slide.id === activeSlideId)?.text || ''

  const handleGoLive = (): void => {
    setLiveOutputText(activePreviewText)
    if (activeServiceId) {
      setLiveId(activeServiceId)
    }
  }

  return (
    <div className="flex flex-col h-full bg-background select-none">
      <div className="flex-1 p-sm flex items-center justify-center bg-background-secondary/40 gap-sm min-h-0">
        {/* Left: Preview Display */}
        <div className="flex-1 flex flex-col items-center justify-center h-full min-w-0">
          <div className="w-full text-center mb-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Preview
            </span>
          </div>
          <div className="w-full max-w-[280px] aspect-video bg-black border border-border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden">
            <span className="text-text-secondary text-[10px] font-medium font-sans drop-shadow-md leading-normal whitespace-pre-line">
              {activePreviewText || 'No Slide Selected'}
            </span>
            {/* Tag */}
            <div className="absolute bottom-[2px] left-[4px] text-[7px] text-text-muted/40 font-mono">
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
            <span
              className={`h-1.5 w-1.5 rounded-full ${isBlackout || isLogoOnly ? 'bg-status-recording' : 'bg-status-live animate-pulse'}`}
            />
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Live
            </span>
          </div>
          <div
            className={`w-full max-w-[280px] aspect-video bg-black border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden transition-all duration-fast ${
              isBlackout || isLogoOnly
                ? 'border-status-recording/40 ring-1 ring-status-recording/20'
                : 'border-status-live/40 ring-1 ring-status-live/20'
            }`}
          >
            {/* Output text */}
            {!isBlackout && !isLogoOnly && liveOutputText && (
              <span className="text-white text-[10px] font-bold font-sans drop-shadow-md leading-normal whitespace-pre-line">
                {liveOutputText}
              </span>
            )}

            {/* Logo overlay */}
            {!isBlackout && isLogoOnly && (
              <span className="text-indigo-400 font-extrabold text-[10px] tracking-wider animate-pulse">
                VersAI Logo
              </span>
            )}

            {/* Blackout indicator overlay */}
            {isBlackout && (
              <span className="text-[9px] text-text-muted/40 font-semibold uppercase tracking-wider">
                Blackout Active
              </span>
            )}

            {/* Resolution tag */}
            <div className="absolute bottom-[2px] right-[4px] text-[7px] text-text-muted/40 font-mono">
              1920x1080 (NDI)
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
