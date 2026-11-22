import React from 'react'
import { InfoTooltip, Label, Switch } from '../../ui'

interface SettingsSectionChromeProps {
  title: string
  description: string
  children: React.ReactNode
}

/** Shared section header: title + one-line blurb, then full-width settings rows. */
export const SettingsSectionChrome: React.FC<SettingsSectionChromeProps> = ({
  title,
  description,
  children
}) => (
  <div className="w-full flex flex-col gap-md">
    <div className="flex flex-col gap-2xs">
      <h3 className="text-sm font-bold text-text-primary">{title}</h3>
      <p className="text-xs text-text-muted leading-relaxed">{description}</p>
    </div>
    <div className="w-full flex flex-col gap-md">{children}</div>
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
  return <div className={`w-full flex flex-col gap-2xs ${className}`.trim()}>{children}</div>
}

export interface SettingsFieldLabelProps {
  label: string
  htmlFor?: string
  tooltip?: React.ReactNode
  tooltipLabel?: string
  className?: string
}

/** Standardized settings label with optional `(i)` InfoTooltip for technical context. */
export const SettingsFieldLabel: React.FC<SettingsFieldLabelProps> = ({
  label,
  htmlFor,
  tooltip,
  tooltipLabel,
  className = ''
}) => (
  <div className={`inline-flex items-center gap-1.5 min-w-0 ${className}`.trim()}>
    <Label htmlFor={htmlFor} className="text-xs font-semibold text-text-secondary">
      {label}
    </Label>
    {tooltip ? (
      <InfoTooltip content={tooltip} label={tooltipLabel ?? `${label} information`} />
    ) : null}
  </div>
)

export interface SettingsToggleRowProps {
  id: string
  visible: boolean
  htmlFor: string
  label: string
  tooltip?: React.ReactNode
  tooltipLabel?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  testId?: string
}

/** Uniform full-width horizontal toggle row aligning switches to the right rail across all tabs. */
export const SettingsToggleRow: React.FC<SettingsToggleRowProps> = ({
  id,
  visible,
  htmlFor,
  label,
  tooltip,
  tooltipLabel,
  checked,
  onCheckedChange,
  disabled = false,
  testId
}) => (
  <SettingsRow id={id} visible={visible}>
    <div className="w-full flex items-center justify-between gap-md">
      <SettingsFieldLabel
        label={label}
        htmlFor={htmlFor}
        tooltip={tooltip}
        tooltipLabel={tooltipLabel}
      />
      <Switch
        id={htmlFor}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-label={label}
        data-testid={testId}
      />
    </div>
  </SettingsRow>
)
