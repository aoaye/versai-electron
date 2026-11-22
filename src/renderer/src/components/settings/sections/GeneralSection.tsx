import React from 'react'
import { Trash } from '@phosphor-icons/react'
import {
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
        <label className="text-xs font-semibold text-text-secondary">Render Performance Mode</label>
        <SegmentedControl
          aria-label="Render performance mode"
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
          Quality (Full resolution), Balanced (Medium resolution), or Low Power (Low resolution +
          auto-pauses animation on blur).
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
    </SettingsSectionChrome>
  )
}
