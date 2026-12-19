import React from 'react'
import { Button as ShadcnButton } from './shadcn/button'
import { cn } from '@/lib/utils'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ai' | 'ghost' | 'danger' | 'warning'
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'icon'
  /** Let labelled controls grow vertically in narrow panes. */
  wrapLabel?: boolean
  isLoading?: boolean
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
}

const variantMap = {
  primary: 'default',
  secondary: 'secondary',
  ai: 'default',
  ghost: 'ghost',
  danger: 'destructive',
  warning: 'warning'
} as const

const sizeMap = {
  xs: 'xs',
  sm: 'sm',
  md: 'default',
  lg: 'lg',
  icon: 'icon'
} as const

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'secondary',
      size = 'md',
      isLoading = false,
      wrapLabel = false,
      leftIcon,
      rightIcon,
      className = '',
      disabled,
      ...props
    },
    ref
  ) => {
    return (
      <ShadcnButton
        ref={ref}
        variant={variantMap[variant]}
        size={sizeMap[size]}
        className={cn(
          wrapLabel && 'h-auto min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere]',
          variant === 'ai' &&
            'bg-violet-600 text-white hover:bg-violet-700 active:bg-violet-800 disabled:bg-violet-200',
          className
        )}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        {...props}
      >
        {isLoading && (
          <svg
            className="animate-spin h-4 w-4 text-current"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        )}
        {!isLoading && leftIcon && <span className="flex items-center">{leftIcon}</span>}
        {children}
        {!isLoading && rightIcon && <span className="flex items-center">{rightIcon}</span>}
      </ShadcnButton>
    )
  }
)
Button.displayName = 'Button'
