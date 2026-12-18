import React, { useRef } from 'react'
import { MagnifyingGlass, X } from '@phosphor-icons/react'
import { Input, type InputProps } from './Input'
import { Button } from './Button'
import { cn } from '@/lib/utils'

export interface SearchInputProps extends Omit<
  InputProps,
  'value' | 'onChange' | 'label' | 'error' | 'helperText'
> {
  value: string
  onChange: (value: string) => void
  onClear?: () => void
  shortcut?: string
  clearable?: boolean
  clearLabel?: string
  containerClassName?: string
}

/**
 * Standardized plug-and-play search bar with leading search icon, optional clear button,
 * and optional right-aligned keyboard shortcut badge (e.g. "Ctrl+K").
 */
export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      value,
      onChange,
      onClear,
      inputSize = 'sm',
      shortcut,
      clearable = true,
      clearLabel = 'Clear search',
      placeholder = 'Search',
      className,
      containerClassName,
      'aria-label': ariaLabel = 'Search',
      ...props
    },
    ref
  ) => {
    const localRef = useRef<HTMLInputElement>(null)
    const setRefs = (node: HTMLInputElement | null): void => {
      localRef.current = node
      if (typeof ref === 'function') {
        ref(node)
      } else if (ref) {
        ref.current = node
      }
    }

    const showClear = clearable && value.length > 0
    const rightPadding =
      showClear && shortcut ? 'pr-20' : shortcut ? 'pr-14' : showClear ? 'pr-7' : undefined

    const handleClear = (): void => {
      onChange('')
      onClear?.()
      localRef.current?.focus()
    }

    return (
      <div className={cn('relative flex items-center w-full', containerClassName)}>
        <MagnifyingGlass
          size={inputSize === 'xs' ? 11 : 13}
          weight="bold"
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 text-text-muted"
        />
        <Input
          ref={setRefs}
          type="text"
          inputSize={inputSize}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={cn('pl-7 bg-background-field border-border-subtle', rightPadding, className)}
          {...props}
        />
        {(showClear || shortcut) && (
          <div className="absolute right-1.5 flex items-center gap-1">
            {showClear && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleClear}
                aria-label={clearLabel}
                className="h-5 w-5 p-0 text-text-muted hover:text-text-primary"
              >
                <X size={11} weight="bold" />
              </Button>
            )}
            {shortcut && (
              <kbd className="pointer-events-none select-none rounded border border-border-subtle bg-background-secondary px-1.5 py-[1px] font-sans text-2xs font-medium text-text-muted">
                {shortcut}
              </kbd>
            )}
          </div>
        )}
      </div>
    )
  }
)
SearchInput.displayName = 'SearchInput'
