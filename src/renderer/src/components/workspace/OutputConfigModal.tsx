import React, { useState, useEffect } from 'react'
import { useSettingsStore } from '../../stores'
import { DisplayInfo, OutputProfile } from '../../../../shared/types'
import { X, Monitor } from '@phosphor-icons/react'
import { useToast } from '../ui'

interface OutputConfigModalProps {
  profileId: 'audience' | 'stage' | 'stream'
  onClose: () => void
}

const PROFILE_TITLES: Record<'audience' | 'stage' | 'stream', string> = {
  audience: 'Audience display',
  stage: 'Stage confidence',
  stream: 'Stream capture'
}

export const OutputConfigModal: React.FC<OutputConfigModalProps> = ({ profileId, onClose }) => {
  const { outputs, updateSettings } = useSettingsStore()
  const { toast } = useToast()
  const profile = outputs?.[profileId]

  const [displayId, setDisplayId] = useState<number | undefined>(profile?.displayId)
  const [layout, setLayout] = useState<OutputProfile['layout']>(profile?.layout || 'full')
  const [backgroundMode, setBackgroundMode] = useState<OutputProfile['backgroundMode']>(
    profile?.backgroundMode || 'black'
  )
  const [displays, setDisplays] = useState<DisplayInfo[]>([])

  useEffect(() => {
    window.api.display?.getScreens().then((res) => {
      if (res?.success && res?.data) {
        setDisplays(res.data)
      }
    })
  }, [])

  const findConflict = (candidate?: number): string | null => {
    if (candidate === undefined || !outputs) return null
    for (const role of ['audience', 'stage', 'stream'] as const) {
      if (role === profileId) continue
      if (outputs[role]?.displayId === candidate) {
        return PROFILE_TITLES[role]
      }
    }
    return null
  }

  const handleSave = async (): Promise<void> => {
    if (!outputs) {
      onClose()
      return
    }

    const conflict = findConflict(displayId)
    if (conflict) {
      toast(`That display is already assigned to ${conflict}`, 'warning')
      return
    }

    const updatedProfile: OutputProfile = {
      ...outputs[profileId],
      displayId,
      layout,
      backgroundMode
    }

    // Stage (not audience) requires a display while enabled
    if (profileId === 'stage' && displayId === undefined && updatedProfile.enabled) {
      updatedProfile.enabled = false
      await window.api.stage?.closeWindow()
    }

    await updateSettings({
      outputs: {
        ...outputs,
        [profileId]: updatedProfile
      }
    })

    // Relocate / recreate if currently enabled
    if (updatedProfile.enabled) {
      if (profileId === 'audience') {
        await window.api.audience.openWindow(displayId)
      } else if (profileId === 'stage' && displayId !== undefined) {
        await window.api.stage?.openWindow(displayId)
      } else if (profileId === 'stream') {
        await window.api.stream?.openWindow(displayId, {
          transparent: backgroundMode === 'transparent'
        })
      }
    }

    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-surface-elevated border border-white/10 rounded-lg shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-md py-sm border-b border-white/10 flex justify-between items-center bg-surface">
          <h2 className="text-sm font-bold text-white m-0 tracking-wide">
            {PROFILE_TITLES[profileId]} settings
          </h2>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-white bg-transparent border-0 cursor-pointer p-xs rounded transition-colors"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-md flex flex-col gap-md overflow-y-auto">
          {/* Display Assignment */}
          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Display Target
            </label>
            <div className="grid grid-cols-1 gap-2xs">
              <button
                onClick={() => setDisplayId(undefined)}
                className={`flex items-center gap-sm p-sm rounded border text-left transition-colors ${
                  displayId === undefined
                    ? 'bg-action-primary/20 border-action-primary text-white'
                    : 'bg-surface border-white/10 text-text-muted hover:bg-white/5 hover:text-white'
                }`}
              >
                <Monitor size={16} weight={displayId === undefined ? 'fill' : 'regular'} />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold">
                    {profileId === 'audience' ? 'This screen (windowed)' : 'Not Assigned'}
                  </span>
                  <span className="text-[10px] opacity-70">
                    {profileId === 'stream'
                      ? 'Opens a 1920×1080 capture window on the operator display'
                      : profileId === 'audience'
                        ? 'Windowed on your screen; auto-moves to a new external display when connected'
                        : 'Enable stays blocked until a display is assigned'}
                  </span>
                </div>
              </button>

              {displays.map((d) => {
                const conflict = findConflict(d.id)
                return (
                  <button
                    key={d.id}
                    onClick={() => setDisplayId(d.id)}
                    className={`flex items-center gap-sm p-sm rounded border text-left transition-colors ${
                      displayId === d.id
                        ? 'bg-action-primary/20 border-action-primary text-white'
                        : 'bg-surface border-white/10 text-text-muted hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Monitor size={16} weight={displayId === d.id ? 'fill' : 'regular'} />
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold">
                        {d.label}
                        {d.isPrimary ? ' (Primary)' : ''}
                      </span>
                      <span className="text-[10px] opacity-70">
                        {d.bounds.width}×{d.bounds.height}
                        {conflict ? ` · In use by ${conflict}` : ''}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Layout Mode */}
          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Layout Mode
            </label>
            <select
              value={layout}
              onChange={(e) => setLayout(e.target.value as OutputProfile['layout'])}
              className="bg-surface border border-white/10 text-white text-xs rounded px-sm py-xs focus:outline-none focus:border-action-primary w-full"
            >
              <option value="full">Full Screen</option>
              <option value="lower-third">Lower Third</option>
              <option value="upper-third">Upper Third</option>
              <option value="confidence">Confidence Monitor</option>
              <option value="custom">Custom Configuration</option>
            </select>
          </div>

          {/* Background Mode */}
          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Background Mode
            </label>
            <select
              value={backgroundMode}
              onChange={(e) => setBackgroundMode(e.target.value as OutputProfile['backgroundMode'])}
              className="bg-surface border border-white/10 text-white text-xs rounded px-sm py-xs focus:outline-none focus:border-action-primary w-full"
            >
              <option value="black">Solid Black (Default)</option>
              <option value="transparent">Transparent Background (Alpha)</option>
              <option value="chroma">Chroma Green</option>
              <option value="theme">Theme Background</option>
            </select>
            <span className="text-[9px] text-text-muted/60 mt-2xs">
              Transparent mode recreates the stream window when applied.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-md py-sm border-t border-white/10 flex justify-end gap-sm bg-surface">
          <button
            onClick={onClose}
            className="px-md py-xs bg-transparent border-none text-text-muted hover:text-white text-xs font-semibold cursor-pointer rounded transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => void handleSave()}
            className="px-md py-xs bg-action-primary hover:bg-action-primary-hover active:bg-action-primary-active border-none text-white text-xs font-bold cursor-pointer rounded shadow transition-all duration-fast"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  )
}
