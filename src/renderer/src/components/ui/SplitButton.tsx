import React from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { Button, type ButtonProps } from './Button'
import { Dropdown, type DropdownItem } from './Dropdown'
import { cn } from '@/lib/utils'

export interface SplitButtonProps {
  label: React.ReactNode
  onClick: () => void
  items: DropdownItem[]
  variant?: Exclude<ButtonProps['variant'], 'ghost' | 'ai'>
  size?: 'xs' | 'sm' | 'md'
  disabled?: boolean
  isLoading?: boolean
  leftIcon?: React.ReactNode
  menuAriaLabel?: string
  align?: 'left' | 'right'
  className?: string
  'data-testid'?: string
  menuTestId?: string
}

const SIZE_HEIGHT_CLASSES = {
  xs: 'h-6',
  sm: 'h-8',
  md: 'h-9'
} as const

const CONTAINER_BORDER_CLASSES: Record<NonNullable<SplitButtonProps['variant']>, string> = {
  primary: 'border-action-primary',
  secondary: 'border-border-subtle',
  danger: 'border-action-danger',
  warning: 'border-banner-warning-border'
}

const DIVIDER_CLASSES: Record<NonNullable<SplitButtonProps['variant']>, string> = {
  primary: 'bg-white/25',
  secondary: 'bg-border-subtle/80',
  danger: 'bg-white/25',
  warning: 'bg-banner-warning-border'
}

/**
 * Standardized split button (`Primary Action | ▾`) composing Button + Dropdown.
 */
export const SplitButton: React.FC<SplitButtonProps> = ({
  label,
  onClick,
  items,
  variant = 'secondary',
  size = 'xs',
  disabled = false,
  isLoading = false,
  leftIcon,
  menuAriaLabel = 'More options',
  align = 'right',
  className,
  'data-testid': testId,
  menuTestId
}) => {
  const isDisabled = disabled || isLoading

  return (
    <div
      className={cn(
        'inline-flex items-stretch rounded-pill border overflow-hidden shrink-0',
        SIZE_HEIGHT_CLASSES[size],
        CONTAINER_BORDER_CLASSES[variant],
        className
      )}
    >
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={isDisabled}
        isLoading={isLoading}
        leftIcon={leftIcon}
        onClick={onClick}
        data-testid={testId}
        className="h-full rounded-l-pill rounded-r-none border-0 shadow-none"
      >
        {label}
      </Button>
      <span
        aria-hidden="true"
        className={cn('self-stretch w-[1px] shrink-0', DIVIDER_CLASSES[variant])}
      />
      <Dropdown
        align={align}
        items={items}
        className="inline-flex h-full items-stretch"
        trigger={
          <Button
            type="button"
            variant={variant}
            size={size}
            disabled={isDisabled}
            aria-label={menuAriaLabel}
            data-testid={menuTestId}
            className="h-full rounded-r-pill rounded-l-none border-0 px-1.5 shadow-none"
          >
            <CaretDown size={11} weight="bold" />
          </Button>
        }
      />
    </div>
  )
}
