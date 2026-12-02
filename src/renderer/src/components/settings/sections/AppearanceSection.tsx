import React from 'react'
import { Button, SegmentedControl, THEME_CONTROL_ITEMS, useToast } from '../../ui'
import { useTheme } from '../../../hooks/useTheme'
import { useSettingsStore } from '../../../stores'
import { resolveOutputLogoSrc } from '../../../utils/outputBranding'
import { fitAspectBox, resolveOutputAspectRatio } from '../../../../../shared/outputAspectRatio'
import { SettingsSectionChrome, SettingsRow, SettingsFieldLabel } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface AppearanceSectionProps {
  matchingIds: Set<string> | null
}

export const AppearanceSection: React.FC<AppearanceSectionProps> = ({ matchingIds }) => {
  const { theme, setTheme } = useTheme()
  const { toast } = useToast()
  const { churchLogoPath, outputAspectRatio, updateSettings } = useSettingsStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const logoSrc = resolveOutputLogoSrc(churchLogoPath)
  const hasCustomLogo = Boolean(churchLogoPath?.trim())
  const resolvedRatio = resolveOutputAspectRatio(outputAspectRatio)
  const logoBox = fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: resolvedRatio.ratio })

  const handleReplaceLogo = async (): Promise<void> => {
    const res = await window.api.fs.selectFile([
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'] }
    ])
    if (!res.success || !res.data) return
    await updateSettings({ churchLogoPath: res.data })
    toast('Church logo updated for logo mode', 'success')
  }

  const handleRemoveLogo = async (): Promise<void> => {
    await updateSettings({ churchLogoPath: '' })
    toast('Restored VersAI logo for logo mode', 'info')
  }

  return (
    <SettingsSectionChrome
      title="Appearance"
      description="Operator interface theme and church logo branding for Logo Mode."
    >
      <SettingsRow id="operator-theme" visible={show('operator-theme')}>
        <SettingsFieldLabel label="Operator Theme" />
        <SegmentedControl
          aria-label="Operator theme"
          className="w-fit mt-2xs bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
          value={theme}
          onChange={(value) => setTheme(value as 'dark' | 'light' | 'system')}
          items={THEME_CONTROL_ITEMS}
        />
      </SettingsRow>

      <SettingsRow id="church-logo" visible={show('church-logo')}>
        <SettingsFieldLabel
          label="Church Logo (Logo Mode)"
          tooltip="Shown on outputs when Logo mode is active. Uses the VersAI logo until replaced."
        />
        <div className="flex flex-col gap-sm mt-2xs max-w-md">
          <div className="w-full max-w-md flex items-center justify-start">
            <div
              className="flex items-center justify-center rounded-md border border-border-subtle bg-black p-md max-w-full overflow-hidden"
              style={{
                width: logoBox.width,
                height: logoBox.height,
                aspectRatio: resolvedRatio.cssAspectRatio
              }}
              data-testid="church-logo-preview"
            >
              <img
                src={logoSrc}
                alt={hasCustomLogo ? 'Church logo preview' : 'VersAI logo (default)'}
                className="max-w-[75%] max-h-[75%] object-contain"
                draggable={false}
              />
            </div>
          </div>
          <div className="flex gap-sm flex-wrap items-center">
            <Button variant="secondary" size="sm" onClick={handleReplaceLogo}>
              {hasCustomLogo ? 'Replace' : 'Upload'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRemoveLogo}
              disabled={!hasCustomLogo}
              className="text-status-danger disabled:opacity-40"
            >
              Remove
            </Button>
            <span className="text-2xs text-text-muted">
              Preview ratio: {resolvedRatio.canonical}
            </span>
          </div>
          {hasCustomLogo ? (
            <p className="text-2xs text-text-muted font-mono truncate" title={churchLogoPath}>
              {churchLogoPath}
            </p>
          ) : (
            <p className="text-2xs text-text-muted italic">Using VersAI default logo</p>
          )}
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
