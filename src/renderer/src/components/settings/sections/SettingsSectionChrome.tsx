import React from 'react'

interface SettingsSectionChromeProps {
  title: string
  description: string
  children: React.ReactNode
}

/** Shared section header: title + one-line blurb, then settings rows. */
export const SettingsSectionChrome: React.FC<SettingsSectionChromeProps> = ({
  title,
  description,
  children
}) => (
  <div className="flex flex-col gap-md">
    <div className="flex flex-col gap-2xs">
      <h3 className="text-sm font-bold text-text-primary">{title}</h3>
      <p className="text-[11px] text-text-muted leading-relaxed">{description}</p>
    </div>
    <div className="flex flex-col gap-md">{children}</div>
  </div>
)

interface SettingsRowProps {
  id: string
  visible: boolean
  children: React.ReactNode
  className?: string
}

export const SettingsRow: React.FC<SettingsRowProps> = ({ visible, children, className = '' }) => {
  if (!visible) return null
  return <div className={`flex flex-col gap-2xs ${className}`.trim()}>{children}</div>
}
