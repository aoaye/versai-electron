import React from 'react'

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
    <div
      className={`flex gap-xs ${
        variant === 'underline' ? 'border-b border-border-subtle w-full' : ''
      } ${className}`}
    >
      {items.map((item) => {
        const isActive = activeId === item.id
        return (
          <button
            key={item.id}
            onClick={() => onChange(item.id)}
            className={`flex items-center gap-xs px-md py-xs text-sm font-semibold transition-all duration-fast focus:outline-none ${
              variant === 'underline'
                ? `border-b-2 -mb-[2px] ${
                    isActive
                      ? 'border-action-primary text-text-primary'
                      : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`
                : `rounded-pill ${
                    isActive
                      ? 'bg-action-primary text-white shadow-xs'
                      : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
                  }`
            }`}
          >
            {item.icon && <span className="flex items-center">{item.icon}</span>}
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
