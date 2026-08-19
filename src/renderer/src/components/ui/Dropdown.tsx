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
          className={cn('w-48 bg-background-elevated border-border-subtle', contentClassName)}
        >
          {items.map((item) => (
            <React.Fragment key={item.id}>
              {item.separatorBefore ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                disabled={item.disabled}
                onClick={item.onClick}
                className={cn(
                  'flex items-center gap-xs text-xs font-semibold cursor-pointer',
                  item.variant === 'danger'
                    ? 'text-action-danger focus:text-action-danger focus:bg-action-danger/10'
                    : 'text-text-primary hover:bg-background-secondary focus:bg-background-secondary'
                )}
              >
                {item.icon && <span className="flex items-center">{item.icon}</span>}
                <span className="flex-1">{item.label}</span>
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
