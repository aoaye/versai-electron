import React from 'react'
import { CaretDown } from '@phosphor-icons/react'
import {
  Button,
  InfoTooltip,
  Label,
  Switch,
  SegmentedControl,
  type SegmentedControlProps
} from '../../ui'

interface SettingsSectionChromeProps {
  title: string
  description: string
  children: React.ReactNode
}

const InsideSection = React.createContext(false)

/** Shared section header: title + description, then grouped full-width settings rows. */
export const SettingsSectionChrome: React.FC<SettingsSectionChromeProps> = ({
  title,
  description,
  children
}) =>
  React.useContext(InsideSection) ? (
    <>{children}</>
  ) : (
    <div className="w-full flex flex-col gap-md">
      <div className="flex flex-col gap-2xs">
        <h3 className="text-lg font-semibold tracking-tight text-text-primary">{title}</h3>
        <p className="text-[13px] text-text-secondary leading-relaxed">{description}</p>
      </div>
      <InsideSection.Provider value={true}>
        <div className="w-full flex flex-col gap-xl">{children}</div>
      </InsideSection.Provider>
    </div>
  )

export interface SettingsGroupProps {
  visible?: boolean
  title?: string
  children: React.ReactNode
  className?: string
}

/** Groups related settings rows tightly while keeping clear `gap-xl` separation between unrelated groups. */
export const SettingsGroup: React.FC<SettingsGroupProps> = ({
  visible = true,
  title,
  children,
  className = ''
}) => {
  if (!visible) return null
  return (
    <div className={`w-full flex flex-col gap-md empty:hidden ${className}`.trim()}>
      {title ? (
        <h4 className="text-sm font-semibold text-text-primary pt-md border-t border-border-subtle">
          {title}
        </h4>
      ) : null}
      {children}
    </div>
  )
}

interface SettingsRowProps {
  id: string
  visible: boolean
  children: React.ReactNode
  className?: string
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  id,
  visible,
  children,
  className = ''
}) => {
  if (!visible) return null
  return (
    <div
      data-settings-row={id}
      className={`w-full min-w-0 flex flex-col gap-2xs [overflow-wrap:anywhere] ${className}`.trim()}
    >
      {children}
    </div>
  )
}

export interface SettingsFieldLabelProps {
  label: string
  htmlFor?: string
  tooltip?: React.ReactNode
  tooltipLabel?: string
  align?: 'right' | 'inline'
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  className?: string
}

/** Standardized settings label with optional `(i)` InfoTooltip aligned to the right rail when requested. */
export const SettingsFieldLabel: React.FC<SettingsFieldLabelProps> = ({
  label,
  htmlFor,
  tooltip,
  tooltipLabel,
  align = 'inline',
  tooltipSide,
  className = ''
}) => (
  <div
    className={
      align === 'right'
        ? `w-full flex items-center justify-between gap-md min-w-0 ${className}`.trim()
        : `inline-flex items-center gap-1.5 min-w-0 ${className}`.trim()
    }
  >
    <Label
      htmlFor={htmlFor}
      className="min-w-0 text-[13px] leading-snug font-medium text-text-primary"
    >
      {label}
    </Label>
    {tooltip ? (
      <InfoTooltip
        content={tooltip}
        label={tooltipLabel ?? `${label} information`}
        side={tooltipSide ?? (align === 'right' ? 'left' : 'right')}
        className="shrink-0"
      />
    ) : null}
  </div>
)

type SettingsSegmentedFieldProps = Pick<SettingsFieldLabelProps, 'label' | 'tooltip'> &
  Pick<SegmentedControlProps, 'items' | 'value' | 'onChange' | 'aria-label'>

export const SettingsSegmentedField: React.FC<SettingsSegmentedFieldProps> = ({
  label,
  tooltip,
  'aria-label': name = label,
  ...control
}) => (
  <div
    data-settings-segmented=""
    className="flex w-full min-w-0 flex-wrap items-center justify-between gap-sm"
  >
    <SettingsFieldLabel label={label} tooltip={tooltip} />
    <SegmentedControl
      {...control}
      aria-label={name}
      className="ml-auto w-fit max-w-full flex-wrap"
    />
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

/** Uniform full-width horizontal toggle row aligning switches and `(i)` tooltips to the right rail. */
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
    <div className="flex w-full min-h-8 justify-between items-center gap-md">
      <Label
        htmlFor={htmlFor}
        className="min-w-0 text-[13px] leading-snug font-medium text-text-primary"
      >
        {label}
      </Label>
      <div className="flex items-center gap-xs shrink-0">
        {tooltip ? (
          <InfoTooltip
            content={tooltip}
            label={tooltipLabel ?? `${label} information`}
            side="left"
          />
        ) : null}
        <Switch
          className="h-6"
          id={htmlFor}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
          aria-label={label}
          data-testid={testId}
        />
      </div>
    </div>
  </SettingsRow>
)

export function SettingsDisclosure({
  label,
  expanded,
  onToggle,
  testId
}: {
  label: string
  expanded: boolean
  onToggle: () => void
  testId?: string
}): React.JSX.Element {
  return (
    <Button
      variant="ghost"
      wrapLabel
      className="text-left justify-between border-t border-border-subtle rounded-none py-sm"
      aria-expanded={expanded}
      onClick={onToggle}
      data-testid={testId}
    >
      {label}
      <CaretDown aria-hidden size={16} className={expanded ? 'rotate-180' : ''} />
    </Button>
  )
}
