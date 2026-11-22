import React from 'react'
import { Trash } from '@phosphor-icons/react'
import {
  Badge,
  Button,
  Input,
  Label,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  useToast
} from '../../ui'
import { useSettingsStore } from '../../../stores'
import type { PresentationMode, ProjectData, ProjectMetadata } from '../../../../../shared/types'
import type { StructuredGenerationModelSnapshot } from '../../../../../shared/structuredGeneration/ipcTypes'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface GeneralSectionProps {
  matchingIds: Set<string> | null
  onProjectOpenSuccess: (project: ProjectData) => void
  onClose: () => void
  onDismissLaunch?: () => void
}

export const GeneralSection: React.FC<GeneralSectionProps> = ({
  matchingIds,
  onProjectOpenSuccess,
  onClose,
  onDismissLaunch
}) => {
  const { toast } = useToast()
  const {
    recentProjects,
    startupBehavior,
    language,
    autoUpdate,
    updateSettings,
    clearRecentProjects,
    defaultLocation,
    customTemplates,
    performanceMode,
    advancedMode,
    presentationMode
  } = useSettingsStore()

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
  }, [])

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
      } else {
        toast(`Activated ${modelId}`, 'success')
      }
      await refreshSlmModels()
    } finally {
      setSlmBusyModelId(null)
    }
  }

  return (
    <SettingsSectionChrome
      title="General"
      description="Startup behavior, language, updates, and project defaults."
    >
      <SettingsRow id="startup" visible={show('startup')}>
        <label className="text-xs font-semibold text-text-secondary">
          Preferred Startup Behavior
        </label>
        <SegmentedControl
          aria-label="Preferred startup behavior"
          className="w-full max-w-sm bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
          value={startupBehavior}
          onChange={(value) =>
            updateSettings({
              startupBehavior: value as 'dashboard' | 'last-project' | 'new-project'
            })
          }
          items={[
            { id: 'dashboard', label: 'Dashboard' },
            { id: 'last-project', label: 'Last Project' },
            { id: 'new-project', label: 'New Project' }
          ]}
        />
      </SettingsRow>

      <SettingsRow id="presentation-mode" visible={show('presentation-mode')}>
        <label className="text-xs font-semibold text-text-secondary">Presentation Mode</label>
        <SegmentedControl
          aria-label="Presentation mode"
          className="w-full max-w-sm bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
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
        <p className="text-[10px] text-text-muted mt-2xs">
          Direct Live collapses Preview &amp; Live into one monitor and sends slides or verses live
          on a single click.
        </p>
      </SettingsRow>

      <SettingsRow id="default-location" visible={show('default-location')}>
        <label className="text-xs font-semibold text-text-secondary">
          Default Project Location
        </label>
        <div className="flex gap-xs mt-2xs">
          <Input
            readOnly
            placeholder="No default location selected"
            value={defaultLocation || ''}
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
        <p className="text-[10px] text-text-muted mt-2xs">
          Configure the default directory for newly created worship plans.
        </p>
      </SettingsRow>

      <SettingsRow id="auto-update" visible={show('auto-update')}>
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-2xs">
            <span className="text-xs font-semibold text-text-secondary">Auto Updates</span>
            <p className="text-[10px] text-text-muted">
              Automatically download and prompt to install future releases.
            </p>
          </div>
          <Switch
            checked={autoUpdate}
            onCheckedChange={(checked) => updateSettings({ autoUpdate: checked })}
            aria-label="Auto updates"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="advanced-mode" visible={show('advanced-mode')}>
        <div className="flex items-center justify-between gap-sm">
          <div className="flex flex-col gap-2xs">
            <span className="text-xs font-semibold text-text-secondary">
              Advanced / Production Mode
            </span>
            <p className="text-[10px] text-text-muted">
              Reveal production tools such as Media Audio Channel Topology and live diagnostics.
            </p>
          </div>
          <Switch
            checked={advancedMode}
            onCheckedChange={(checked) => updateSettings({ advancedMode: checked })}
            aria-label="Advanced / Production Mode"
            data-testid="settings-advanced-mode-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="language" visible={show('language')}>
        <Label className="text-xs font-semibold text-text-secondary">Application Language</Label>
        <Select
          value={language || 'en'}
          onValueChange={(value) => void updateSettings({ language: value })}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs bg-background-field"
            aria-label="Application Language"
            data-testid="application-language-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en">English (en)</SelectItem>
            {language && language !== 'en' ? (
              <SelectItem value={language}>{language}</SelectItem>
            ) : null}
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="performance" visible={show('performance')}>
        <label className="text-xs font-semibold text-text-secondary">System Performance Mode</label>
        <SegmentedControl
          aria-label="System performance mode"
          className="w-full max-w-sm mt-2xs bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
          value={performanceMode}
          onChange={(value) =>
            updateSettings({ performanceMode: value as 'quality' | 'balanced' | 'low-power' })
          }
          items={[
            { id: 'quality', label: 'Quality' },
            { id: 'balanced', label: 'Balanced' },
            { id: 'low-power', label: 'Low Power' }
          ]}
        />
        <p className="text-[10px] text-text-muted mt-2xs">
          Quality (Full resolution + Dual-Pass ASR + Local AI display transcript polish), Balanced
          (Medium resolution + Dual-Pass ASR), or Low Power (Low resolution + single-pass streaming
          ASR).
        </p>
      </SettingsRow>

      <SettingsRow id="recent-projects" visible={show('recent-projects')}>
        <div className="flex justify-between items-center">
          <span className="text-xs font-semibold text-text-secondary">Recent Services</span>
          {recentProjects && recentProjects.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                clearRecentProjects()
                toast('Recent services history cleared', 'info')
              }}
              className="h-auto p-0 text-[10px] text-status-danger hover:underline hover:bg-transparent"
            >
              Clear History
            </Button>
          )}
        </div>

        {recentProjects && recentProjects.length > 0 ? (
          <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-field p-2xs">
            {recentProjects.map((project: ProjectMetadata) => (
              <div
                key={project.id}
                className="flex justify-between items-center p-2xs hover:bg-background-secondary/60 rounded-sm transition-all text-xs"
              >
                <div className="flex flex-col truncate flex-1 pr-sm">
                  <span className="font-semibold text-text-primary truncate">{project.name}</span>
                  <span className="text-[10px] text-text-muted truncate font-mono">
                    {project.path}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const res = await window.api.project.open(project.path)
                    if (res.success && res.data) {
                      onProjectOpenSuccess(res.data)
                      toast(`Opened project: ${res.data.metadata.name}`, 'success')
                      onClose()
                      onDismissLaunch?.()
                    } else {
                      toast(res.error?.message || 'Failed to open project', 'danger')
                      const updated = recentProjects.filter((p) => p.path !== project.path)
                      updateSettings({ recentProjects: updated })
                    }
                  }}
                >
                  Open
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-text-muted italic">No recent services yet.</p>
        )}
      </SettingsRow>

      <SettingsRow id="custom-templates" visible={show('custom-templates')}>
        <span className="text-xs font-semibold text-text-secondary">Custom Service Templates</span>
        <p className="text-[10px] text-text-muted">
          Manage your saved custom order of service templates.
        </p>
        {customTemplates && customTemplates.length > 0 ? (
          <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-field p-2xs">
            {customTemplates.map((template) => (
              <div
                key={template.id}
                className="flex justify-between items-center p-2xs hover:bg-background-secondary/60 rounded-sm transition-all text-xs"
              >
                <div className="flex flex-col truncate flex-1 pr-sm">
                  <span className="font-semibold text-text-primary truncate">{template.name}</span>
                  <span className="text-[10px] text-text-muted truncate">
                    {template.description}
                  </span>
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

      <SettingsRow id="local-ai-assistant" visible={show('local-ai-assistant')}>
        <div className="flex items-center justify-between gap-sm">
          <div>
            <span className="text-xs font-semibold text-text-secondary">Local AI Assistant</span>
            <p className="text-[10px] text-text-muted">
              Optional offline Qwen3 GGUF model for Song Editor lyric structuring, slide grouping,
              anomaly checks, and theme suggestions.
            </p>
          </div>
          {slmSnapshot?.activeModelId ? (
            <div className="flex items-center gap-xs">
              <Badge variant="neutral" className="text-[10px]">
                {slmSnapshot.activeModelId}
              </Badge>
              {slmSnapshot.activeModelId !== 'deterministic-parser' ? (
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
        <div
          className="flex flex-col gap-2xs border border-border-subtle rounded-md bg-background-field p-2xs"
          data-testid="settings-local-ai-assistant"
        >
          {(slmSnapshot?.models ?? [])
            .filter((entry) => entry.runtime === 'llama-cpp-gguf')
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
                    <span className="text-xs font-semibold text-text-primary">{entry.modelId}</span>
                    <span className="text-[10px] text-text-muted">
                      {entry.modelId === 'qwen3-1.7b'
                        ? 'Balanced (~1.2 GB) — enables all 4 Song Editor AI tools'
                        : 'Compact (~450 MB) — anomaly checks & theme suggestions'}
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
    </SettingsSectionChrome>
  )
}
