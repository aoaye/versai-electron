import React from 'react'
import { Trash } from '@phosphor-icons/react'
import { Button, Input, useToast } from '../../ui'
import { useSettingsStore } from '../../../stores'
import type { ProjectData, ProjectMetadata } from '../../../../../shared/types'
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
    performanceMode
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
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'last-project', label: 'Last Project' },
              { id: 'new-project', label: 'New Project' }
            ] as const
          ).map((b) => (
            <button
              key={b.id}
              onClick={() => updateSettings({ startupBehavior: b.id })}
              className={`flex-1 py-2xs text-[10px] font-semibold capitalize rounded-pill transition-all duration-fast ${
                startupBehavior === b.id
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </SettingsRow>

      <SettingsRow id="default-location" visible={show('default-location')}>
        <label className="text-xs font-semibold text-text-secondary">
          Default Project Location
        </label>
        <div className="flex gap-xs mt-2xs">
          <input
            type="text"
            readOnly
            placeholder="No default location selected"
            value={defaultLocation || ''}
            className="flex-1 bg-background-field border border-border-subtle rounded-md px-sm py-2xs text-xs text-text-primary focus:outline-none focus:border-border-strong cursor-not-allowed"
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
          <button
            onClick={() => updateSettings({ autoUpdate: !autoUpdate })}
            className={`w-10 h-6 flex items-center rounded-full p-1 cursor-pointer transition-all duration-fast ${
              autoUpdate
                ? 'bg-action-primary justify-end'
                : 'bg-background-secondary border border-border-subtle justify-start'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full shadow-md transition-all duration-fast ${
                autoUpdate ? 'bg-white' : 'bg-text-muted'
              }`}
            />
          </button>
        </div>
      </SettingsRow>

      <SettingsRow id="language" visible={show('language')}>
        <Input
          label="Application Language"
          value={language}
          onChange={(e) => updateSettings({ language: e.target.value })}
          placeholder="e.g. en, es, fr"
          className="!bg-background-field"
        />
      </SettingsRow>

      <SettingsRow id="performance" visible={show('performance')}>
        <label className="text-xs font-semibold text-text-secondary">Render Performance Mode</label>
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm mt-2xs">
          {(
            [
              { id: 'quality', label: 'Quality' },
              { id: 'balanced', label: 'Balanced' },
              { id: 'low-power', label: 'Low Power' }
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              onClick={() => updateSettings({ performanceMode: p.id })}
              className={`flex-1 py-2xs text-[10px] font-semibold capitalize rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                performanceMode === p.id
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-text-muted mt-2xs">
          Quality (Full resolution), Balanced (Medium resolution), or Low Power (Low resolution +
          auto-pauses animation on blur).
        </p>
      </SettingsRow>

      <SettingsRow id="recent-projects" visible={show('recent-projects')}>
        <div className="flex justify-between items-center">
          <span className="text-xs font-semibold text-text-secondary">Recent Services</span>
          {recentProjects && recentProjects.length > 0 && (
            <button
              onClick={() => {
                clearRecentProjects()
                toast('Recent services history cleared', 'info')
              }}
              className="text-[10px] text-status-danger hover:underline cursor-pointer bg-transparent border-0 p-0 font-semibold"
            >
              Clear History
            </button>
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
                <button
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
                  className="text-text-muted hover:text-status-danger p-2xs cursor-pointer bg-transparent border-0"
                  title="Delete template"
                >
                  <Trash size={12} weight="bold" />
                </button>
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
