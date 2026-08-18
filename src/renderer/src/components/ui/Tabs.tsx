import React from 'react'
import { Tabs as TabsRoot, TabsList, TabsTrigger } from './shadcn/tabs'
import { cn } from '@/lib/utils'

export interface TabItem {
  id: string
  label: React.ReactNode
  icon?: React.ReactNode
}

export interface TabsProps {
  items: TabItem[]
  activeId: string
  onChange: (id: string) => void
  variant?: 'underline' | 'pill'
  className?: string
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId,
  onChange,
  variant = 'underline',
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
              className={cn(
                'flex items-center gap-xs px-md py-xs text-sm font-semibold shadow-none data-[state=active]:shadow-none',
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
