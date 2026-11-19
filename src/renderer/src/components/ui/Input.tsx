import React from 'react'
import { Input as ShadcnInput } from './shadcn/input'
import { Label } from './shadcn/label'
import { cn } from '@/lib/utils'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  helperText?: string
  inputSize?: 'xs' | 'sm' | 'md'
}

const inputSizeClasses: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-6 rounded-sm px-2 text-2xs',
  sm: 'h-7 rounded-md px-2.5 text-xs',
  md: 'h-9 rounded-md px-3 text-sm'
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    { label, error, helperText, inputSize = 'md', className = '', id, type = 'text', ...props },
    ref
  ) => {
    const generatedId = React.useId()
    const inputId = id ?? generatedId
    const errorId = `${inputId}-error`
    const helperId = `${inputId}-helper`
    const showChrome = Boolean(label || error || helperText)

    const input = (
      <ShadcnInput
        ref={ref}
        id={inputId}
        type={type}
        className={cn(
          'bg-background-elevated text-text-primary placeholder:text-text-muted',
          inputSizeClasses[inputSize],
          error &&
            'border-action-danger focus-visible:ring-action-danger/20 focus-visible:border-action-danger',
          className
        )}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : helperText ? helperId : undefined}
        {...props}
      />
    )

    if (!showChrome) {
      return input
    }

    return (
      <div className="flex flex-col gap-2xs w-full">
        {label && (
          <Label htmlFor={inputId} className="text-xs font-semibold text-text-secondary">
            {label}
          </Label>
        )}
        {input}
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
)
Input.displayName = 'Input'
