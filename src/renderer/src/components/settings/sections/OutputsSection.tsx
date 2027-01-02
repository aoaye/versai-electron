import React, { useState } from 'react'
import { Broadcast, Desktop, Monitor, VideoCamera } from '@phosphor-icons/react'
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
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
  OUTPUT_ASPECT_RATIO_PRESETS,
  isOutputAspectRatioPreset,
  parseOutputAspectRatio,
  resolveOutputAspectRatio
} from '../../../../../shared/outputAspectRatio'
import { PRESENTATION_FONT_OPTIONS, type PresentationFontId } from '../../../utils/outputBranding'
import { NDI_INTEGRATION_CAPABILITY, isNdiStartAllowed } from '../../../../../shared/ndi'
import { useNdiStatus } from '../../../hooks/useNdiStatus'
import { syncLegacyStageOutput } from '../../../outputs/stageRouteSync'
import { openStageRouteAndSync } from '../../../outputs/syncOutputPayloads'
import { recordStageOperatorAction } from '../../../live/serviceEventInstrumentation'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../../../../shared/stageProfiles'
import {
  SettingsSegmentedField,
  SettingsSectionChrome,
  SettingsGroup,
  SettingsRow,
  SettingsFieldLabel
} from './SettingsSectionChrome'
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
  const {
    outputs,
    stageRoutes,
    stageProfiles,
    ndi,
    defaultPresentationFont,
    outputAspectRatio,
    updateSettings
  } = useSettingsStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false)
  const [stageProfileEditorOpen, setStageProfileEditorOpen] = useState(false)
  const resolvedRatio = resolveOutputAspectRatio(outputAspectRatio)
  const [aspectDraft, setAspectDraft] = useState<{
    canonical: string
    open: boolean
    width: string
    height: string
    error: string | null
  } | null>(null)
  const activeAspectDraft =
    aspectDraft && aspectDraft.canonical === resolvedRatio.canonical ? aspectDraft : null
  const activeAspectMode =
    activeAspectDraft?.open || !isOutputAspectRatioPreset(resolvedRatio.canonical)
      ? 'custom'
      : resolvedRatio.canonical
  const customWidth = activeAspectDraft?.width ?? String(resolvedRatio.width)
  const customHeight = activeAspectDraft?.height ?? String(resolvedRatio.height)
  const customRatioError = activeAspectDraft?.error ?? null
  const { status: ndiStatus } = useNdiStatus()
  const [ndiNameDraft, setNdiNameDraft] = useState<string | null>(null)
  const multiRoute = useCapabilityDecision(STAGE_MULTI_PROFILE_CAPABILITY)
  const ndiCapability = useCapabilityDecision(NDI_INTEGRATION_CAPABILITY)
  const hasMultiRouteCapability = multiRoute.allowed
  const hasNdiCapability = ndiCapability.allowed
  const ndiNameValue = ndiNameDraft ?? ndi?.sourceName ?? ''

  const updateCustomAspectDraft = (patch: { width?: string; height?: string }): void => {
    setAspectDraft({
      canonical: resolvedRatio.canonical,
      open: true,
      width: patch.width ?? customWidth,
      height: patch.height ?? customHeight,
      error: null
    })
  }

  const handleAspectPresetChange = (value: string): void => {
    if (value === 'custom') {
      setAspectDraft({
        canonical: resolvedRatio.canonical,
        open: true,
        width: String(resolvedRatio.width),
        height: String(resolvedRatio.height),
        error: null
      })
      return
    }
    setAspectDraft(null)
    void updateSettings({ outputAspectRatio: value })
  }

  const handleApplyCustomRatio = (): void => {
    const parsed = parseOutputAspectRatio(`${customWidth.trim()}:${customHeight.trim()}`)
    if (!parsed) {
      setAspectDraft({
        canonical: resolvedRatio.canonical,
        open: true,
        width: customWidth,
        height: customHeight,
        error: 'Enter values of 1 or more with an aspect ratio between 1:4 and 6:1.'
      })
      return
    }
    setAspectDraft(
      isOutputAspectRatioPreset(parsed.canonical)
        ? null
        : {
            canonical: parsed.canonical,
            open: true,
            width: String(parsed.width),
            height: String(parsed.height),
            error: null
          }
    )
    void updateSettings({ outputAspectRatio: parsed.canonical })
  }

  const applyStageRouteUpdate = async (route: StageRoute, reopen?: boolean): Promise<void> => {
    const nextRoutes = upsertStageRoute(stageRoutes, route)
    const nextOutputs = syncLegacyStageOutput(nextRoutes, currentOutputsMap(outputs))
    await updateSettings({ stageRoutes: nextRoutes, outputs: nextOutputs })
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
      void window.api.stage?.closeRouteWindow(route.id)
    }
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
      void window.api.stage?.closeRouteWindow(route.id)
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
          'Additional Stage routes require a Stage multi-profile plan.',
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
    let reassignedFrom: 'audience' | 'stage' | 'stream' | null = null
    let reassignedAuxRoute: StageRoute | null = null
    if (nextId !== undefined) {
      const conflict = (['audience', 'stage', 'stream'] as const).find(
        (r) => r !== roleId && current[r].displayId === nextId
      )
      if (conflict) {
        const conflictActive =
          conflict === 'stage'
            ? Boolean(
                getStageRoute(stageRoutes, PRIMARY_STAGE_ROUTE_ID)?.enabled ??
                current[conflict].enabled
              )
            : Boolean(current[conflict].enabled)
        if (conflictActive) {
          toast(
            `That display is currently active on ${conflict}. Stop ${conflict} first.`,
            'warning'
          )
          return
        }
        reassignedFrom = conflict
      }
      const auxConflict = stageRoutes.routes.find(
        (r) => r.id !== PRIMARY_STAGE_ROUTE_ID && r.displayId === nextId
      )
      if (auxConflict) {
        if (auxConflict.enabled) {
          toast(
            `That display is currently active on ${auxConflict.name}. Stop ${auxConflict.name} first.`,
            'warning'
          )
          return
        }
        reassignedAuxRoute = auxConflict
      }
    }
    const nextOutputs = {
      ...current,
      ...(reassignedFrom
        ? { [reassignedFrom]: { ...current[reassignedFrom], displayId: undefined } }
        : {}),
      [roleId]: {
        ...current[roleId],
        displayId: nextId
      }
    }
    let nextRoutes = stageRoutes
    if (reassignedAuxRoute) {
      nextRoutes = upsertStageRoute(nextRoutes, {
        ...reassignedAuxRoute,
        displayId: undefined,
        enabled: false
      })
    }
    if (reassignedFrom === 'stage') {
      const primaryConflict = getStageRoute(nextRoutes, PRIMARY_STAGE_ROUTE_ID)
      if (primaryConflict) {
        nextRoutes = upsertStageRoute(nextRoutes, {
          ...primaryConflict,
          displayId: undefined,
          enabled: false
        })
      }
    }
    const updated: OutputProfile = nextOutputs[roleId]
    if (roleId === 'stage') {
      const primary = getStageRoute(nextRoutes, PRIMARY_STAGE_ROUTE_ID)
      if (primary) {
        if (nextId === undefined && primary.enabled) {
          void window.api.stage?.closeRouteWindow(primary.id)
        }
        const nextPrimary: StageRoute = {
          ...primary,
          displayId: nextId,
          enabled: nextId === undefined ? false : primary.enabled
        }
        nextRoutes = upsertStageRoute(nextRoutes, nextPrimary)
        const syncedOutputs = syncLegacyStageOutput(nextRoutes, nextOutputs)
        void (async () => {
          await updateSettings({
            stageRoutes: nextRoutes,
            outputs: syncedOutputs
          })
          if (reassignedFrom) {
            toast(`Moved display from stopped ${reassignedFrom} to stage`, 'info')
          } else if (reassignedAuxRoute) {
            toast(`Moved display from stopped ${reassignedAuxRoute.name} to stage`, 'info')
          }
          if (
            opts?.reopenAllOnEnable &&
            nextPrimary.enabled &&
            nextPrimary.displayId !== undefined
          ) {
            const opened = await openStageRouteAndSync(nextPrimary.id, nextPrimary.displayId)
            if (!opened) {
              toast(
                formatCapabilityLockMessage(multiRoute.explanation) ||
                  'Stage route could not be opened — check entitlements.',
                'warning'
              )
            }
          }
        })()
        return
      }
    }
    if (roleId === 'stage' && nextId === undefined && updated.enabled) {
      updated.enabled = false
      void window.api.stage?.closeRouteWindow(PRIMARY_STAGE_ROUTE_ID)
    }
    void updateSettings({
      outputs: nextOutputs,
      ...(nextRoutes !== stageRoutes ? { stageRoutes: nextRoutes } : {})
    })
    if (reassignedFrom) {
      toast(`Moved display from stopped ${reassignedFrom} to ${roleId}`, 'info')
    } else if (reassignedAuxRoute) {
      toast(`Moved display from stopped ${reassignedAuxRoute.name} to ${roleId}`, 'info')
    }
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
      description="Configure output aspect ratio, physical display routing, display templates, and stage routes."
    >
      <SettingsGroup
        visible={
          show('outputs-displays') ||
          show('output-aspect-ratio') ||
          show('display-templates') ||
          show('default-presentation-font')
        }
      >
        <SettingsRow id="outputs-displays" visible={show('outputs-displays')}>
          <SettingsFieldLabel
            label="Display Routing"
            tooltip="Assign physical displays to Audience, Stage, and Stream. Audience/Stage require an external display to go live; Stream can capture into a local window."
          />
          <div className="flex flex-col gap-2xs mt-2xs">
            {(
              [
                {
                  id: 'audience' as const,
                  label: 'Audience display',
                  icon: <Monitor size={12} />
                },
                {
                  id: 'stage' as const,
                  label: 'Stage confidence',
                  icon: <Desktop size={12} />
                },
                {
                  id: 'stream' as const,
                  label: 'Stream capture',
                  icon: <VideoCamera size={12} />
                }
              ] as const
            ).map((outputType) => {
              const profile = outputs?.[outputType.id]
              const isOn = Boolean(profile?.enabled)
              return (
                <div
                  key={outputType.id}
                  className="flex flex-wrap items-center justify-between gap-xs bg-background-elevated/60 border border-border-subtle rounded-md p-xs hover:bg-background-elevated transition-colors"
                >
                  <div className="flex items-center gap-xs min-w-0">
                    <div className="w-8 h-6 bg-background border border-border-subtle rounded flex items-center justify-center text-text-muted shrink-0">
                      {outputType.icon}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-2xs font-bold text-text-primary leading-tight">
                        {outputType.label}
                      </span>
                      <span className="text-2xs text-text-muted leading-tight">
                        {isOn ? 'Active' : 'Off'}
                        {profile?.backgroundMode ? ` · ${profile.backgroundMode}` : ''}
                      </span>
                    </div>
                  </div>
                  <Select
                    value={profile?.lyricLanguage ?? 'original'}
                    onValueChange={(value) =>
                      void updateSettings({
                        outputs: {
                          ...ROLE_DEFAULTS,
                          ...outputs,
                          [outputType.id]: {
                            ...ROLE_DEFAULTS[outputType.id],
                            ...profile,
                            lyricLanguage: value
                          }
                        }
                      })
                    }
                  >
                    <SelectTrigger
                      aria-label={outputType.label + ' song language'}
                      className="w-48"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="original">Original lyrics</SelectItem>
                      <SelectItem value="translation">Translation</SelectItem>
                      <SelectItem value="transliteration">Transliteration</SelectItem>
                      <SelectItem value="bilingual">Original + translation</SelectItem>
                      <SelectItem value="phonetic">Original + phonetic</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={String(profile?.maxLinesPerSlide ?? 'full')}
                    onValueChange={(value) =>
                      void updateSettings({
                        outputs: {
                          ...ROLE_DEFAULTS,
                          ...outputs,
                          [outputType.id]: {
                            ...ROLE_DEFAULTS[outputType.id],
                            ...profile,
                            maxLinesPerSlide: value === 'full' ? undefined : Number(value)
                          }
                        }
                      })
                    }
                  >
                    <SelectTrigger
                      aria-label={outputType.label + ' lyric lines per slide'}
                      className="w-32"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="full">Full lyrics</SelectItem>
                      {[2, 3, 4, 6].map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n} lyric lines
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={
                      profile?.displayId !== undefined ? String(profile.displayId) : 'unassigned'
                    }
                    onValueChange={(value) => {
                      const nextId = value === 'unassigned' ? undefined : Number(value)
                      applyDisplayAssignment(outputType.id, nextId, { reopenAllOnEnable: true })
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      className="w-full sm:w-56"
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
              )
            })}
          </div>
        </SettingsRow>

        <SettingsRow id="output-aspect-ratio" visible={show('output-aspect-ratio')}>
          <SettingsSegmentedField
            label="Output Aspect Ratio"
            tooltip="Matches Preview, Live monitors, and Church Logo preview to your projector or LED wall aspect ratio."
            aria-label="Output aspect ratio"
            value={activeAspectMode}
            onChange={handleAspectPresetChange}
            items={[
              ...OUTPUT_ASPECT_RATIO_PRESETS.map((preset) => ({ id: preset, label: preset })),
              { id: 'custom', label: 'Custom' }
            ]}
          />
          {activeAspectMode === 'custom' ? (
            <div className="flex flex-col gap-2xs">
              <div className="flex items-center gap-xs flex-wrap">
                <Input
                  aria-label="Custom aspect width"
                  inputSize="sm"
                  type="number"
                  min={1}
                  max={10000}
                  step="any"
                  value={customWidth}
                  onChange={(e) => updateCustomAspectDraft({ width: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleApplyCustomRatio()
                    }
                  }}
                  className="w-20"
                />
                <span className="text-xs font-semibold text-text-muted">:</span>
                <Input
                  aria-label="Custom aspect height"
                  inputSize="sm"
                  type="number"
                  min={1}
                  max={10000}
                  step="any"
                  value={customHeight}
                  onChange={(e) => updateCustomAspectDraft({ height: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleApplyCustomRatio()
                    }
                  }}
                  className="w-20"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleApplyCustomRatio}
                >
                  Apply
                </Button>
                <span className="text-2xs text-text-muted">Active: {resolvedRatio.canonical}</span>
              </div>
              {customRatioError ? (
                <p className="text-2xs text-status-danger" role="alert">
                  {customRatioError}
                </p>
              ) : null}
            </div>
          ) : null}
        </SettingsRow>

        <SettingsRow id="display-templates" visible={show('display-templates')}>
          <SettingsFieldLabel
            label="Display templates"
            tooltip="Customize region layouts for scripture, songs, captions, and overlays."
          />
          <Button
            type="button"
            size="sm"
            className="mt-2xs h-8 text-xs self-start"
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

        <SettingsRow id="default-presentation-font" visible={show('default-presentation-font')}>
          <SettingsSegmentedField
            label="Default Presentation Font"
            tooltip="Fallback font for song and slide text when a Display Template does not specify one."
            aria-label="Default presentation font"
            value={defaultPresentationFont}
            onChange={(value) =>
              updateSettings({ defaultPresentationFont: value as PresentationFontId })
            }
            items={PRESENTATION_FONT_OPTIONS.map((f) => ({ id: f.id, label: f.label }))}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup visible={show('stage-routes') || show('stage-profiles')}>
        <SettingsRow id="stage-routes" visible={show('stage-routes')}>
          <SettingsFieldLabel
            label="Stage routes"
            tooltip="Assigns each Stage profile to a display and restores what was Live if it reconnects."
          />
          <div className="flex flex-col gap-xs mt-2xs">
            {stageRoutes.routes.map((route) => (
              <div
                key={route.id}
                className="bg-background-elevated/60 border border-border-subtle rounded-md p-xs flex flex-col gap-xs"
              >
                <div className="flex items-center justify-between gap-sm">
                  <span className="text-2xs font-bold text-text-primary">
                    {route.name}
                    <span className="font-normal text-text-muted">
                      {route.enabled ? ' · On' : ' · Off'}
                      {route.bindingStatus === 'disconnected' ? ' · Display unavailable' : ''}
                    </span>
                  </span>
                  <label className="flex items-center gap-xs text-2xs text-text-secondary">
                    <Switch
                      checked={route.enabled}
                      onCheckedChange={(checked) => toggleRouteEnabled(route.id, checked)}
                      aria-label={`Enable ${route.name}`}
                      className="scale-75 origin-right"
                    />
                    Enabled
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-xs">
                  <Select
                    value={route.displayId !== undefined ? String(route.displayId) : 'unassigned'}
                    onValueChange={(value) => {
                      const nextId = value === 'unassigned' ? undefined : Number(value)
                      applyRouteDisplay(route.id, nextId)
                    }}
                  >
                    <SelectTrigger size="sm" aria-label={`${route.name} display`}>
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
                    <SelectTrigger size="sm" aria-label={`${route.name} profile`}>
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
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 text-xs self-start"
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
                className="text-2xs text-text-muted"
              />
            ) : null}
          </div>
        </SettingsRow>

        <SettingsRow id="stage-profiles" visible={show('stage-profiles')}>
          <SettingsFieldLabel
            label="Stage profiles"
            tooltip="Configure Stage widgets (current/next slide, notes, clocks, and live messages)."
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-2xs h-8 text-xs self-start"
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
      </SettingsGroup>

      <SettingsGroup visible={show('ndi-output')}>
        <SettingsRow id="ndi-output" visible={show('ndi-output')}>
          <SettingsFieldLabel
            label="NDI network output"
            tooltip="Broadcasts the Stream output over your local network as an NDI video source, separate from local window capture."
          />
          <div className="mt-2xs bg-background-elevated/60 border border-border-subtle rounded-md p-xs flex flex-col gap-xs">
            <div className="flex items-center justify-between gap-sm">
              <div className="flex items-center gap-xs min-w-0">
                <Broadcast size={13} className="text-text-muted shrink-0" />
                <span className="text-2xs font-semibold text-text-primary">Enable NDI send</span>
              </div>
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
                        'NDI output requires the NDI integration plan.',
                      'warning'
                    )
                    return
                  }
                  void updateSettings({ ndi: { ...ndi, enabled } })
                }}
                aria-label="Enable NDI network output"
                className="scale-75 origin-right"
              />
            </div>
            <CapabilityLockHint id="outputs-ndi-lock" explanation={ndiCapability.explanation} />
            <div className="flex flex-col gap-2xs">
              <Label className="text-2xs text-text-secondary">Source name</Label>
              <Input
                inputSize="sm"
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
            </div>
            <div className="flex flex-wrap gap-sm items-end">
              <div className="flex flex-col gap-2xs">
                <Label className="text-2xs text-text-secondary">Frame rate</Label>
                <Select
                  value={String(ndi?.fps ?? 30)}
                  onValueChange={(v) => void updateSettings({ ndi: { ...ndi, fps: Number(v) } })}
                >
                  <SelectTrigger size="sm" className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="15">15 fps</SelectItem>
                    <SelectItem value="24">24 fps</SelectItem>
                    <SelectItem value="30">30 fps</SelectItem>
                    <SelectItem value="60">60 fps</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2xs">
                <span className="text-2xs text-text-secondary">Audio</span>
                <span className="text-xs">Silent · route audio separately</span>
              </div>
              <label className="flex items-center gap-xs text-2xs text-text-secondary pb-1">
                <Switch
                  checked={ndi?.transparent !== false}
                  onCheckedChange={(transparent) =>
                    void updateSettings({ ndi: { ...ndi, transparent } })
                  }
                  aria-label="Transparent NDI alpha"
                  className="scale-75 origin-right"
                />
                Transparent
              </label>
            </div>
            <p className="text-2xs text-text-muted" data-testid="ndi-status-line">
              Status:{' '}
              <span className="text-text-secondary font-semibold">{ndiStatus?.phase ?? '…'}</span>
              {ndiStatus?.detail ? ` — ${ndiStatus.detail}` : ''}
              {ndiStatus?.diagnostics
                ? ` · frames ${ndiStatus.diagnostics.framesAccepted} · dropped ${ndiStatus.diagnostics.framesDropped}`
                : ''}
            </p>
          </div>
        </SettingsRow>
      </SettingsGroup>
    </SettingsSectionChrome>
  )
}
