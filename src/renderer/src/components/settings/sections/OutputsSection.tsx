import React, { useState } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  Input,
  useToast
} from '../../ui'
import { useSettingsStore } from '../../../stores'
import type { DisplayInfo, OutputProfile } from '../../../../../shared/types'
import {
  PRIMARY_STAGE_ROUTE_ID,
  canEnableAnotherRoute,
  getStageRoute,
  upsertStageRoute,
  type StageRoute
} from '../../../../../shared/stageRoutes'
import {
  NDI_INTEGRATION_CAPABILITY,
  isNdiStartAllowed,
  type NdiRuntimeStatus
} from '../../../../../shared/ndi'
import { syncLegacyStageOutput } from '../../../outputs/stageRouteSync'
import { openStageRouteAndSync } from '../../../outputs/syncOutputPayloads'
import { recordStageOperatorAction } from '../../../live/serviceEventInstrumentation'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../../../../shared/stageProfiles'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { Button } from '@/components/ui/Button'
import { DisplayTemplateEditor } from '../../displayTemplateEditor'
import { StageProfileEditor } from '../../stageProfileEditor'
import { useCapabilityDecision } from '../../../stores/entitlementStore'
import { CapabilityLockHint } from '../../capabilities/CapabilityLockHint'
import { formatCapabilityLockMessage } from '../../../../../shared/capabilities/enforce'

export interface OutputsSectionProps {
  matchingIds: Set<string> | null
  screens: DisplayInfo[]
}

const ROLE_DEFAULTS: Record<'audience' | 'stage' | 'stream', OutputProfile> = {
  audience: {
    id: 'audience',
    enabled: true,
    backgroundMode: 'theme',
    translationDisplay: 'primary'
  },
  stage: {
    id: 'stage',
    enabled: false,
    backgroundMode: 'black',
    translationDisplay: 'primary'
  },
  stream: {
    id: 'stream',
    enabled: false,
    backgroundMode: 'black',
    translationDisplay: 'primary'
  }
}

function currentOutputsMap(
  outputs:
    | {
        audience?: OutputProfile
        stage?: OutputProfile
        stream?: OutputProfile
      }
    | null
    | undefined
): Record<'audience' | 'stage' | 'stream', OutputProfile> {
  return {
    audience: outputs?.audience || ROLE_DEFAULTS.audience,
    stage: outputs?.stage || ROLE_DEFAULTS.stage,
    stream: outputs?.stream || ROLE_DEFAULTS.stream
  }
}

function unassignedLabel(roleId: 'audience' | 'stage' | 'stream'): string {
  if (roleId === 'stream') return 'Operator capture window'
  if (roleId === 'audience') return 'This screen (windowed)'
  return 'Not Assigned'
}

