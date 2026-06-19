import React from 'react'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ai' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  isLoading?: boolean
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'secondary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center justify-center font-semibold rounded-lg transition-all duration-fast select-none focus:outline-none focus:ring-2 focus:ring-action-primary/30'

  const variantStyles = {
    primary:
      'bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-indigo-200',
    secondary:
      'bg-background-secondary border border-border-subtle text-text-primary hover:bg-background-tertiary disabled:bg-background-secondary/50 disabled:text-text-muted',
    ai: 'bg-violet-600 text-white hover:bg-violet-700 active:bg-violet-800 disabled:bg-violet-200',
    ghost:
      'bg-transparent text-text-secondary hover:bg-background-secondary hover:text-text-primary disabled:text-text-muted',
    danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 disabled:bg-red-200'
  }

  const sizeStyles = {
    sm: 'px-sm py-2xs text-xs rounded-sm',
    md: 'px-lg py-xs text-sm rounded-md',
    lg: 'px-xl py-sm text-base rounded-lg'
  }

  return (
    <button
      className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading && (
        <svg
          className="animate-spin -ml-1 mr-sm h-4 w-4 text-current"
          fill="none"
          viewBox="0 0 24 24"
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
      {!isLoading && leftIcon && <span className="mr-sm flex items-center">{leftIcon}</span>}
      {children}
      {!isLoading && rightIcon && <span className="ml-sm flex items-center">{rightIcon}</span>}
    </button>
  )
}
