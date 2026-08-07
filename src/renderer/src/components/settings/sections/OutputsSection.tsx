import React from 'react'
import { useToast } from '../../ui'
import { useSettingsStore } from '../../../stores'
import type { DisplayInfo, OutputProfile } from '../../../../../shared/types'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface OutputsSectionProps {
  matchingIds: Set<string> | null
  screens: DisplayInfo[]
}

const ROLE_DEFAULTS: Record<'audience' | 'stage' | 'stream', OutputProfile> = {
  audience: {
    id: 'audience',
    enabled: true,
    layout: 'full',
    backgroundMode: 'theme'
  },
  stage: {
    id: 'stage',
    enabled: false,
    layout: 'confidence',
    backgroundMode: 'black'
  },
  stream: {
    id: 'stream',
    enabled: false,
    layout: 'lower-third',
    backgroundMode: 'black'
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

export const OutputsSection: React.FC<OutputsSectionProps> = ({ matchingIds, screens }) => {
  const { toast } = useToast()
  const { outputs, updateSettings } = useSettingsStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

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
            className="flex items-center justify-between bg-background-elevated p-2xs rounded-md border border-border-subtle"
          >
            <span className="text-xs text-text-primary">{role.label}</span>
            <select
              value={outputs?.[role.id]?.displayId || 0}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10)
                const nextId = val === 0 ? undefined : val
                applyDisplayAssignment(role.id, nextId, { reopenAllOnEnable: true })
              }}
              className="bg-background border border-border-subtle rounded-md px-2xs py-3xs text-xs text-text-primary focus:outline-none focus:border-border-strong w-[220px]"
            >
              <option value={0}>
                {role.id === 'stream'
                  ? 'Operator capture window'
                  : role.id === 'audience'
                    ? 'This screen (windowed)'
                    : 'Not Assigned'}
              </option>
              {screens.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.bounds.width}×{s.bounds.height}){s.isPrimary ? ' (Primary)' : ''}
                </option>
              ))}
            </select>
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
        <div className="flex flex-col gap-sm mt-2xs bg-background-secondary border border-border-subtle rounded-md p-sm">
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
              <select
                className="bg-background-elevated border border-border-subtle rounded text-xs p-1 text-text-primary focus:outline-none"
                value={outputs?.[outputType.id]?.displayId ?? 'unassigned'}
                onChange={(e) => {
                  const val = e.target.value
                  const nextId = val === 'unassigned' ? undefined : Number(val)
                  applyDisplayAssignment(outputType.id, nextId, { reopenAudienceOnEnable: true })
                }}
              >
                <option value="unassigned">
                  {outputType.id === 'stream'
                    ? 'Operator capture window'
                    : outputType.id === 'audience'
                      ? 'This screen (windowed)'
                      : 'Not Assigned'}
                </option>
                {screens.map((screen) => (
                  <option key={screen.id} value={screen.id}>
                    {screen.label} ({screen.bounds.width}×{screen.bounds.height})
                    {screen.isPrimary ? ' (Primary)' : ''}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
