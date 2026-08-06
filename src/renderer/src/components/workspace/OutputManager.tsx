import React, { useState } from 'react'
import { useSettingsStore } from '../../stores'
import { OutputProfile } from '../../../../shared/types'
import { Monitor, Gear, VideoCamera, Desktop, CaretDown, CaretRight } from '@phosphor-icons/react'
import { OutputConfigModal } from './OutputConfigModal'
import { useToast } from '../ui'

const ROLE_LABELS: Record<'audience' | 'stage' | 'stream', string> = {
  audience: 'Audience display',
  stage: 'Stage confidence',
  stream: 'Stream capture'
}

export const OutputManager: React.FC = () => {
  const { outputs, updateSettings } = useSettingsStore()
  const { toast } = useToast()
  const [expanded, setExpanded] = useState(false)
  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [editingProfileId, setEditingProfileId] = useState<'audience' | 'stage' | 'stream'>(
    'audience'
  )
  const [displays, setDisplays] = useState<
    { id: number; label: string; bounds: { width: number; height: number }; isPrimary: boolean }[]
  >([])

  React.useEffect(() => {
    window.api.display?.getScreens().then((res) => {
      if (res?.success && res?.data) {
        setDisplays(res.data)
      }
    })
    return window.api.display?.onDisplaysChanged?.((next) => setDisplays(next))
  }, [])

  const openConfig = (id: 'audience' | 'stage' | 'stream'): void => {
    setEditingProfileId(id)
    setConfigModalOpen(true)
  }

  const formatDisplay = (displayId?: number, role?: 'audience' | 'stage' | 'stream'): string => {
    if (displayId === undefined) {
      return role === 'audience' ? 'This screen (windowed)' : 'Not Assigned'
    }
    const d = displays.find((x) => x.id === displayId)
    if (!d) return `Display ${displayId}`
    return `${d.label} ${d.bounds.width}×${d.bounds.height}${d.isPrimary ? ' · Primary' : ''}`
  }

  const enabledCount = [outputs?.audience, outputs?.stage, outputs?.stream].filter(
    (p) => p?.enabled
  ).length

  const setRoleEnabled = async (
    role: 'audience' | 'stage' | 'stream',
    enabled: boolean
  ): Promise<void> => {
    if (!outputs) return
    const profile = outputs[role]

    if (enabled) {
      if (role === 'audience') {
        let displayId = profile.displayId
        if (displayId === undefined) {
          const external = displays.find((d) => !d.isPrimary)
          if (external) {
            displayId = external.id
          }
        }
        await window.api.audience.openWindow(displayId)
        await updateSettings({
          outputs: {
            ...outputs,
            audience: { ...profile, enabled: true, displayId }
          }
        })
        return
      }

      if (profile.displayId === undefined) {
        toast('Assign a display first', 'warning')
        return
      }

      if (role === 'stage') {
        await window.api.stage?.openWindow(profile.displayId)
      } else {
        await window.api.stream?.openWindow(profile.displayId, {
          transparent: profile.backgroundMode === 'transparent'
        })
      }
    } else {
      if (role === 'audience') await window.api.audience.closeWindow()
      else if (role === 'stage') await window.api.stage?.closeWindow()
      else await window.api.stream?.closeWindow()
    }

    await updateSettings({
      outputs: {
        ...outputs,
        [role]: { ...profile, enabled }
      }
    })
  }

  const renderProfileRow = (
    profile: OutputProfile,
    icon: React.ReactNode,
    title: string
  ): React.JSX.Element => {
    const isOn = !!profile.enabled

    return (
      <div className="flex items-center justify-between bg-background-elevated/60 border border-border-subtle rounded-md p-xs hover:bg-background-elevated transition-colors gap-xs">
        <div className="flex items-center gap-xs min-w-0 flex-1">
          <div className="w-8 h-6 bg-background border border-border-subtle rounded flex items-center justify-center text-text-muted shrink-0">
            {icon}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[10px] font-bold text-text-primary leading-none mb-[2px] truncate">
              {title}
            </span>
            <span className="text-[8px] text-text-muted leading-none truncate">
              {formatDisplay(profile.displayId, profile.id)}
              {profile.id === 'stream' && profile.displayId === undefined
                ? ' · Operator window'
                : ''}{' '}
              • {profile.layout}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2xs shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={isOn}
            onClick={() => void setRoleEnabled(profile.id, !isOn)}
            className={`relative w-8 h-4 rounded-full border cursor-pointer transition-colors ${
              isOn
                ? 'bg-action-primary border-action-primary'
                : 'bg-background-secondary border-border-strong'
            }`}
            title={isOn ? `Turn off ${title}` : `Turn on ${title}`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full border border-border-subtle transition-transform ${
                isOn ? 'translate-x-4 bg-white' : 'translate-x-0 bg-text-muted'
              }`}
            />
          </button>
          <button
            onClick={() => openConfig(profile.id)}
            className="text-text-muted hover:text-text-primary bg-transparent border-0 cursor-pointer p-xs flex items-center transition-colors"
            title="Configure"
          >
            <Gear size={12} weight="bold" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full flex flex-col gap-xs mt-sm pt-sm border-t border-border-subtle shrink-0">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center justify-between w-full bg-transparent border-0 cursor-pointer p-0 text-left"
      >
        <span className="flex items-center gap-2xs text-[10px] font-bold uppercase tracking-wider text-text-muted">
          {expanded ? (
            <CaretDown size={10} weight="bold" />
          ) : (
            <CaretRight size={10} weight="bold" />
          )}
          Outputs
          <span className="normal-case font-medium tracking-normal text-text-muted/80">
            ({enabledCount} on)
          </span>
        </span>
        <span className="text-[8px] text-text-muted">{expanded ? 'Hide' : 'Show routing'}</span>
      </button>

      {expanded && (
        <div className="flex flex-col gap-2xs">
          <span className="text-[8px] text-text-muted mb-2xs">
            Audience defaults on; Stage and Stream are optional.
          </span>
          {outputs?.audience &&
            renderProfileRow(outputs.audience, <Monitor size={12} />, ROLE_LABELS.audience)}
          {outputs?.stage &&
            renderProfileRow(outputs.stage, <Desktop size={12} />, ROLE_LABELS.stage)}
          {outputs?.stream &&
            renderProfileRow(outputs.stream, <VideoCamera size={12} />, ROLE_LABELS.stream)}
        </div>
      )}

      {configModalOpen && (
        <OutputConfigModal profileId={editingProfileId} onClose={() => setConfigModalOpen(false)} />
      )}
    </div>
  )
}
