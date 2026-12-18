import React, { useState } from 'react'
import { DownloadSimple, ArrowCounterClockwise } from '@phosphor-icons/react'
import { Button, useToast } from '../../ui'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface BackupSectionProps {
  matchingIds: Set<string> | null
}

export const BackupSection: React.FC<BackupSectionProps> = ({ matchingIds }) => {
  const { toast } = useToast()
  const [busy, setBusy] = useState<'export' | 'restore' | null>(null)
  const [problem, setProblem] = useState('')
  async function run(task: 'export' | 'restore'): Promise<void> {
    setBusy(task)
    setProblem('')
    try {
      const result = await (task === 'export'
        ? window.api.app.exportBackup()
        : window.api.app.importBackup())
      if (result.success)
        toast(task === 'export' ? 'Backup exported' : 'Backup restored', 'success')
      else if (!/cancel/i.test(result.error?.message ?? ''))
        setProblem(
          result.error?.message || 'The backup operation failed. Check the file and try again.'
        )
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : 'Could not complete the backup operation.'
      )
    } finally {
      setBusy(null)
    }
  }
  return (
    <SettingsSectionChrome
      title="Backup & restore"
      description="Keep a copy of your local database and settings."
    >
      <SettingsRow
        id="backup-restore"
        visible={isSettingsRowVisible('backup-restore', matchingIds)}
        className="gap-md"
      >
        <h4 className="font-semibold text-text-primary">Save a backup</h4>
        <p>
          Save your library and preferences in a .versai file. Keep separate copies of your plan
          files and original media.
        </p>
        <Button
          className="self-start"
          leftIcon={<DownloadSimple />}
          variant="primary"
          size="sm"
          isLoading={busy === 'export'}
          disabled={!!busy}
          onClick={() => void run('export')}
        >
          Export backup
        </Button>
        <div className="border-t border-border-subtle pt-lg flex flex-col gap-md">
          <h4 className="font-semibold text-text-primary">Restore from a file</h4>
          <p>
            Restoring replaces the current database and settings and reloads the workspace. Save
            your work and export a backup first. End the service, stop recording and close output
            windows before restoring.
          </p>
          <Button
            className="self-start"
            leftIcon={<ArrowCounterClockwise />}
            size="sm"
            isLoading={busy === 'restore'}
            disabled={!!busy}
            onClick={() => void run('restore')}
          >
            Choose backup to restore…
          </Button>
        </div>
        {problem && (
          <p
            role="alert"
            className="p-sm text-banner-danger-fg bg-banner-danger-bg rounded-md break-words"
          >
            {problem}
          </p>
        )}
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
