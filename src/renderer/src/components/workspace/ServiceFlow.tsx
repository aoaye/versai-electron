import React from 'react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  MusicNote,
  BookOpen,
  Presentation,
  Gear,
  ArrowCounterClockwise,
  ArrowClockwise,
  Plus,
  X,
  DotsSix
} from '@phosphor-icons/react'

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
  onReorder?: (newItems: ServiceItem[]) => void
  onUndo?: () => void
  onRedo?: () => void
  canUndo?: boolean
  canRedo?: boolean
  onAddItem?: () => void
  onRemoveItem?: (id: string) => void
}

// ─── Per-type metadata ────────────────────────────────────────────────────────
const TYPE_META: Record<
  ServiceItem['type'],
  { Icon: React.ElementType; label: string; color: string; bg: string }
> = {
  song: {
    Icon: MusicNote,
    label: 'Song',
    color: 'text-violet-400',
    bg: 'bg-violet-400/10'
  },
  scripture: {
    Icon: BookOpen,
    label: 'Scripture',
    color: 'text-amber-400',
    bg: 'bg-amber-400/10'
  },
  presentation: {
    Icon: Presentation,
    label: 'Slides',
    color: 'text-sky-400',
    bg: 'bg-sky-400/10'
  },
  other: {
    Icon: Gear,
    label: 'Other',
    color: 'text-text-muted',
    bg: 'bg-background-tertiary'
  }
}

// ─── Sortable row ─────────────────────────────────────────────────────────────
interface SortableItemProps {
  item: ServiceItem
  index: number
  isActive: boolean
  onSelect: (id: string) => void
  onRemoveItem?: (id: string) => void
}

const SortableItem: React.FC<SortableItemProps> = ({
  item,
  index,
  isActive,
  onSelect,
  onRemoveItem
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 10 : undefined
  }

  const { Icon, label, color, bg } = TYPE_META[item.type]

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => onSelect(item.id)}
      className={`group relative flex items-center gap-xs px-xs py-sm rounded-lg cursor-pointer transition-all duration-fast select-none ${
        isActive
          ? 'bg-gradient-to-r from-indigo-600/90 to-violet-600/80 text-white shadow-md'
          : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
      } ${isDragging ? 'shadow-xl ring-1 ring-action-primary/40' : ''}`}
    >
      {/* Left accent bar */}
      <div
        className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-r-full transition-all duration-fast ${
          isActive ? 'h-6 bg-white/60' : 'h-0 group-hover:h-4 bg-action-primary/60'
        }`}
      />

      {/* Drag handle — only visible on hover */}
      <div
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className={`flex-shrink-0 cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity pl-xs ${
          isActive ? 'text-white/50' : 'text-text-muted'
        }`}
        title="Drag to reorder"
      >
        <DotsSix size={14} weight="bold" />
      </div>

      {/* Index number */}
      <span
        className={`flex-shrink-0 text-[10px] font-mono w-4 text-right ${
          isActive ? 'text-white/50' : 'text-text-muted'
        }`}
      >
        {index + 1}
      </span>

      {/* Type icon */}
      <span className={`flex-shrink-0 ${isActive ? 'text-white/80' : color}`}>
        <Icon size={14} weight="bold" />
      </span>

      {/* Title */}
      <span className="text-[11px] font-semibold truncate flex-1 leading-tight">{item.title}</span>

      {/* Type badge — hidden when active to save space */}
      {!isActive && (
        <span
          className={`flex-shrink-0 text-[8px] font-extrabold uppercase tracking-wide px-[5px] py-[2px] rounded-full ${color} ${bg}`}
        >
          {label}
        </span>
      )}

      {/* LIVE badge */}
      {isActive && (
        <span className="flex-shrink-0 text-[8px] bg-white/20 text-white px-xs py-[2px] rounded-full font-extrabold uppercase tracking-widest">
          Live
        </span>
      )}

      {/* Remove button */}
      {onRemoveItem && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onRemoveItem(item.id)
          }}
          title="Remove item"
          className={`flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity bg-transparent border-0 cursor-pointer p-0 ml-2xs ${
            isActive ? 'text-white/60 hover:text-white' : 'text-text-muted hover:text-red-400'
          }`}
        >
          <X size={11} weight="bold" />
        </button>
      )}
    </div>
  )
}

// ─── Main panel ───────────────────────────────────────────────────────────────
export const ServiceFlow: React.FC<ServiceFlowProps> = ({
  items,
  activeId,
  onSelect,
  onReorder,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onAddItem,
  onRemoveItem
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        // Require a 5px move before drag starts — prevents accidental drags on click
        distance: 5
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  )

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((i) => i.id === active.id)
      const newIndex = items.findIndex((i) => i.id === over.id)
      const reordered = arrayMove(items, oldIndex, newIndex)
      onReorder?.(reordered)
    }
  }

  return (
    <div className="flex flex-col h-full bg-background-elevated select-none">
      {/* Header */}
      <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/40 flex items-center justify-between shrink-0">
        <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">
          Service Flow
        </span>
        <div className="flex items-center gap-xs">
          {onUndo && (
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-[3px] text-text-secondary hover:text-action-primary disabled:text-text-muted/30 transition-all bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowCounterClockwise size={12} weight="bold" />
            </button>
          )}
          {onRedo && (
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-[3px] text-text-secondary hover:text-action-primary disabled:text-text-muted/30 transition-all bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowClockwise size={12} weight="bold" />
            </button>
          )}
          {onAddItem && (
            <button
              onClick={onAddItem}
              title="Add new item"
              className="p-[3px] text-text-secondary hover:text-action-primary transition-all bg-transparent border-0 cursor-pointer"
            >
              <Plus size={12} weight="bold" />
            </button>
          )}
          <span className="text-[9px] bg-action-primary/10 text-action-primary px-xs py-[2px] rounded-full font-extrabold tabular-nums">
            {items.length}
          </span>
        </div>
      </div>

      {/* Sortable list */}
      <div className="flex-1 overflow-y-auto p-xs flex flex-col gap-[2px]">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            {items.map((item, index) => (
              <SortableItem
                key={item.id}
                item={item}
                index={index}
                isActive={item.id === activeId}
                onSelect={onSelect}
                onRemoveItem={onRemoveItem}
              />
            ))}
          </SortableContext>
        </DndContext>

        {items.length === 0 && (
          <div className="flex-1 flex flex-col items-center justify-center py-xl gap-xs text-center opacity-50">
            <Presentation size={28} weight="thin" className="text-text-muted" />
            <span className="text-[10px] text-text-muted font-medium">No items in service</span>
            <span className="text-[9px] text-text-muted/70">Click + to add agenda items</span>
          </div>
        )}
      </div>
    </div>
  )
}
