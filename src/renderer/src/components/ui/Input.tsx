import React from 'react'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  helperText?: string
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  className = '',
  id,
  type = 'text',
  ...props
}) => {
  return (
    <div className="flex flex-col gap-2xs w-full">
      {label && (
        <label htmlFor={id} className="text-xs font-semibold text-text-secondary">
          {label}
        </label>
      )}
      <input
        id={id}
        type={type}
        className={`w-full bg-background-elevated border rounded-md px-lg py-xs text-sm text-text-primary transition-all duration-fast placeholder-text-muted focus:outline-none focus:border-action-primary focus:ring-2 focus:ring-action-primary/20 cursor-text ${
          error
            ? 'border-action-danger focus:border-action-danger focus:ring-action-danger/20'
            : 'border-border-subtle'
        } ${className}`}
        {...props}
      />
      {error && <span className="text-xs text-action-danger font-medium">{error}</span>}
      {!error && helperText && <span className="text-xs text-text-muted">{helperText}</span>}
    </div>
  )
}
