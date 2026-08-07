import React from 'react'
import { useTheme } from '../../../hooks/useTheme'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface AppearanceSectionProps {
  matchingIds: Set<string> | null
}

export const AppearanceSection: React.FC<AppearanceSectionProps> = ({ matchingIds }) => {
  const { theme, setTheme } = useTheme()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  return (
    <SettingsSectionChrome
      title="Appearance"
      description="Operator theme for the control surface. Output branding (logo, fonts) will land here later."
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
    </SettingsSectionChrome>
  )
}
