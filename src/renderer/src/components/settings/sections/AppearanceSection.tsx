import {
  DEFAULT_APPEARANCE,
  type OperatorMode,
  type OperatorAppearance
} from '../../../../../shared/operatorAppearance'
import React from 'react'
import { Button, SegmentedControl, THEME_CONTROL_ITEMS, useToast, Switch } from '../../ui'
import { useTheme } from '../../../hooks/useTheme'
import { useSettingsStore } from '../../../stores'
import { resolveOutputLogoSrc } from '../../../utils/outputBranding'
import { fitAspectBox, resolveOutputAspectRatio } from '../../../../../shared/outputAspectRatio'
import { SettingsSectionChrome, SettingsRow, SettingsFieldLabel } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface AppearanceSectionProps {
  matchingIds: Set<string> | null
}

const palettes = [
  { id: 'linen', label: 'Linen', mode: 'light' },
  { id: 'ivory', label: 'Ivory', mode: 'light' },
  { id: 'slate', label: 'Slate', mode: 'dark' },
  { id: 'midnight', label: 'Midnight', mode: 'dark' },
  { id: 'graphite', label: 'Graphite', mode: 'dark' },
  { id: 'black', label: 'Studio Black', mode: 'dark' },
  { id: 'contrast', label: 'High Contrast', mode: 'dark' }
] as const

const accents = [
  ['indigo', 'Indigo', '#584acb'],
  ['blue', 'Blue', '#2156c4'],
  ['teal', 'Teal', '#006862'],
  ['plum', 'Plum', '#963979']
] as const

const choices = [
  ['density', 'Spacing', ['compact', 'comfortable', 'spacious']],
  ['textSize', 'Text size', ['small', 'standard', 'large']],
  ['labels', 'Sidebar labels', ['auto', 'icons', 'show']]
] as const

export const AppearanceSection: React.FC<AppearanceSectionProps> = ({ matchingIds }) => {
  const { theme, setTheme, isDark } = useTheme()
  const prefs = useSettingsStore((s) => s.operatorAppearance)
  const update = useSettingsStore((s) => s.updateSettings)
  const change = (patch: Partial<OperatorAppearance>, mode = theme): void => {
    void update({ operatorAppearance: { ...prefs, ...patch }, theme: mode })
  }
  const current = prefs[isDark ? 'dark' : 'light']
  return (
    <SettingsSectionChrome
      title="Appearance"
      description="Changes apply to your workspace and detached panels. Audience, stage and stream outputs keep their own styles."
    >
      <SettingsRow
        id="operator-theme"
        visible={isSettingsRowVisible('operator-theme', matchingIds)}
        className="gap-md"
      >
        <div className="flex items-center justify-between flex-wrap gap-sm">
          <SettingsFieldLabel label="Operator Theme" />
          <SegmentedControl
            aria-label="Operator theme"
            value={theme}
            items={THEME_CONTROL_ITEMS}
            onChange={(value) => void setTheme(value as OperatorMode)}
          />
        </div>
        <div
          role="group"
          aria-label="Workspace palettes"
          className="grid gap-sm"
          style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,8rem),1fr))' }}
        >
          {palettes.map(({ id, mode, label }) => (
            <Button
              key={id}
              variant="ghost"
              aria-pressed={current === id}
              className="h-auto min-w-0 whitespace-normal p-1 flex-col justify-start items-stretch gap-xs rounded-lg text-xs border border-border-subtle aria-pressed:border-text-link aria-pressed:text-text-link"
              onClick={() =>
                change(
                  { [mode]: id },
                  theme === 'system' && mode === (isDark ? 'dark' : 'light') ? 'system' : mode
                )
              }
            >
              <span
                aria-hidden
                data-palette={id}
                className="grid grid-cols-[22%_1fr] h-12 gap-1 p-1 rounded bg-background"
              >
                <span className="rounded-sm bg-background-elevated flex flex-col gap-1 p-1">
                  <span className="bg-action-primary rounded-sm h-2" />
                  <span className="bg-text-primary opacity-30 h-1" />
                </span>
                <span className="rounded-sm bg-background-elevated p-1 flex flex-col gap-1">
                  <span className="bg-text-primary rounded-sm h-1 w-2/3" />
                  <span className="bg-text-primary opacity-30 rounded-sm h-1 w-4/5" />
                  <span className="bg-action-primary rounded-sm h-2 w-1/3 mt-auto" />
                </span>
              </span>
              <span>
                {label}
                {current === id ? ' ✓' : ''}
              </span>
            </Button>
          ))}
        </div>
        {theme === 'system' && (
          <p className="text-xs text-text-secondary">
            System uses {palettes.find((p) => p.id === prefs.light)?.label} in light mode and{' '}
            {palettes.find((p) => p.id === prefs.dark)?.label} in dark mode. Choosing a palette from
            the other mode switches to it.
          </p>
        )}
        <div className="flex justify-between gap-sm items-center flex-wrap">
          <SettingsFieldLabel label="Accent colour" />
          <div className="flex gap-xs flex-wrap">
            {accents.map(([id, label, color]) => (
              <Button
                key={id}
                variant="ghost"
                size="sm"
                aria-pressed={prefs.accent === id}
                className="px-xs aria-pressed:bg-background-secondary aria-pressed:ring-1 aria-pressed:ring-ring"
                onClick={() => change({ accent: id })}
              >
                <span className="rounded-full size-3" style={{ backgroundColor: color }} />
                {label}
              </Button>
            ))}
          </div>
        </div>
        {choices.map(([key, label, values]) => (
          <div key={key} className="flex justify-between gap-sm items-center flex-wrap">
            <SettingsFieldLabel label={label} />
            <SegmentedControl
              aria-label={label}
              items={values.map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }))}
              value={prefs[key]}
              onChange={(id) => change({ [key]: id })}
            />
          </div>
        ))}
        <label className="flex justify-between items-center text-text-primary font-medium">
          Reduce motion
          <Switch
            aria-label="Reduce motion"
            checked={prefs.reduceMotion}
            onCheckedChange={(reduceMotion) => change({ reduceMotion })}
          />
        </label>
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => change(DEFAULT_APPEARANCE, 'system')}
        >
          Reset appearance
        </Button>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}

export const ChurchLogoSettings: React.FC<AppearanceSectionProps> = ({ matchingIds }) => {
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
          <span className="text-2xs text-text-muted">Preview ratio: {resolvedRatio.canonical}</span>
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
  )
}
