import { usePublicControls } from './publicControls'
import React, { useState } from 'react'
import { useSettingsStore } from '../../stores'
import { OutputProfile } from '../../../../shared/types'
import {
  Monitor,
  Gear,
  Megaphone,
  VideoCamera,
  Desktop,
  CaretDown,
  CaretRight,
  Broadcast
} from '@phosphor-icons/react'
import { OutputConfigModal } from './OutputConfigModal'
import { Button, Switch, useToast } from '../ui'
import { openStageRouteAndSync } from '../../outputs/syncOutputPayloads'
import {
  PRIMARY_STAGE_ROUTE_ID,
  getStageRoute,
  upsertStageRoute
} from '../../../../shared/stageRoutes'
import { getNdiAvailabilityGate, NDI_INTEGRATION_CAPABILITY } from '../../../../shared/ndi'
import { useNdiStatus } from '../../hooks/useNdiStatus'
import { useCapabilityDecision } from '../../stores/entitlementStore'
import { CapabilityLockHint } from '../capabilities/CapabilityLockHint'
import { formatCapabilityLockMessage } from '../../../../shared/capabilities/enforce'

const ROLE_LABELS: Record<'audience' | 'stage' | 'stream', string> = {
  audience: 'Audience display',
  stage: 'Stage confidence',
  stream: 'Stream capture'
}

