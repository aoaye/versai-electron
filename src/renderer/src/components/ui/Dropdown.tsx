import React from 'react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut
} from './shadcn/dropdown-menu'
import { cn } from '@/lib/utils'

export interface DropdownItem {
  id: string
  label: string
  onClick: () => void
  icon?: React.ReactNode
  variant?: 'default' | 'danger'
  shortcut?: string
  disabled?: boolean
  separatorBefore?: boolean
  /** Secondary line for layout/preset menus (VRS-194). */
  description?: string
  /** Hover tooltip without rendering multi-line description text. */
  tooltip?: string
  /** Show active indicator for the current selection. */
  active?: boolean
}

export interface DropdownProps {
  trigger: React.ReactNode
  items: DropdownItem[]
  align?: 'left' | 'right'
  className?: string
  contentClassName?: string
}

export const Dropdown: React.FC<DropdownProps> = ({
  trigger,
  items,
  align = 'right',
  className = '',
  contentClassName = ''
}) => {
  return (
    <DropdownMenu>
      <div className={cn('relative inline-block text-left', className)}>
        <DropdownMenuTrigger asChild>
          {React.isValidElement(trigger) &&
          (trigger.type === 'button' || typeof trigger.type !== 'string') ? (
            trigger
          ) : (
            <button type="button" className="cursor-pointer border-0 bg-transparent p-0">
              {trigger}
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={align === 'right' ? 'end' : 'start'}
          className={cn('w-48', contentClassName)}
        >
          {items.map((item) => (
            <React.Fragment key={item.id}>
              {item.separatorBefore ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                aria-current={item.active || undefined}
                disabled={item.disabled}
                onClick={item.onClick}
                title={item.tooltip ?? item.description}
                className={cn(
                  'flex items-start gap-xs text-xs font-semibold cursor-pointer',
                  item.variant === 'danger'
                    ? 'text-action-danger focus:text-action-danger focus:bg-action-danger/10'
                    : 'text-text-primary hover:bg-background-secondary focus:bg-background-secondary',
                  item.active && 'bg-background-secondary/80'
                )}
              >
                {item.icon && <span className="flex items-center pt-[1px]">{item.icon}</span>}
                <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
                  <span className={cn('leading-tight', item.active && 'text-action-primary')}>
                    {item.active && <span aria-hidden="true">● </span>}
                    {item.label}
                  </span>
                  {item.description ? (
                    <span className="text-2xs font-normal leading-snug text-text-muted">
                      {item.description}
                    </span>
                  ) : null}
                </span>
                {item.shortcut ? (
                  <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut>
                ) : null}
              </DropdownMenuItem>
            </React.Fragment>
          ))}
        </DropdownMenuContent>
      </div>
    </DropdownMenu>
  )
}
