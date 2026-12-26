import decisionManifest from '../../../../../shared/structuredGeneration/manifests/decision-manifest.v1.json'
import React, { useEffect, useState } from 'react'
import { RecentPlans } from '../../workspace/RecentPlans'
import { Trash } from '@phosphor-icons/react'
import { Badge, Button, Input, useToast } from '../../ui'
import { useSettingsStore } from '../../../stores'
import type { PresentationMode, ProjectMetadata } from '../../../../../shared/types'
import type { StructuredGenerationModelSnapshot } from '../../../../../shared/structuredGeneration/ipcTypes'
import {
  SettingsSegmentedField,
  SettingsSectionChrome,
  SettingsGroup,
  SettingsRow,
  SettingsFieldLabel,
  SettingsToggleRow
} from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface GeneralSectionProps {
  matchingIds: Set<string> | null
  onOpenRecent: (project: ProjectMetadata) => Promise<boolean>
  onClose: () => void
}

export const GeneralSection: React.FC<GeneralSectionProps> = ({
  matchingIds,
  onOpenRecent,
  onClose
}) => {
  const { toast } = useToast()
  const {
    recentProjects,
    language,
    startupBehavior,
    autoUpdate,
    updateSettings,
    clearRecentProjects,
    defaultLocation,
    customTemplates,
    advancedMode,
    presentationMode,
    promptBeforeAutoStartService
  } = useSettingsStore()

  const needsDirectory = isSettingsRowVisible('default-location', matchingIds)
  const needsModels = isSettingsRowVisible('local-ai-assistant', matchingIds)
  const [resolvedDefaultDir, setResolvedDefaultDir] = useState<string>('')

  useEffect(() => {
    if (!needsDirectory || defaultLocation?.trim()) return
    let cancelled = false
    void window.api?.project?.getDefaultDirectory?.().then((res) => {
      if (!cancelled && res?.success && res.data) {
        setResolvedDefaultDir(res.data)
      }
    })
    return () => {
      cancelled = true
    }
  }, [defaultLocation, needsDirectory])

  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  const [slmSnapshot, setSlmSnapshot] = React.useState<StructuredGenerationModelSnapshot | null>(
    null
  )
  const [slmBusyModelId, setSlmBusyModelId] = React.useState<string | null>(null)
  const [slmProgress, setSlmProgress] = React.useState<{
    modelId: string
    phase: string
    progress: number
  } | null>(null)

  const refreshSlmModels = React.useCallback(async () => {
    const res = await window.api?.structuredGeneration?.listModels?.()
    if (res?.success && res.data) {
      setSlmSnapshot(res.data)
    }
  }, [])

  React.useEffect(() => {
    if (!needsModels) return
    let cancelled = false
    const load = async (): Promise<void> => {
      const res = await window.api?.structuredGeneration?.listModels?.()
      if (!cancelled && res?.success && res.data) {
        setSlmSnapshot(res.data)
      }
    }
    void load()
    const unsub = window.api?.structuredGeneration?.onInstallProgress?.((evt) => {
      setSlmProgress({ modelId: evt.modelId, phase: evt.phase, progress: evt.progress })
      if (evt.phase === 'installed' || evt.phase === 'active' || evt.phase === 'error') {
        void load()
      }
    })
    return () => {
      cancelled = true
      unsub?.()
    }
  }, [needsModels])

  const handleInstallOrActivateSlm = async (modelId: string, installed: boolean): Promise<void> => {
    setSlmBusyModelId(modelId)
    try {
      const res = installed
        ? await window.api?.structuredGeneration?.activateModel?.(modelId)
        : await window.api?.structuredGeneration?.installModel?.(modelId)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not update Local AI Assistant model.', 'danger')
        return
      }
      if (!installed) {
        const activateRes = await window.api?.structuredGeneration?.activateModel?.(modelId)
        if (!activateRes?.success) {
          toast(activateRes?.error?.message ?? 'Model installed but activation failed.', 'danger')
        } else {
          toast(`Activated ${modelId} for Song Editor AI tools`, 'success')
        }
      } else if (modelId === 'deterministic-parser') {
        toast('Local AI Assistant disabled.', 'info')
      } else {
        toast(`Activated ${modelId}`, 'success')
      }
      await refreshSlmModels()
    } finally {
      setSlmBusyModelId(null)
    }
  }

  const activeSlmModelId =
    slmSnapshot?.activeModelId && slmSnapshot.activeModelId !== 'deterministic-parser'
      ? slmSnapshot.activeModelId
      : null

  return (
    <SettingsSectionChrome
      title="General"
      description="Startup behavior, presentation mode, updates, and plan defaults."
    >
      <SettingsRow id="operator-language" visible={show('operator-language')}>
        <SettingsSegmentedField
          label="Live control language"
          tooltip="Preview translated output controls. Other menus and help remain in English."
          aria-label="Live control language"
          value={language ?? 'en'}
          onChange={(value) => updateSettings({ language: value })}
          items={[
            { id: 'en', label: 'English' },
            { id: 'es', label: 'Español' },
            { id: 'fr', label: 'Français' }
          ]}
        />
        <p className="text-xs text-text-muted">
          Preview for live controls only. Menus and help remain in English.
        </p>
      </SettingsRow>
      <SettingsGroup visible={show('startup')}>
        <SettingsRow id="startup" visible={show('startup')}>
          <SettingsSegmentedField
            label="Preferred Startup Behavior"
            aria-label="Preferred startup behavior"
            value={startupBehavior}
            onChange={(value) =>
              updateSettings({
                startupBehavior: value as 'dashboard' | 'last-project' | 'new-project'
              })
            }
            items={[
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'last-project', label: 'Last plan' },
              { id: 'new-project', label: 'New plan' }
            ]}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup visible={show('presentation-mode')}>
        <SettingsRow id="presentation-mode" visible={show('presentation-mode')}>
          <SettingsSegmentedField
            label="Presentation Mode"
            tooltip="Direct Live uses one monitor and sends slides or verses live on a single click."
            aria-label="Presentation mode"
            value={presentationMode}
            onChange={(value) =>
              updateSettings({
                presentationMode: value as PresentationMode
              })
            }
            items={[
              { id: 'preview-live', label: 'Preview & Live' },
              { id: 'direct-live', label: 'Direct Live' }
            ]}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        visible={show('auto-update') || show('prompt-before-auto-start') || show('advanced-mode')}
      >
        <SettingsToggleRow
          id="auto-update"
          visible={show('auto-update')}
          htmlFor="auto-update-toggle"
          label="Check for updates at startup"
          tooltip="Requires a packaged build with a configured update feed. Use Help to check availability."
          checked={autoUpdate}
          onCheckedChange={(checked) => updateSettings({ autoUpdate: checked })}
        />

        <SettingsToggleRow
          id="prompt-before-auto-start"
          visible={show('prompt-before-auto-start')}
          htmlFor="prompt-before-auto-start-toggle"
          label="Prompt before auto-starting service"
          tooltip="Ask before starting a service run when you go live or enable transcription."
          checked={promptBeforeAutoStartService}
          onCheckedChange={(checked) => updateSettings({ promptBeforeAutoStartService: checked })}
          testId="settings-prompt-auto-start-toggle"
        />

        <SettingsToggleRow
          id="advanced-mode"
          visible={show('advanced-mode')}
          htmlFor="advanced-mode-toggle"
          label="Advanced / Production Mode"
          tooltip="Shows production tools such as audio channel routing, voice detection tuning, and live diagnostics."
          checked={advancedMode}
          onCheckedChange={(checked) => updateSettings({ advancedMode: checked })}
          testId="settings-advanced-mode-toggle"
        />
      </SettingsGroup>

      <SettingsGroup
        visible={show('default-location') || show('recent-projects') || show('custom-templates')}
      >
        <SettingsRow id="default-location" visible={show('default-location')}>
          <SettingsFieldLabel label="Default plan folder" />
          <div className="flex gap-xs mt-2xs">
            <Input
              readOnly
              placeholder="Documents/VersAI"
              value={defaultLocation?.trim() || resolvedDefaultDir || 'Documents/VersAI'}
              data-testid="default-location-input"
              className="flex-1 !bg-background-field cursor-not-allowed"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const res = await window.api.fs.selectDirectory()
                if (res.success && res.data) {
                  await updateSettings({ defaultLocation: res.data })
                  toast('Default project location updated', 'success')
                }
              }}
            >
              Browse
            </Button>
          </div>
        </SettingsRow>

        <SettingsRow id="recent-projects" visible={show('recent-projects')}>
          <div className="flex justify-between items-center">
            <span className="text-xs font-semibold text-text-secondary">Recent plans</span>
            {recentProjects && recentProjects.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  clearRecentProjects()
                  toast('Recent plans cleared', 'info')
                }}
                className="h-auto p-0 text-xs text-text-secondary hover:underline hover:bg-transparent"
              >
                Clear History
              </Button>
            )}
          </div>

          <div className="max-h-48 overflow-y-auto">
            <RecentPlans
              projects={recentProjects ?? []}
              onOpen={async (project) => {
                if (await onOpenRecent(project)) onClose()
              }}
            />
          </div>
        </SettingsRow>

        <SettingsRow id="custom-templates" visible={show('custom-templates')}>
          <SettingsFieldLabel label="Custom Service Templates" />
          {customTemplates && customTemplates.length > 0 ? (
            <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-field p-2xs">
              {customTemplates.map((template) => (
                <div
                  key={template.id}
                  className="flex justify-between items-center p-2xs hover:bg-background-secondary/60 rounded-sm transition-all text-xs"
                >
                  <div className="flex flex-col min-w-0 flex-1 pr-sm">
                    <span className="font-semibold text-text-primary">{template.name}</span>
                    <span className="text-xs text-text-muted">{template.description}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const confirmDelete = window.confirm(
                        `Are you sure you want to delete the template "${template.name}"?`
                      )
                      if (confirmDelete) {
                        const updated = customTemplates.filter((t) => t.id !== template.id)
                        updateSettings({ customTemplates: updated })
                        toast(`Deleted template "${template.name}"`, 'success')
                      }
                    }}
                    className="h-auto p-2xs text-text-muted hover:text-status-danger"
                    title="Delete template"
                    aria-label={`Delete template ${template.name}`}
                  >
                    <Trash size={12} weight="bold" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-text-muted italic">No custom templates saved.</p>
          )}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup visible={show('local-ai-assistant')}>
        <SettingsRow id="local-ai-assistant" visible={show('local-ai-assistant')}>
          <div className="flex items-center justify-between gap-sm">
            <SettingsFieldLabel
              label="Local AI Assistant"
              tooltip="Optional offline model for Song Editor lyric structuring, slide grouping, and theme suggestions."
            />
            {slmSnapshot ? (
              <div className="flex items-center gap-xs shrink-0">
                <Badge variant={activeSlmModelId ? 'success' : 'neutral'} className="text-[10px]">
                  {activeSlmModelId ?? 'Off'}
                </Badge>
                {activeSlmModelId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto min-h-0 px-xs py-3xs text-[10px]"
                    disabled={slmBusyModelId !== null}
                    onClick={() => void handleInstallOrActivateSlm('deterministic-parser', true)}
                  >
                    Disable
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
          <p className="text-xs text-text-secondary">
            Choose tools for editing songs. This download is separate from microphone transcription
            and scripture search.
          </p>
          <div
            className="flex flex-col gap-2xs border border-border-subtle rounded-md bg-background-field p-2xs"
            data-testid="settings-local-ai-assistant"
          >
            {(slmSnapshot?.models ?? [])
              .filter(
                (entry) =>
                  entry.runtime === 'llama-cpp-gguf' &&
                  entry.modelId !== decisionManifest.transcriptCleanup.modelId
              )
              .map((entry) => {
                const isWorking = slmBusyModelId === entry.modelId
                const progressPct =
                  slmProgress?.modelId === entry.modelId && slmProgress.phase === 'downloading'
                    ? ` (${Math.round(slmProgress.progress * 100)}%)`
                    : ''
                return (
                  <div
                    key={entry.modelId}
                    className="flex items-center justify-between gap-sm p-2xs rounded-sm hover:bg-background-secondary/60"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold text-text-primary">
                        {entry.modelId}
                      </span>
                      <span className="text-[10px] text-text-muted">
                        {entry.modelId === 'granite-4.0-h-1b'
                          ? 'General local AI (~859 MB) — service summaries, study guides, tags, copy-edit and checks'
                          : entry.modelId === 'spokenly-cleanup-1'
                            ? 'Transcript cleanup (~610 MB) — optional post-service cleanup'
                            : 'Local AI model'}
                      </span>
                    </div>
                    <div className="flex items-center gap-xs shrink-0">
                      {entry.isActive ? (
                        <Badge variant="success" className="text-[10px]">
                          Active
                        </Badge>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={slmBusyModelId !== null}
                          isLoading={isWorking}
                          onClick={() =>
                            void handleInstallOrActivateSlm(entry.modelId, entry.installed)
                          }
                        >
                          {entry.installed ? 'Activate' : `Download${progressPct}`}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            {!slmSnapshot ? (
              <p className="text-xs text-text-muted italic p-2xs">
                Checking available local models...
              </p>
            ) : null}
          </div>
        </SettingsRow>
      </SettingsGroup>
    </SettingsSectionChrome>
  )
}
