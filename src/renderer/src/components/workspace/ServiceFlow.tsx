import React from 'react'

export interface ServiceItem {
  id: string
  title: string
  type: 'song' | 'scripture' | 'presentation' | 'other'
  isActive?: boolean
}

export interface ServiceFlowProps {
  items: ServiceItem[]
  activeId: string
  onSelect: (id: string) => void
}

export const ServiceFlow: React.FC<ServiceFlowProps> = ({ items, activeId, onSelect }) => {
  const getIcon = (type: ServiceItem['type']): string => {
    switch (type) {
      case 'song':
        return '🎵'
      case 'scripture':
        return '📖'
      case 'presentation':
        return '📊'
      default:
        return '⚙️'
    }
  }

  return (
    <div className="flex flex-col h-full bg-background-elevated select-none">
      <div className="p-md border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Service Flow
        </span>
        <span className="text-[10px] bg-action-primary/10 text-action-primary px-xs py-[2px] rounded-pill font-semibold">
          {items.length} Items
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-xs flex flex-col gap-[2px]">
        {items.map((item, index) => {
          const isActive = item.id === activeId
          return (
            <div
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`flex items-center gap-xs px-md py-sm rounded-md cursor-pointer transition-all duration-fast ${
                isActive
                  ? 'bg-action-primary text-white shadow-sm'
                  : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              <span className="text-xs text-text-muted select-none w-4">{index + 1}</span>
              <span className="text-sm">{getIcon(item.type)}</span>
              <span className="text-xs font-semibold truncate flex-1">{item.title}</span>
              {isActive && (
                <span className="text-[10px] bg-white/20 text-white px-xs py-[1px] rounded-pill font-bold uppercase tracking-wide">
                  LIVE
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
