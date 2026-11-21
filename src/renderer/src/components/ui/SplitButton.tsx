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
        'inline-flex items-center rounded-pill border border-border-subtle overflow-hidden shrink-0',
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
        className="rounded-none border-0 shadow-none"
      >
        {label}
      </Button>
      <span aria-hidden="true" className="h-4 w-[1px] shrink-0 bg-border-subtle/80" />
      <Dropdown
        align={align}
        items={items}
        trigger={
          <Button
            type="button"
            variant={variant}
            size={size}
            disabled={isDisabled}
            aria-label={menuAriaLabel}
            data-testid={menuTestId}
            className="rounded-none border-0 px-1.5 shadow-none"
          >
            <CaretDown size={11} weight="bold" />
          </Button>
        }
      />
    </div>
  )
}