export const OutputManager: React.FC = () => {
  const { outputs, stageRoutes, ndi, updateSettings } = useSettingsStore()
  const { toast } = useToast()
  const [expanded, setExpanded] = useState(false)
  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [editingProfileId, setEditingProfileId] = useState<'audience' | 'stage' | 'stream'>(
    'audience'
  )
  const [displays, setDisplays] = useState<
    { id: number; label: string; bounds: { width: number; height: number }; isPrimary: boolean }[]
  >([])
  const { status: ndiStatus } = useNdiStatus()
  const ndiCapability = useCapabilityDecision(NDI_INTEGRATION_CAPABILITY)
  const hasNdiCapability = ndiCapability.allowed
  const ndiGate = getNdiAvailabilityGate(hasNdiCapability, ndiStatus?.diagnostics)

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
      return role === 'stream' ? 'Operator capture window' : 'This screen (windowed)'
    }
    const d = displays.find((x) => x.id === displayId)
    if (!d) return `Display ${displayId}`
    return `${d.label} ${d.bounds.width}×${d.bounds.height}${d.isPrimary ? ' · Primary' : ''}`
  }

  const enabledCount =
    [outputs?.audience, outputs?.stage, outputs?.stream].filter((p) => p?.enabled).length +
    (ndi?.enabled ? 1 : 0)

  const setNdiEnabled = async (enabled: boolean): Promise<void> => {
    if (enabled && !ndiGate.allowed) {
      toast(
        ndiGate.message ||
          formatCapabilityLockMessage(ndiCapability.explanation) ||
          'NDI output is unavailable.',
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
        await updateSettings({
          outputs: {
            ...outputs,
            audience: { ...profile, enabled: true, displayId: profile.displayId }
          }
        })
        await window.api.audience.openWindow(profile.displayId)
        return
      }

      const primaryStageRoute =
        role === 'stage' ? getStageRoute(stageRoutes, PRIMARY_STAGE_ROUTE_ID) : undefined
      await updateSettings({
        outputs: {
          ...outputs,
          [role]: { ...profile, enabled }
        },
        ...(primaryStageRoute
          ? {
              stageRoutes: upsertStageRoute(stageRoutes, {
                ...primaryStageRoute,
                displayId: profile.displayId,
                enabled: true,
                ...(profile.displayId === undefined ? { bindingStatus: 'available' as const } : {})
              })
            }
          : {})
      })

      if (role === 'stage') {
        const opened = await openStageRouteAndSync(PRIMARY_STAGE_ROUTE_ID, profile.displayId)
        if (!opened) {
          toast('Stage window could not be opened — check entitlements or try again.', 'warning')
          await updateSettings({
            outputs: {
              ...outputs,
              stage: { ...profile, enabled: false }
            },
            ...(primaryStageRoute
              ? {
                  stageRoutes: upsertStageRoute(stageRoutes, {
                    ...primaryStageRoute,
                    displayId: profile.displayId,
                    enabled: false
                  })
                }
              : {})
          })
          return
        }
      } else {
        await window.api.stream?.openWindow(profile.displayId, {
          transparent: profile.backgroundMode === 'transparent'
        })
      }
    } else {
      const primaryStageRoute =
        role === 'stage' ? getStageRoute(stageRoutes, PRIMARY_STAGE_ROUTE_ID) : undefined
      await updateSettings({
        outputs: {
          ...outputs,
          [role]: { ...profile, enabled }
        },
        ...(primaryStageRoute
          ? {
              stageRoutes: upsertStageRoute(stageRoutes, {
                ...primaryStageRoute,
                enabled: false
              })
            }
          : {})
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
      <div className="flex items-center justify-between py-2 px-1 gap-xs">
        <div className="flex items-center gap-xs min-w-0 flex-1">
          <div className="w-6 h-6 flex items-center justify-center text-text-muted shrink-0">
            {icon}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-2xs font-semibold text-text-primary leading-tight truncate">
              {title}
            </span>
            <span className="text-2xs text-text-muted leading-tight truncate">
              {formatDisplay(profile.displayId, profile.id)} • {profile.backgroundMode}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2xs shrink-0">
          <Switch
            checked={isOn}
            onCheckedChange={(checked) => void setRoleEnabled(profile.id, checked)}
            aria-label={isOn ? `Turn off ${title}` : `Turn on ${title}`}
            title={isOn ? `Turn off ${title}` : `Turn on ${title}`}
            className="origin-right"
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
    <div className="w-full flex max-h-[58%] flex-col border-t border-border-subtle shrink-0">
      <Button
        type="button"
        variant="ghost"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        data-public-controls
        aria-controls="output-routing-drawer"
        className="flex items-center justify-between w-full h-8 shrink-0 px-3 text-left"
      >
        <span className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
          {expanded ? (
            <CaretDown size={10} weight="bold" aria-hidden="true" />
          ) : (
            <CaretRight size={10} weight="bold" aria-hidden="true" />
          )}
          Outputs
          <span className="font-normal text-text-secondary">({enabledCount} on)</span>
        </span>
      </Button>

      {expanded && (
        <div
          id="output-routing-drawer"
          className="min-h-0 overflow-y-auto divide-y divide-border-subtle px-2"
        >
          <div data-public-controls className="flex flex-wrap gap-xs py-xs">
            <Button
              size="xs"
              variant="ghost"
              onClick={() => usePublicControls.getState().open('camera')}
            >
              <VideoCamera size={14} />
              Camera
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => usePublicControls.getState().open('notices')}
            >
              <Megaphone size={14} />
              Notices
            </Button>
          </div>
          {outputs?.audience &&
            renderProfileRow(outputs.audience, <Monitor size={12} />, ROLE_LABELS.audience)}
          {outputs?.stage &&
            renderProfileRow(outputs.stage, <Desktop size={12} />, ROLE_LABELS.stage)}
          {outputs?.stream &&
            renderProfileRow(outputs.stream, <VideoCamera size={12} />, ROLE_LABELS.stream)}
          <div className="flex items-center justify-between py-2 px-1 gap-xs">
            <div className="flex items-center gap-xs min-w-0 flex-1">
              <div className="w-6 h-6 flex items-center justify-center text-text-muted shrink-0">
                <Broadcast size={12} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-2xs font-semibold text-text-primary leading-tight truncate">
                  NDI network
                </span>
                <span className="text-2xs text-text-muted leading-tight truncate">
                  {ndi?.sourceName ?? 'VersAI Stream'} · {ndiStatus?.phase ?? '…'}
                </span>
                {ndiGate.reason === 'platform_unsupported' ||
                ndiGate.reason === 'runtime_missing' ? (
                  <p id="output-manager-ndi-lock" className="text-2xs text-text-muted mt-[2px]">
                    {ndiGate.message}
                  </p>
                ) : (
                  <CapabilityLockHint
                    explanation={ndiCapability.explanation}
                    className="text-2xs text-text-muted mt-[2px]"
                    id="output-manager-ndi-lock"
                  />
                )}
              </div>
            </div>
            <div className="flex items-center gap-2xs shrink-0">
              <Switch
                checked={!!ndi?.enabled}
                disabled={!ndi?.enabled && !ndiGate.allowed}
                onCheckedChange={(checked) => void setNdiEnabled(checked)}
                aria-label={ndi?.enabled ? 'Turn off NDI' : 'Turn on NDI'}
                aria-describedby={!ndiGate.allowed ? 'output-manager-ndi-lock' : undefined}
                title={
                  !ndi?.enabled && !ndiGate.allowed
                    ? ndiGate.message ||
                      formatCapabilityLockMessage(ndiCapability.explanation) ||
                      'NDI unavailable'
                    : ndi?.enabled
                      ? 'Turn off NDI'
                      : 'Turn on NDI'
                }
                className="origin-right"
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
