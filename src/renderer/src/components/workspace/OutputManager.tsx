import React, { useState } from 'react'
import { useSettingsStore } from '../../stores'
import { OutputProfile } from '../../../../shared/types'
import {
  Monitor,
  Gear,
  VideoCamera,
  Desktop,
  CaretDown,
  CaretRight,
  Broadcast
} from '@phosphor-icons/react'
import { OutputConfigModal } from './OutputConfigModal'
import { Button, Switch, useToast } from '../ui'
import { openStageRouteAndSync } from '../../outputs/syncOutputPayloads'
import { PRIMARY_STAGE_ROUTE_ID } from '../../../../shared/stageRoutes'
import type { NdiRuntimeStatus } from '../../../../shared/ndi'
import { isNdiStartAllowed, NDI_INTEGRATION_CAPABILITY } from '../../../../shared/ndi'
import { useCapabilityDecision } from '../../stores/entitlementStore'
import { CapabilityLockHint } from '../capabilities/CapabilityLockHint'
import { formatCapabilityLockMessage } from '../../../../shared/capabilities/enforce'

const ROLE_LABELS: Record<'audience' | 'stage' | 'stream', string> = {
  audience: 'Audience display',
  stage: 'Stage confidence',
  stream: 'Stream capture'
}

export const OutputManager: React.FC = () => {
  const { outputs, ndi, updateSettings } = useSettingsStore()
  const { toast } = useToast()
  const [expanded, setExpanded] = useState(false)
  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [editingProfileId, setEditingProfileId] = useState<'audience' | 'stage' | 'stream'>(
    'audience'
  )
  const [displays, setDisplays] = useState<
    { id: number; label: string; bounds: { width: number; height: number }; isPrimary: boolean }[]
  >([])
  const [ndiStatus, setNdiStatus] = useState<NdiRuntimeStatus | null>(null)
  const ndiCapability = useCapabilityDecision(NDI_INTEGRATION_CAPABILITY)
  const hasNdiCapability = ndiCapability.allowed

  React.useEffect(() => {
    window.api.display?.getScreens().then((res) => {
      if (res?.success && res?.data) {
        setDisplays(res.data)
      }
    })
    return window.api.display?.onDisplaysChanged?.((next) => setDisplays(next))
  }, [])

  React.useEffect(() => {
    void window.api.ndi?.getStatus().then((res) => {
      if (res?.success && res.data) setNdiStatus(res.data)
    })
    return window.api.ndi?.onChanged?.((status) => setNdiStatus(status))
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

  const enabledCount =
    [outputs?.audience, outputs?.stage, outputs?.stream].filter((p) => p?.enabled).length +
    (ndi?.enabled ? 1 : 0)

  const setNdiEnabled = async (enabled: boolean): Promise<void> => {
    if (enabled && !isNdiStartAllowed(hasNdiCapability)) {
      toast(
        formatCapabilityLockMessage(ndiCapability.explanation) || 'NDI requires integration.ndi',
        'warning'
      )
      return
    }
    await updateSettings({ ndi: { ...ndi, enabled } })
  }

  const setRoleEnabled = async (
    role: 'audience' | 'stage' | 'stream',
    enabled: boolean
  ): Promise<void> => {
    if (!outputs) return
    const profile = outputs[role]

    if (enabled) {
      if (role === 'audience') {
        if (profile.displayId === undefined) {
          toast(
            'Assign an Audience display first — VersAI will not pick a screen automatically.',
            'warning'
          )
          return
        }
        await updateSettings({
          outputs: {
            ...outputs,
            audience: { ...profile, enabled: true, displayId: profile.displayId }
          }
        })
        await window.api.audience.openWindow(profile.displayId)
        return
      }

      if (profile.displayId === undefined) {
        toast('Assign a display first', 'warning')
        return
      }

      await updateSettings({
        outputs: {
          ...outputs,
          [role]: { ...profile, enabled }
        }
      })

      if (role === 'stage') {
        const opened = await openStageRouteAndSync(PRIMARY_STAGE_ROUTE_ID, profile.displayId)
        if (!opened) {
          toast('Stage window could not be opened — check entitlements or try again.', 'warning')
          await updateSettings({
            outputs: {
              ...outputs,
              stage: { ...profile, enabled: false }
            }
          })
          return
        }
      } else {
        await window.api.stream?.openWindow(profile.displayId, {
          transparent: profile.backgroundMode === 'transparent'
        })
      }
    } else {
      await updateSettings({
        outputs: {
          ...outputs,
          [role]: { ...profile, enabled }
        }
      })
      if (role === 'audience') await window.api.audience.closeWindow()
      else if (role === 'stage') await window.api.stage?.closeRouteWindow(PRIMARY_STAGE_ROUTE_ID)
      else await window.api.stream?.closeWindow()
    }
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
              • {profile.backgroundMode}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2xs shrink-0">
          <Switch
            checked={isOn}
            onCheckedChange={(checked) => void setRoleEnabled(profile.id, checked)}
            aria-label={isOn ? `Turn off ${title}` : `Turn on ${title}`}
            title={isOn ? `Turn off ${title}` : `Turn on ${title}`}
            className="scale-75 origin-right"
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openConfig(profile.id)}
            className="h-auto p-xs text-text-muted hover:text-text-primary"
            title="Configure"
            aria-label={`Configure ${title}`}
          >
            <Gear size={12} weight="bold" />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full flex flex-col gap-xs mt-sm pt-sm border-t border-border-subtle shrink-0">
      <Button
        type="button"
        variant="ghost"
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center justify-between w-full h-auto p-0 text-left hover:bg-transparent"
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
      </Button>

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
          <div className="flex items-center justify-between bg-background-elevated/60 border border-border-subtle rounded-md p-xs hover:bg-background-elevated transition-colors gap-xs">
            <div className="flex items-center gap-xs min-w-0 flex-1">
              <div className="w-8 h-6 bg-background border border-border-subtle rounded flex items-center justify-center text-text-muted shrink-0">
                <Broadcast size={12} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold text-text-primary leading-none mb-[2px] truncate">
                  NDI network
                </span>
                <span className="text-[8px] text-text-muted leading-none truncate">
                  {ndi?.sourceName ?? 'VersAI Stream'} · {ndiStatus?.phase ?? '…'}
                  {ndiStatus?.phase === 'unavailable' ? ' · not on this platform' : ''}
                </span>
                <CapabilityLockHint
                  explanation={ndiCapability.explanation}
                  className="text-[8px] text-text-muted mt-[2px]"
                  id="output-manager-ndi-lock"
                />
              </div>
            </div>
            <div className="flex items-center gap-2xs shrink-0">
              <Switch
                checked={!!ndi?.enabled}
                disabled={!ndi?.enabled && !isNdiStartAllowed(hasNdiCapability)}
                onCheckedChange={(checked) => void setNdiEnabled(checked)}
                aria-label={ndi?.enabled ? 'Turn off NDI' : 'Turn on NDI'}
                aria-describedby={
                  !ndiCapability.explanation.available ? 'output-manager-ndi-lock' : undefined
                }
                title={
                  !ndi?.enabled && !isNdiStartAllowed(hasNdiCapability)
                    ? formatCapabilityLockMessage(ndiCapability.explanation) || 'NDI locked'
                    : ndi?.enabled
                      ? 'Turn off NDI'
                      : 'Turn on NDI'
                }
                className="scale-75 origin-right"
              />
            </div>
          </div>
        </div>
      )}

      {configModalOpen && (
        <OutputConfigModal profileId={editingProfileId} onClose={() => setConfigModalOpen(false)} />
      )}
    </div>
  )
}
