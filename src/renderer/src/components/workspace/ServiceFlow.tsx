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
  onUndo?: () => void
  onRedo?: () => void
  canUndo?: boolean
  canRedo?: boolean
  onAddItem?: () => void
  onRemoveItem?: (id: string) => void
}

export const ServiceFlow: React.FC<ServiceFlowProps> = ({
  items,
  activeId,
  onSelect,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onAddItem,
  onRemoveItem
}) => {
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
        <div className="flex items-center gap-xs">
          {onUndo && (
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-[2px] text-xs text-text-secondary hover:text-action-primary disabled:text-text-muted/40 transition-all bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed font-bold"
            >
              ↶
            </button>
          )}
          {onRedo && (
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-[2px] text-xs text-text-secondary hover:text-action-primary disabled:text-text-muted/40 transition-all bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed font-bold"
            >
              ↷
            </button>
          )}
          {onAddItem && (
            <button
              onClick={onAddItem}
              title="Add New Item"
              className="p-[2px] text-xs text-text-secondary hover:text-action-primary transition-all bg-transparent border-0 cursor-pointer font-bold"
            >
              ＋
            </button>
          )}
          <span className="text-[10px] bg-action-primary/10 text-action-primary px-xs py-[2px] rounded-pill font-semibold">
            {items.length} Items
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-xs flex flex-col gap-[2px]">
        {items.map((item, index) => {
          const isActive = item.id === activeId
          return (
            <div
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`group flex items-center gap-xs px-md py-sm rounded-md cursor-pointer transition-all duration-fast ${
                isActive
                  ? 'bg-action-primary text-white shadow-sm'
                  : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              <span
                className={`text-xs select-none w-4 ${
                  isActive ? 'text-white/60' : 'text-text-muted'
                }`}
              >
                {index + 1}
              </span>
              <span className="text-sm">{getIcon(item.type)}</span>
              <span className="text-xs font-semibold truncate flex-1">{item.title}</span>

              {onRemoveItem && (
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemoveItem(item.id)
                  }}
                  title="Remove Item"
                  className={`text-xs opacity-0 group-hover:opacity-100 transition-opacity bg-transparent border-0 cursor-pointer mr-2xs ${
                    isActive
                      ? 'text-white/80 hover:text-white'
                      : 'text-text-muted hover:text-status-danger'
                  }`}
                >
                  ✕
                </button>
              )}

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
