import React, { useState, useEffect } from 'react'
import { useSettingsStore } from '../../stores'
import { DisplayInfo, OutputProfile, TranslationDisplayMode } from '../../../../shared/types'
import { X, Monitor } from '@phosphor-icons/react'
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useToast
} from '../ui'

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
  const { outputs, updateSettings, secondaryTranslationId } = useSettingsStore()
  const { toast } = useToast()
  const profile = outputs?.[profileId]

  const [displayId, setDisplayId] = useState<number | undefined>(profile?.displayId)
  const [layout, setLayout] = useState<OutputProfile['layout']>(profile?.layout || 'full')
  const [backgroundMode, setBackgroundMode] = useState<OutputProfile['backgroundMode']>(
    profile?.backgroundMode || 'black'
  )
  const [translationDisplay, setTranslationDisplay] = useState<TranslationDisplayMode>(
    profile?.translationDisplay || 'primary'
  )
  const hasSecondary = Boolean(secondaryTranslationId)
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
      backgroundMode,
      translationDisplay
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
      <div className="bg-background-elevated border border-border-subtle rounded-lg shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-md py-sm border-b border-border-subtle flex justify-between items-center bg-background-secondary">
          <h2 className="text-sm font-bold text-text-primary m-0 tracking-wide">
            {PROFILE_TITLES[profileId]} settings
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-auto p-xs text-text-muted hover:text-text-primary"
            aria-label="Close"
          >
            <X size={16} weight="bold" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-md flex flex-col gap-md overflow-y-auto bg-background-elevated">
          {/* Display Assignment */}
          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Display Target
            </label>
            <div className="grid grid-cols-1 gap-2xs">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDisplayId(undefined)}
                className={`flex items-center gap-sm p-sm rounded border text-left transition-colors h-auto justify-start ${
                  displayId === undefined
                    ? 'bg-action-primary/15 border-action-primary text-text-primary'
                    : 'bg-background-field border-border-subtle text-text-secondary hover:bg-background-secondary hover:text-text-primary'
                }`}
              >
                <Monitor size={16} weight={displayId === undefined ? 'fill' : 'regular'} />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold">
                    {profileId === 'audience' ? 'This screen (windowed)' : 'Not Assigned'}
                  </span>
                  <span className="text-[10px] text-text-muted">
                    {profileId === 'stream'
                      ? 'Opens a 1920×1080 capture window on the operator display'
                      : profileId === 'audience'
                        ? 'Windowed on your screen; auto-moves to a new external display when connected'
                        : 'Enable stays blocked until a display is assigned'}
                  </span>
                </div>
              </Button>

              {displays.map((d) => {
                const conflict = findConflict(d.id)
                return (
                  <Button
                    key={d.id}
                    type="button"
                    variant="ghost"
                    onClick={() => setDisplayId(d.id)}
                    className={`flex items-center gap-sm p-sm rounded border text-left transition-colors h-auto justify-start ${
                      displayId === d.id
                        ? 'bg-action-primary/15 border-action-primary text-text-primary'
                        : 'bg-background-field border-border-subtle text-text-secondary hover:bg-background-secondary hover:text-text-primary'
                    }`}
                  >
                    <Monitor size={16} weight={displayId === d.id ? 'fill' : 'regular'} />
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold">
                        {d.label}
                        {d.isPrimary ? ' (Primary)' : ''}
                      </span>
                      <span className="text-[10px] text-text-muted">
                        {d.bounds.width}×{d.bounds.height}
                        {conflict ? ` · In use by ${conflict}` : ''}
                      </span>
                    </div>
                  </Button>
                )
              })}
            </div>
          </div>

          {/* Layout Mode */}
          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Layout Mode
            </label>
            <Select
              value={layout}
              onValueChange={(value) => setLayout(value as OutputProfile['layout'])}
            >
              <SelectTrigger className="w-full h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="full">Full Screen</SelectItem>
                <SelectItem value="lower-third">Lower Third</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Background Mode */}
          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Background Mode
            </label>
            <Select
              value={backgroundMode}
              onValueChange={(value) => setBackgroundMode(value as OutputProfile['backgroundMode'])}
            >
              <SelectTrigger className="w-full h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="black">Solid Black (Default)</SelectItem>
                <SelectItem value="transparent">Transparent Background (Alpha)</SelectItem>
                <SelectItem value="chroma">Chroma Green</SelectItem>
                <SelectItem value="theme">Theme Background</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-[9px] text-text-muted mt-2xs">
              Transparent mode recreates the stream window when applied.
            </span>
          </div>

          <div className="flex flex-col gap-xs">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Scripture Translation
            </label>
            <Select
              value={translationDisplay}
              disabled={!hasSecondary}
              onValueChange={(value) => setTranslationDisplay(value as TranslationDisplayMode)}
            >
              <SelectTrigger className="w-full h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="primary">Primary only</SelectItem>
                <SelectItem value="secondary">Secondary only</SelectItem>
                <SelectItem value="both">Both translations</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-[9px] text-text-muted mt-2xs">
              {hasSecondary
                ? 'Choose which translation(s) appear on this output when scripture is live.'
                : 'Set a secondary translation in the scripture library to enable dual-output modes.'}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-md py-sm border-t border-border-subtle flex justify-end gap-sm bg-background-secondary">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="text-text-muted hover:text-text-primary"
          >
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleSave()}>
            Save Settings
          </Button>
        </div>
      </div>
    </div>
  )
}