export const OutputsSection: React.FC<OutputsSectionProps> = ({ matchingIds, screens }) => {
  const { toast } = useToast()
  const { outputs, stageRoutes, stageProfiles, ndi, updateSettings } = useSettingsStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false)
  const [stageProfileEditorOpen, setStageProfileEditorOpen] = useState(false)
  const [messageDraft, setMessageDraft] = useState('')
  const [messageTargets, setMessageTargets] = useState<Set<string> | 'all'>('all')
  const [ndiStatus, setNdiStatus] = useState<NdiRuntimeStatus | null>(null)
  const [ndiNameDraft, setNdiNameDraft] = useState<string | null>(null)
  const multiRoute = useCapabilityDecision(STAGE_MULTI_PROFILE_CAPABILITY)
  const ndiCapability = useCapabilityDecision(NDI_INTEGRATION_CAPABILITY)
  const hasMultiRouteCapability = multiRoute.allowed
  const hasNdiCapability = ndiCapability.allowed
  const ndiNameValue = ndiNameDraft ?? ndi?.sourceName ?? ''

  React.useEffect(() => {
    void window.api.ndi?.getStatus().then((res) => {
      if (res?.success && res.data) setNdiStatus(res.data)
    })
    return window.api.ndi?.onChanged?.((status) => setNdiStatus(status))
  }, [])

  const toggleMessageTarget = (profileId: string): void => {
    if (messageTargets === 'all') {
      setMessageTargets(new Set([profileId]))
      return
    }
    const next = new Set(messageTargets)
    if (next.has(profileId)) next.delete(profileId)
    else next.add(profileId)
    setMessageTargets(next)
  }

  const applyStageRouteUpdate = async (route: StageRoute, reopen?: boolean): Promise<void> => {
    if (route.enabled && route.displayId !== undefined && reopen) {
      const opened = await openStageRouteAndSync(route.id, route.displayId)
      if (!opened) {
        toast(
          formatCapabilityLockMessage(multiRoute.explanation) ||
            'Stage route could not be opened — check entitlements.',
          'warning'
        )
        return
      }
    } else if (!route.enabled) {
      if (route.id === PRIMARY_STAGE_ROUTE_ID) void window.api.stage?.closeWindow()
      else void window.api.stage?.closeRouteWindow(route.id)
    }
    const nextRoutes = upsertStageRoute(stageRoutes, route)
    const nextOutputs = syncLegacyStageOutput(nextRoutes, currentOutputsMap(outputs))
    await updateSettings({ stageRoutes: nextRoutes, outputs: nextOutputs })
  }

  const applyRouteDisplay = (routeId: string, nextId: number | undefined): void => {
    const route = getStageRoute(stageRoutes, routeId)
    if (!route) return
    if (nextId !== undefined) {
      const conflictRoute = stageRoutes.routes.find(
        (r) => r.id !== routeId && r.displayId === nextId
      )
      if (conflictRoute) {
        toast(`That display is already assigned to ${conflictRoute.name}`, 'warning')
        return
      }
      const conflictOutput = (['audience', 'stream'] as const).find(
        (role) => outputs?.[role]?.displayId === nextId
      )
      if (conflictOutput) {
        toast(`That display is already assigned to ${conflictOutput}`, 'warning')
        return
      }
    }
    const updated: StageRoute = {
      ...route,
      displayId: nextId,
      enabled: nextId === undefined ? false : route.enabled
    }
    if (nextId === undefined && route.enabled) {
      if (route.id === PRIMARY_STAGE_ROUTE_ID) void window.api.stage?.closeWindow()
      else void window.api.stage?.closeRouteWindow(route.id)
    }
    recordStageOperatorAction(
      'stage-route',
      `reassign:${route.id}:${route.displayId ?? 'none'}->${nextId ?? 'none'}`
    )
    void applyStageRouteUpdate(updated, true)
  }

  const toggleRouteEnabled = (routeId: string, enabled: boolean): void => {
    const route = getStageRoute(stageRoutes, routeId)
    if (!route) return
    if (enabled && route.displayId === undefined) {
      toast('Assign a display before enabling this Stage route', 'warning')
      return
    }
    if (enabled && !canEnableAnotherRoute(stageRoutes, hasMultiRouteCapability)) {
      toast(
        formatCapabilityLockMessage(multiRoute.explanation) ||
          'Core Free allows one enabled Stage route.',
        'warning'
      )
      return
    }
    void applyStageRouteUpdate({ ...route, enabled }, true)
  }

  const addStageRoute = (): void => {
    if (!hasMultiRouteCapability && stageRoutes.routes.length >= 1) {
      toast(
        formatCapabilityLockMessage(multiRoute.explanation) ||
          'Additional Stage routes require outputs.stage.multiProfile entitlement.',
        'warning'
      )
      return
    }
    const suffix = stageRoutes.routes.length + 1
    const route: StageRoute = {
      id: `route:aux-${suffix}`,
      name: `Stage ${suffix}`,
      profileId: stageProfiles.activeProfileId,
      enabled: false,
      bindingStatus: 'available'
    }
    void updateSettings({ stageRoutes: upsertStageRoute(stageRoutes, route) })
  }

  const applyDisplayAssignment = (
    roleId: 'audience' | 'stage' | 'stream',
    nextId: number | undefined,
    opts?: { reopenAudienceOnEnable?: boolean; reopenAllOnEnable?: boolean }
  ): void => {
    const current = currentOutputsMap(outputs)
    if (nextId !== undefined) {
      const conflict = (['audience', 'stage', 'stream'] as const).find(
        (r) => r !== roleId && current[r].displayId === nextId
      )
      if (conflict) {
        toast(`That display is already assigned to ${conflict}`, 'warning')
        return
      }
    }
    const updated: OutputProfile = {
      ...current[roleId],
      displayId: nextId
    }
    if (roleId === 'stage') {
      const primary = getStageRoute(stageRoutes, PRIMARY_STAGE_ROUTE_ID)
      if (primary) {
        if (nextId === undefined && primary.enabled) {
          void window.api.stage?.closeWindow()
        }
        void applyStageRouteUpdate(
          {
            ...primary,
            displayId: nextId,
            enabled: nextId === undefined ? false : primary.enabled
          },
          opts?.reopenAllOnEnable
        )
        return
      }
    }
    if (roleId === 'stage' && nextId === undefined && updated.enabled) {
      updated.enabled = false
      void window.api.stage?.closeWindow()
    }
    void updateSettings({
      outputs: {
        ...current,
        [roleId]: updated
      }
    })
    if (updated.enabled) {
      if (opts?.reopenAllOnEnable) {
        if (roleId === 'audience') {
          void window.api.audience.openWindow(nextId)
        } else if (roleId === 'stage' && nextId !== undefined) {
          void window.api.stage?.openWindow(nextId)
        } else if (roleId === 'stream') {
          void window.api.stream?.openWindow(nextId, {
            transparent: updated.backgroundMode === 'transparent'
          })
        }
      } else if (opts?.reopenAudienceOnEnable && roleId === 'audience') {
        void window.api.audience.openWindow(nextId)
      }
    }
  }

  return (
    <SettingsSectionChrome
      title="Outputs & Displays"
      description="Assign physical displays and manage audience, stage, and stream capture windows. Stream capture supports OBS / chroma (transparent) backgrounds."
    >
      <SettingsRow id="display-routing" visible={show('display-routing')}>
        <label className="text-xs font-semibold text-text-secondary">Display Routing</label>
        <p className="text-[10px] text-text-muted mb-2xs">
          Assign physical displays to each output. Enable outputs from the Outputs panel — Go Live
          never opens windows. Enabled windows reopen after the workspace is ready, not during cold
          start.
        </p>
        {(
          [
            { id: 'audience' as const, label: 'Audience display' },
            { id: 'stage' as const, label: 'Stage confidence' },
            { id: 'stream' as const, label: 'Stream capture' }
          ] as const
        ).map((role) => (
          <div
            key={role.id}
            className="flex items-center justify-between bg-background-field p-2xs rounded-md border border-border-subtle"
          >
            <span className="text-xs text-text-primary">{role.label}</span>
            <Select
              value={String(outputs?.[role.id]?.displayId || 0)}
              onValueChange={(value) => {
                const val = parseInt(value, 10)
                const nextId = val === 0 ? undefined : val
                applyDisplayAssignment(role.id, nextId, { reopenAllOnEnable: true })
              }}
            >
              <SelectTrigger className="w-[220px] h-8 text-xs" aria-label={`${role.label} display`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">{unassignedLabel(role.id)}</SelectItem>
                {screens.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {s.label} ({s.bounds.width}×{s.bounds.height}){s.isPrimary ? ' (Primary)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </SettingsRow>

      <SettingsRow id="outputs-displays" visible={show('outputs-displays')}>
        <span className="text-xs font-semibold text-text-secondary">Outputs & Displays</span>
        <p className="text-[10px] text-text-muted">
          Same assignments as Display Routing above. Audience/Stage require a display before enable;
          Stream can use an operator capture window (OBS / chroma green-screen friendly when
          transparent).
        </p>
        <div className="flex flex-col gap-sm mt-2xs bg-background-field border border-border-subtle rounded-md p-sm">
          {(
            [
              { id: 'audience' as const, label: 'Audience display' },
              { id: 'stage' as const, label: 'Stage confidence' },
              { id: 'stream' as const, label: 'Stream capture' }
            ] as const
          ).map((outputType) => (
            <div key={outputType.id} className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-text-secondary">
                {outputType.label}
                {outputs?.[outputType.id]?.enabled ? ' · On' : ' · Off'}
              </label>
              <Select
                value={
                  outputs?.[outputType.id]?.displayId !== undefined
                    ? String(outputs[outputType.id]?.displayId)
                    : 'unassigned'
                }
                onValueChange={(value) => {
                  const nextId = value === 'unassigned' ? undefined : Number(value)
                  applyDisplayAssignment(outputType.id, nextId, { reopenAudienceOnEnable: true })
                }}
              >
                <SelectTrigger
                  className="h-8 text-xs"
                  aria-label={`${outputType.label} assignment`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">{unassignedLabel(outputType.id)}</SelectItem>
                  {screens.map((screen) => (
                    <SelectItem key={screen.id} value={String(screen.id)}>
                      {screen.label} ({screen.bounds.width}×{screen.bounds.height})
                      {screen.isPrimary ? ' (Primary)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      </SettingsRow>

      <SettingsRow id="display-templates" visible={show('display-templates')}>
        <span className="text-xs font-semibold text-text-secondary">Display templates</span>
        <p className="text-[10px] text-text-muted">
          Author region layouts for scripture, songs, captions, and overlays. Core Free — no paid
          gate.
        </p>
        <Button
          type="button"
          size="sm"
          className="mt-2xs h-8 text-xs"
          data-testid="open-display-template-editor"
          data-capability-gate="none"
          onClick={() => setTemplateEditorOpen(true)}
        >
          Open display template editor
        </Button>
        <DisplayTemplateEditor
          isOpen={templateEditorOpen}
          onClose={() => setTemplateEditorOpen(false)}
        />
      </SettingsRow>

      <SettingsRow id="stage-routes" visible={show('stage-routes')}>
        <span className="text-xs font-semibold text-text-secondary">Stage routes</span>
        <p className="text-[10px] text-text-muted">
          Each route binds one Stage profile to one display. Disconnect retains the binding;
          reconnect restores the last Live snapshot without Preview bleed.
        </p>
        <div className="flex flex-col gap-sm mt-2xs">
          {stageRoutes.routes.map((route) => (
            <div
              key={route.id}
              className="bg-background-field border border-border-subtle rounded-md p-sm flex flex-col gap-2xs"
            >
              <div className="flex items-center justify-between gap-sm">
                <span className="text-xs font-medium text-text-primary">
                  {route.name}
                  {route.enabled ? ' · On' : ' · Off'}
                  {route.bindingStatus === 'disconnected' ? ' · Display unavailable' : ''}
                </span>
                <label className="flex items-center gap-xs text-[10px] text-text-secondary">
                  <Switch
                    checked={route.enabled}
                    onCheckedChange={(checked) => toggleRouteEnabled(route.id, checked)}
                    aria-label={`Enable ${route.name}`}
                  />
                  Enabled
                </label>
              </div>
              <Select
                value={route.displayId !== undefined ? String(route.displayId) : 'unassigned'}
                onValueChange={(value) => {
                  const nextId = value === 'unassigned' ? undefined : Number(value)
                  applyRouteDisplay(route.id, nextId)
                }}
              >
                <SelectTrigger className="h-8 text-xs" aria-label={`${route.name} display`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Not assigned</SelectItem>
                  {screens.map((screen) => (
                    <SelectItem key={screen.id} value={String(screen.id)}>
                      {screen.label} ({screen.bounds.width}×{screen.bounds.height})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={route.profileId}
                onValueChange={(profileId) => {
                  void applyStageRouteUpdate({ ...route, profileId })
                }}
              >
                <SelectTrigger className="h-8 text-xs" aria-label={`${route.name} profile`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {stageProfiles.profiles.map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs self-start"
            data-capability-gate={STAGE_MULTI_PROFILE_CAPABILITY}
            disabled={!hasMultiRouteCapability && stageRoutes.routes.length >= 1}
            aria-describedby={
              !hasMultiRouteCapability && stageRoutes.routes.length >= 1
                ? 'outputs-stage-multi-lock'
                : undefined
            }
            onClick={addStageRoute}
          >
            Add Stage route
          </Button>
          {!hasMultiRouteCapability && stageRoutes.routes.length >= 1 ? (
            <CapabilityLockHint
              id="outputs-stage-multi-lock"
              explanation={multiRoute.explanation}
              className="text-[10px] text-text-muted"
            />
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="stage-messages" visible={show('stage-messages')}>
        <span className="text-xs font-semibold text-text-secondary">Stage operator messages</span>
        <p className="text-[10px] text-text-muted">
          Temporary messages target Stage profiles. They clear on expiry or when replaced.
        </p>
        <div className="flex flex-col gap-2xs mt-2xs">
          <Textarea
            className="min-h-[64px] text-xs"
            value={messageDraft}
            onChange={(e) => setMessageDraft(e.target.value)}
            placeholder="Message for Stage displays…"
          />
          <div className="flex flex-col gap-2xs">
            <label className="flex items-center gap-xs text-[10px] text-text-secondary">
              <Switch
                checked={messageTargets === 'all'}
                onCheckedChange={(checked) => {
                  setMessageTargets(checked ? 'all' : new Set())
                }}
                aria-label="Target all Stage profiles"
              />
              All Stage profiles
            </label>
            {messageTargets !== 'all' &&
              stageProfiles.profiles.map((profile) => (
                <label
                  key={profile.id}
                  className="flex items-center gap-xs text-[10px] text-text-secondary"
                >
                  <Switch
                    checked={messageTargets.has(profile.id)}
                    onCheckedChange={() => toggleMessageTarget(profile.id)}
                    aria-label={`Target ${profile.name}`}
                  />
                  {profile.name}
                </label>
              ))}
          </div>
          <div className="flex gap-xs">
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                const text = messageDraft.trim()
                if (!text) return
                const targetProfileIds =
                  messageTargets === 'all' ? ('all' as const) : Array.from(messageTargets)
                if (targetProfileIds !== 'all' && targetProfileIds.length === 0) {
                  toast('Select at least one Stage profile', 'warning')
                  return
                }
                void window.api.stageRuntime?.applyMessage({
                  type: 'post',
                  text,
                  targetProfileIds,
                  expiresInSec: 120
                })
                const targetLabel = targetProfileIds === 'all' ? 'all' : targetProfileIds.join(',')
                recordStageOperatorAction(
                  'stage-message',
                  `post:${targetLabel}:${text.slice(0, 80)}`
                )
                setMessageDraft('')
                toast('Stage message posted', 'success')
              }}
            >
              Post message
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => {
                void window.api.stageRuntime?.applyMessage({ type: 'clear' })
                recordStageOperatorAction('stage-message', 'clear')
                toast('Stage messages cleared', 'success')
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      </SettingsRow>

      <SettingsRow id="stage-profiles" visible={show('stage-profiles')}>
        <span className="text-xs font-semibold text-text-secondary">Stage profiles</span>
        <p className="text-[10px] text-text-muted">
          Semantic Stage widgets (current/next, notes, clocks, messages) independent of Audience
          templates. One active profile is Core Free; multi-active uses outputs.stage.multiProfile.
        </p>
        <Button
          type="button"
          size="sm"
          className="mt-2xs h-8 text-xs"
          data-testid="open-stage-profile-editor"
          data-capability-gate="none"
          onClick={() => setStageProfileEditorOpen(true)}
        >
          Open Stage profile editor
        </Button>
        <StageProfileEditor
          isOpen={stageProfileEditorOpen}
          onClose={() => setStageProfileEditorOpen(false)}
        />
      </SettingsRow>

      <SettingsRow id="ndi-output" visible={show('ndi-output')}>
        <span className="text-xs font-semibold text-text-secondary">NDI network output</span>
        <p className="text-[10px] text-text-muted">
          Sends the Stream compositor as a discoverable NDI High Bandwidth SDR source (linux/x64).
          The Stream capture window stays separate and is never labelled NDI. Capability key:{' '}
          {NDI_INTEGRATION_CAPABILITY}.
        </p>
        <div className="mt-2xs flex flex-col gap-2xs">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-[10px] text-text-secondary">Enable NDI send</span>
            <Switch
              checked={!!ndi?.enabled}
              disabled={!ndi?.enabled && !isNdiStartAllowed(hasNdiCapability)}
              aria-describedby={
                !ndiCapability.explanation.available ? 'outputs-ndi-lock' : undefined
              }
              onCheckedChange={(enabled) => {
                if (enabled && !isNdiStartAllowed(hasNdiCapability)) {
                  toast(
                    formatCapabilityLockMessage(ndiCapability.explanation) ||
                      'NDI requires integration.ndi',
                    'warning'
                  )
                  return
                }
                void updateSettings({ ndi: { ...ndi, enabled } })
              }}
              aria-label="Enable NDI network output"
            />
          </div>
          <CapabilityLockHint id="outputs-ndi-lock" explanation={ndiCapability.explanation} />
          <label className="flex flex-col gap-2xs text-[10px] text-text-muted">
            Source name
            <Input
              className="h-8 text-xs"
              value={ndiNameValue}
              onChange={(e) => setNdiNameDraft(e.target.value)}
              onBlur={() => {
                const next = (ndiNameDraft ?? ndi?.sourceName ?? '').trim()
                setNdiNameDraft(null)
                if (next !== (ndi?.sourceName ?? '')) {
                  void updateSettings({ ndi: { ...ndi, sourceName: next } })
                }
              }}
              maxLength={64}
            />
          </label>
          <p className="text-[10px] text-text-muted">
            Colour range: full (HB SDR BGRA). Resolution follows the Stream capture window
            (1920×1080).
          </p>
          <div className="flex flex-wrap gap-sm">
            <label className="flex flex-col gap-2xs text-[10px] text-text-muted">
              Frame rate
              <Select
                value={String(ndi?.fps ?? 30)}
                onValueChange={(v) => void updateSettings({ ndi: { ...ndi, fps: Number(v) } })}
              >
                <SelectTrigger className="h-8 w-28 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 fps</SelectItem>
                  <SelectItem value="60">60 fps</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-2xs text-[10px] text-text-muted">
              Audio
              <Select
                value={ndi?.audioSource ?? 'silence'}
                onValueChange={(v) =>
                  void updateSettings({
                    ndi: { ...ndi, audioSource: v === 'program' ? 'program' : 'silence' }
                  })
                }
              >
                <SelectTrigger className="h-8 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="silence">Silence clock</SelectItem>
                  <SelectItem value="program">Program (live capture)</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <div className="flex items-center gap-2xs self-end pb-1">
              <Switch
                checked={ndi?.transparent !== false}
                onCheckedChange={(transparent) =>
                  void updateSettings({ ndi: { ...ndi, transparent } })
                }
                aria-label="Transparent NDI alpha"
              />
              <span className="text-[10px] text-text-muted">Transparent</span>
            </div>
          </div>
          <p className="text-[10px] text-text-muted" data-testid="ndi-status-line">
            Status:{' '}
            <span className="text-text-secondary font-semibold">{ndiStatus?.phase ?? '…'}</span>
            {ndiStatus?.detail ? ` — ${ndiStatus.detail}` : ''}
            {ndiStatus?.diagnostics
              ? ` · frames ${ndiStatus.diagnostics.framesAccepted} · dropped ${ndiStatus.diagnostics.framesDropped}`
              : ''}
          </p>
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
