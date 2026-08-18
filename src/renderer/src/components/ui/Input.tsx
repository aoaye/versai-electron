import React from 'react'
import { Input as ShadcnInput } from './shadcn/input'
import { Label } from './shadcn/label'
import { cn } from '@/lib/utils'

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
  const generatedId = React.useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const helperId = `${inputId}-helper`

  return (
    <div className="flex flex-col gap-2xs w-full">
      {label && (
        <Label htmlFor={inputId} className="text-xs font-semibold text-text-secondary">
          {label}
        </Label>
      )}
      <ShadcnInput
        id={inputId}
        type={type}
        className={cn(
          'bg-background-elevated text-text-primary placeholder:text-text-muted',
          error &&
            'border-action-danger focus-visible:ring-action-danger/20 focus-visible:border-action-danger',
          className
        )}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : helperText ? helperId : undefined}
        {...props}
      />
      {error && (
        <span id={errorId} className="text-xs text-action-danger font-medium" role="alert">
          {error}
        </span>
      )}
      {!error && helperText && (
        <span id={helperId} className="text-xs text-text-muted">
          {helperText}
        </span>
      )}
    </div>
  )
}
