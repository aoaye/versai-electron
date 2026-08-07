import React from 'react'
import { Button, useToast } from '../../ui'
import { useTheme } from '../../../hooks/useTheme'
import { useSettingsStore } from '../../../stores'
import {
  PRESENTATION_FONT_OPTIONS,
  resolveOutputLogoSrc,
  type PresentationFontId
} from '../../../utils/outputBranding'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface AppearanceSectionProps {
  matchingIds: Set<string> | null
}

export const AppearanceSection: React.FC<AppearanceSectionProps> = ({ matchingIds }) => {
  const { theme, setTheme } = useTheme()
  const { toast } = useToast()
  const { churchLogoPath, defaultPresentationFont, updateSettings } = useSettingsStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const logoSrc = resolveOutputLogoSrc(churchLogoPath)
  const hasCustomLogo = Boolean(churchLogoPath?.trim())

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
      description="Operator chrome theme plus output branding for logo mode and default presentation text."
    >
      <SettingsRow id="operator-theme" visible={show('operator-theme')}>
        <label className="text-xs font-semibold text-text-secondary">Operator Theme</label>
        <p className="text-[10px] text-text-muted mb-2xs">
          Light, dark, or follow the system. The title-bar toggle stays available for quick
          switching.
        </p>
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm">
          {(['dark', 'light', 'system'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`flex-1 py-2xs text-[10px] font-semibold capitalize rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                theme === t
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </SettingsRow>

      <SettingsRow id="church-logo" visible={show('church-logo')}>
        <label className="text-xs font-semibold text-text-secondary">Church Logo (Logo Mode)</label>
        <p className="text-[10px] text-text-muted mb-2xs">
          Shown on audience, stage, stream, and preview when Logo mode is active. VersAI logo is
          used until you upload one.
        </p>
        <div className="flex flex-col gap-sm mt-2xs max-w-md">
          <div
            className="flex items-center justify-center rounded-md border border-border-subtle bg-black p-md min-h-[120px]"
            data-testid="church-logo-preview"
          >
            <img
              src={logoSrc}
              alt={hasCustomLogo ? 'Church logo preview' : 'VersAI logo (default)'}
              className="max-w-full max-h-[88px] object-contain"
              draggable={false}
            />
          </div>
          <div className="flex gap-sm flex-wrap">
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
          </div>
          {hasCustomLogo ? (
            <p className="text-[10px] text-text-muted font-mono truncate" title={churchLogoPath}>
              {churchLogoPath}
            </p>
          ) : (
            <p className="text-[10px] text-text-muted italic">Using VersAI default logo</p>
          )}
        </div>
      </SettingsRow>

      <SettingsRow id="default-presentation-font" visible={show('default-presentation-font')}>
        <label className="text-xs font-semibold text-text-secondary">
          Default Presentation Font
        </label>
        <p className="text-[10px] text-text-muted mb-2xs">
          Default for song and slide text on outputs when a slide does not override typography.
          Scripture style stays separate.
        </p>
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex flex-wrap gap-4xs w-full max-w-lg mt-2xs">
          {PRESENTATION_FONT_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() =>
                updateSettings({ defaultPresentationFont: f.id as PresentationFontId })
              }
              className={`flex-1 min-w-[4.5rem] py-2xs text-[10px] font-semibold rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                defaultPresentationFont === f.id
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
