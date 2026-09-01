import React, { useState } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useToast } from '../../ui'
import { useSettingsStore } from '../../../stores'
import type { DisplayInfo, OutputProfile } from '../../../../../shared/types'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { Button } from '@/components/ui/Button'
import { DisplayTemplateEditor } from '../../displayTemplateEditor'
import { StageProfileEditor } from '../../stageProfileEditor'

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
  const { outputs, updateSettings } = useSettingsStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false)
  const [stageProfileEditorOpen, setStageProfileEditorOpen] = useState(false)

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
    </SettingsSectionChrome>
  )
}
