import React from 'react'
import { Tabs as TabsRoot, TabsList, TabsTrigger } from './shadcn/tabs'
import { cn } from '@/lib/utils'

export interface TabItem {
  id: string
  label: React.ReactNode
  icon?: React.ReactNode
  'data-testid'?: string
  'aria-label'?: string
}

export interface TabsProps {
  items: TabItem[]
  activeId: string
  onChange: (id: string) => void
  variant?: 'underline' | 'pill'
  size?: 'sm' | 'md'
  className?: string
}

const TAB_SIZE_CLASSES = {
  sm: 'px-sm py-2xs text-xs',
  md: 'px-md py-xs text-sm'
} as const

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId,
  onChange,
  variant = 'underline',
  size = 'md',
  className = ''
}) => {
  return (
    <TabsRoot value={activeId} onValueChange={onChange}>
      <TabsList
        className={cn(
          'inline-flex h-auto items-center justify-start gap-xs bg-transparent p-0 text-inherit',
          variant === 'underline' && 'border-b border-border-subtle w-full rounded-none',
          className
        )}
      >
        {items.map((item) => {
          const isActive = activeId === item.id
          return (
            <TabsTrigger
              key={item.id}
              value={item.id}
              data-testid={item['data-testid']}
              aria-label={item['aria-label']}
              className={cn(
                'flex items-center gap-xs font-semibold shadow-none data-[state=active]:shadow-none',
                TAB_SIZE_CLASSES[size],
                variant === 'underline'
                  ? cn(
                      'rounded-none border-b-2 -mb-[2px] bg-transparent data-[state=active]:bg-transparent',
                      isActive
                        ? 'border-action-primary text-text-primary'
                        : 'border-transparent text-text-secondary hover:text-text-primary'
                    )
                  : cn(
                      'rounded-pill',
                      isActive
                        ? 'bg-action-primary text-white'
                        : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
                    )
              )}
            >
              {item.icon && <span className="flex items-center">{item.icon}</span>}
              {item.label}
            </TabsTrigger>
          )
        })}
      </TabsList>
    </TabsRoot>
  )
}
