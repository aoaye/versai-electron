import React from 'react'
import { Button, useToast } from '../../ui'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface BackupSectionProps {
  matchingIds: Set<string> | null
}

export const BackupSection: React.FC<BackupSectionProps> = ({ matchingIds }) => {
  const { toast } = useToast()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  return (
    <SettingsSectionChrome
      title="Backup"
      description="Export or restore your local database and settings."
    >
      <SettingsRow id="backup-restore" visible={show('backup-restore')}>
        <span className="text-xs font-semibold text-text-secondary">Backup & Restore</span>
        <p className="text-[10px] text-text-muted">
          Backup your local database and settings to a file, or restore them from a previous backup.
        </p>
        <div className="flex gap-sm mt-2xs">
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const res = await window.api.app.exportBackup()
              if (res.success) {
                toast('Backup exported successfully', 'success')
              } else if (res.error?.message !== 'Canceled') {
                toast(`Export failed: ${res.error?.message}`, 'danger')
              }
            }}
          >
            📥 Export Backup
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const confirmRestore = window.confirm(
                'Are you sure you want to restore? This will replace all current songs, services, and settings.'
              )
              if (!confirmRestore) return

              const res = await window.api.app.importBackup()
              if (res.success) {
                toast('Backup restored successfully!', 'success')
              } else if (res.error?.message !== 'Canceled') {
                toast(`Restore failed: ${res.error?.message}`, 'danger')
              }
            }}
          >
            📤 Import Backup
          </Button>
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
