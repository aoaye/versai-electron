import React from 'react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from './shadcn/dropdown-menu'
import { cn } from '@/lib/utils'

export interface DropdownItem {
  id: string
  label: string
  onClick: () => void
  icon?: React.ReactNode
  variant?: 'default' | 'danger'
}

export interface DropdownProps {
  trigger: React.ReactNode
  items: DropdownItem[]
  align?: 'left' | 'right'
  className?: string
}

export const Dropdown: React.FC<DropdownProps> = ({
  trigger,
  items,
  align = 'right',
  className = ''
}) => {
  return (
    <DropdownMenu>
      <div className={cn('relative inline-block text-left', className)}>
        <DropdownMenuTrigger asChild>
          <button type="button" className="cursor-pointer border-0 bg-transparent p-0">
            {trigger}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={align === 'right' ? 'end' : 'start'}
          className="w-48 bg-background-elevated border-border-subtle"
        >
          {items.map((item) => (
            <DropdownMenuItem
              key={item.id}
              onClick={item.onClick}
              className={cn(
                'flex items-center gap-xs text-xs font-semibold cursor-pointer',
                item.variant === 'danger'
                  ? 'text-action-danger focus:text-action-danger focus:bg-action-danger/10'
                  : 'text-text-primary hover:bg-background-secondary focus:bg-background-secondary'
              )}
            >
              {item.icon && <span className="flex items-center">{item.icon}</span>}
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </div>
    </DropdownMenu>
  )
}
