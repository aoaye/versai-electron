import React, { useState } from 'react'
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
  DotsSix,
  DotsThreeVertical,
  DotsThree,
  Pencil,
  Copy,
  ArrowUp,
  ArrowDown,
  FileText,
  Trash,
  Video,
  Spinner,
  UploadSimple
} from '@phosphor-icons/react'
import { Button, Dropdown, DropdownItem, Input } from '../ui'
import type { ProjectItem } from '../../../../shared/types'
import { extractDroppedFilePaths, isExternalFileDrag } from '../../utils/fileIngestion'
import { PANE_DENSITY_CLASS } from './paneDensity'

export interface ServiceFlowProps {
  items: ProjectItem[]
  activeId: string
  liveId: string
  onSelect: (id: string) => void
  onDoubleClickItem?: (id: string) => void
  onTiming?: () => void
  onReorder?: (newItems: ProjectItem[]) => void
  onUndo?: () => void
  onRedo?: () => void
  canUndo?: boolean
  canRedo?: boolean
  onBrowseLibrary?: (tab: 'songs' | 'scriptures') => void
  onAddItem?: (
    action: 'song' | 'scripture' | 'presentation' | 'other' | 'media-file' | 'document-file'
  ) => void
  onDropFiles?: (filePaths: string[]) => void | Promise<void>
  onDropUnresolved?: () => void
  onRemoveItem?: (id: string) => void
  onDuplicateItem?: (id: string) => void
  onRenameItem?: (id: string, newTitle: string) => void
  onMoveUp?: (id: string) => void
  onMoveDown?: (id: string) => void
  onEditSong?: (id: string) => void
  onEditNotes?: (id: string) => void
  onClearAll?: () => void
  onApplyTemplate?: () => void
  onSaveTemplate?: () => void
  /** @deprecated Dockview owns visibility — kept for collapse tests until callers drop it. */
  collapsed?: boolean
  /** VRS-061: frequently used songs when the flow is empty */
  suggestedSongs?: { id: string; title: string }[]
  onAddSuggestedSong?: (id: string) => void
  /** VRS-067: last-project (or other) open in progress — chrome stays usable */
  isOpeningProject?: boolean
}

// ─── Per-type metadata ────────────────────────────────────────────────────────
const TYPE_META: Record<ProjectItem['type'], { Icon: React.ElementType; label: string }> = {
  song: { Icon: MusicNote, label: 'Song' },
  scripture: { Icon: BookOpen, label: 'Scripture' },
  presentation: { Icon: Presentation, label: 'Slides' },
  media: { Icon: Video, label: 'Media' },
  other: { Icon: Gear, label: 'Other' }
}

// ─── Sortable row ─────────────────────────────────────────────────────────────
interface SortableItemProps {
  item: ProjectItem
  index: number
  totalItems: number
  isActive: boolean
  isLive: boolean
  onSelect: (id: string) => void
  onDoubleClickItem?: (id: string) => void
  onRemoveItem?: (id: string) => void
  onDuplicateItem?: (id: string) => void
  onRenameItem?: (id: string, newTitle: string) => void
  onMoveUp?: (id: string) => void
  onMoveDown?: (id: string) => void
  onEditSong?: (id: string) => void
  onEditNotes?: (id: string) => void
}

const SortableItem: React.FC<SortableItemProps> = ({
  item,
  index,
  totalItems,
  isActive,
  isLive,
  onSelect,
  onDoubleClickItem,
  onRemoveItem,
  onDuplicateItem,
  onRenameItem,
  onMoveUp,
  onMoveDown,
  onEditSong,
  onEditNotes
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const [editTitle, setEditTitle] = useState(item.title)

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 10 : undefined
  }

  const { Icon, label } = TYPE_META[item.type]

  const handleSaveRename = (): void => {
    if (editTitle.trim() && editTitle.trim() !== item.title) {
      onRenameItem?.(item.id, editTitle.trim())
    } else {
      setEditTitle(item.title)
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      handleSaveRename()
    } else if (e.key === 'Escape') {
      setEditTitle(item.title)
      setIsEditing(false)
    }
  }

  // Build row options dropdown items dynamically based on position
  const dropdownItems: DropdownItem[] = [
    {
      id: 'rename',
      label: 'Rename',
      icon: <Pencil size={12} weight="bold" />,
      onClick: () => {
        setIsEditing(true)
        setEditTitle(item.title)
      }
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: <Copy size={12} weight="bold" />,
      onClick: () => onDuplicateItem?.(item.id)
    }
  ]

  if (index > 0) {
    dropdownItems.push({
      id: 'move-up',
      label: 'Move Up',
      icon: <ArrowUp size={12} weight="bold" />,
      onClick: () => onMoveUp?.(item.id)
    })
  }

  if (index < totalItems - 1) {
    dropdownItems.push({
      id: 'move-down',
      label: 'Move Down',
      icon: <ArrowDown size={12} weight="bold" />,
      onClick: () => onMoveDown?.(item.id)
    })
  }

  if (item.type === 'song' && onEditSong)
    dropdownItems.push({
      id: 'lyrics',
      label: 'Edit lyrics',
      icon: <FileText size={12} />,
      onClick: () => onEditSong(item.id)
    })
  dropdownItems.push({
    id: 'notes',
    label: 'Edit Notes',
    icon: <FileText size={12} weight="bold" />,
    onClick: () => onEditNotes?.(item.id)
  })

  dropdownItems.push({
    id: 'delete',
    label: 'Delete',
    icon: <Trash size={12} weight="bold" />,
    variant: 'danger',
    onClick: () => onRemoveItem?.(item.id)
  })

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => onSelect(item.id)}
      onDoubleClick={(event) => {
        if (
          isEditing ||
          (event.target as Element).closest('button, input, [role="button"], [role="menu"]')
        )
          return
        onDoubleClickItem?.(item.id)
      }}
      className={`group relative flex shrink-0 items-center gap-xs pl-xs pr-2xs min-h-9 rounded-md cursor-pointer transition-colors select-none ${
        isActive
          ? 'bg-action-primary/10 text-action-primary'
          : 'text-text-primary hover:bg-background-secondary'
      } ${isDragging ? 'shadow-md ring-1 ring-action-primary/40' : ''}`}
    >
      <span className="shrink-0 min-w-4 text-right text-[11px] tabular-nums text-text-muted">
        {index + 1}
      </span>
      <span className={isActive ? 'text-action-primary' : 'text-text-secondary'} title={label}>
        <Icon size={15} weight={isActive ? 'fill' : 'regular'} />
      </span>

      {/* Title / Inline Rename */}
      {isEditing ? (
        <Input
          type="text"
          className="flex-1 min-w-0 bg-background text-[11px] font-semibold px-xs py-[2px] h-auto rounded border border-action-primary text-text-primary focus:outline-none"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          onBlur={handleSaveRename}
          onKeyDown={handleKeyDown}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          autoFocus
          aria-label="Rename item"
        />
      ) : (
        <span
          className="text-xs font-medium truncate flex-1 leading-tight"
          title={onDoubleClickItem ? `${item.title} · Double-click to go live` : item.title}
        >
          {item.title}
        </span>
      )}

      {/* Notes Indicator */}
      {item.notes && item.notes.trim() && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="size-6 p-0 text-text-secondary"
          onClick={(event) => {
            event.stopPropagation()
            onEditNotes?.(item.id)
          }}
          title={`Notes: ${item.notes}`}
        >
          <FileText size={14} />
        </Button>
      )}

      {isLive && (
        <span className="shrink-0 rounded px-xs py-0.5 text-[10px] font-semibold bg-status-live/15 text-status-live">
          Live
        </span>
      )}

      {/* Options Dropdown */}
      <div className="shrink-0 flex items-center" onClick={(e) => e.stopPropagation()}>
        <Dropdown
          align="right"
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              title="Item options"
              aria-label="Item options"
              className="size-6 p-0 rounded text-text-secondary hover:text-text-primary"
            >
              <DotsThreeVertical size={13} weight="bold" />
            </Button>
          }
          items={dropdownItems}
        />
      </div>

      {/* Drag handle — to the right of options, with enough space */}
      <div
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 flex items-center justify-center w-5 h-7 rounded cursor-grab active:cursor-grabbing text-text-muted hover:text-text-primary"
        aria-label={`Reorder ${item.title}`}
        title="Drag to reorder"
      >
        <DotsSix size={14} weight="bold" />
      </div>
    </div>
  )
}

// ─── Main panel ───────────────────────────────────────────────────────────────
export const ServiceFlow: React.FC<ServiceFlowProps> = ({
  items,
  activeId,
  liveId,
  onSelect,
  onDoubleClickItem,
  onTiming,
  onReorder,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onAddItem,
  onBrowseLibrary,
  onDropFiles,
  onDropUnresolved,
  onRemoveItem,
  onDuplicateItem,
  onRenameItem,
  onMoveUp,
  onMoveDown,
  onEditSong,
  onEditNotes,
  onClearAll,
  onApplyTemplate,
  onSaveTemplate,
  collapsed = false,
  suggestedSongs = [],
  onAddSuggestedSong,
  isOpeningProject = false
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  )

  const [isDraggingOver, setIsDraggingOver] = useState(false)

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((i) => i.id === active.id)
      const newIndex = items.findIndex((i) => i.id === over.id)
      const reordered = arrayMove(items, oldIndex, newIndex)
      onReorder?.(reordered)
    }
  }

  const handleExternalDragOver = (e: React.DragEvent): void => {
    if (!onDropFiles || !isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    if (!isDraggingOver) setIsDraggingOver(true)
  }

  const handleExternalDragLeave = (e: React.DragEvent): void => {
    if (!isDraggingOver) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDraggingOver(false)
    }
  }

  const handleExternalDrop = (e: React.DragEvent): void => {
    if (!onDropFiles || !isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(false)
    const { hasFiles, filePaths, unresolvedCount } = extractDroppedFilePaths(e.dataTransfer)
    if (!hasFiles) return
    if (filePaths.length > 0) {
      void onDropFiles(filePaths)
    } else if (unresolvedCount > 0) {
      onDropUnresolved?.()
    }
  }

  return (
    <div
      data-testid="service-flow"
      onDragOver={handleExternalDragOver}
      onDragLeave={handleExternalDragLeave}
      onDrop={handleExternalDrop}
      className="@container relative flex h-full min-h-0 w-full flex-col bg-background-elevated select-none"
    >
      {isDraggingOver && (
        <div
          data-testid="service-flow-drop-overlay"
          className="absolute inset-0 z-40 bg-action-primary/20 backdrop-blur-xs border-2 border-dashed border-action-primary rounded-lg flex flex-col items-center justify-center text-action-primary pointer-events-none"
        >
          <UploadSimple size={36} weight="bold" />
          <span className="text-xs font-bold mt-xs">Drop Files to Add to Agenda</span>
          <span className="text-[10px] text-text-secondary mt-0.5">
            Media, presentations, PDFs, or lyrics
          </span>
        </div>
      )}
      {/* Toolbar — actions only; panel title lives on Dockview tab (VRS-196) */}
      <div className="px-xs py-1 border-b border-border-subtle shrink-0">
        <div className="flex items-center gap-0.5">
          {isOpeningProject && (
            <span
              className="text-[11px] truncate text-action-primary"
              data-testid="opening-project-indicator"
            >
              <span className={PANE_DENSITY_CLASS.compactOnly}>Opening…</span>
              <span className={PANE_DENSITY_CLASS.comfortableOnly}>Opening project…</span>
            </span>
          )}
          {onUndo && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="size-6 p-0 text-text-secondary disabled:opacity-40"
            >
              <ArrowCounterClockwise size={12} weight="bold" />
            </Button>
          )}
          {onRedo && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="size-6 p-0 text-text-secondary disabled:opacity-40"
            >
              <ArrowClockwise size={12} weight="bold" />
            </Button>
          )}
          {onAddItem && (
            <Dropdown
              align="left"
              className="order-first mr-auto"
              trigger={
                <Button
                  variant="ghost"
                  size="sm"
                  title="Add new item"
                  aria-label="Add new item"
                  className="gap-1 h-7 px-xs text-xs text-action-primary hover:bg-action-primary/10"
                >
                  <Plus size={14} weight="bold" /> Add item
                </Button>
              }
              items={[
                ...(onBrowseLibrary
                  ? [
                      {
                        id: 'browse-songs',
                        label: 'Choose a song…',
                        icon: <MusicNote size={14} />,
                        onClick: () => onBrowseLibrary('songs')
                      },
                      {
                        id: 'browse-scriptures',
                        label: 'Choose scripture…',
                        icon: <BookOpen size={14} />,
                        onClick: () => onBrowseLibrary('scriptures')
                      }
                    ]
                  : []),
                {
                  id: 'add-media-file',
                  label: 'Add Media File…',
                  icon: <Video size={12} weight="bold" className="text-emerald-400" />,
                  onClick: () => onAddItem('media-file')
                },
                {
                  id: 'add-document-file',
                  label: 'Add Presentation / Document…',
                  icon: <FileText size={12} weight="bold" className="text-sky-400" />,
                  onClick: () => onAddItem('document-file')
                }
              ]}
            />
          )}
          {(onClearAll || onApplyTemplate || onSaveTemplate) && (
            <Dropdown
              align="right"
              trigger={
                <Button
                  variant="ghost"
                  size="sm"
                  title="Timeline options"
                  aria-label="Timeline options"
                  className="size-6 p-0 text-text-secondary"
                >
                  <DotsThree size={14} weight="bold" />
                </Button>
              }
              items={[
                ...(onApplyTemplate
                  ? [
                      {
                        id: 'apply-template',
                        label: 'Apply Service Template...',
                        icon: <FileText size={12} weight="bold" />,
                        onClick: onApplyTemplate
                      }
                    ]
                  : []),
                ...(onSaveTemplate
                  ? [
                      {
                        id: 'save-template',
                        label: 'Save Layout as Template...',
                        icon: <Copy size={12} weight="bold" />,
                        onClick: onSaveTemplate
                      }
                    ]
                  : []),
                ...(onClearAll
                  ? [
                      {
                        id: 'clear-all',
                        label: 'Clear All Items',
                        icon: <Trash size={12} weight="bold" />,
                        variant: 'danger' as const,
                        onClick: onClearAll
                      }
                    ]
                  : [])
              ]}
            />
          )}
          <span
            className="hidden @[320px]:inline px-xs text-[11px] tabular-nums text-text-muted"
            title={`${items.length} agenda items`}
          >
            {items.length}
          </span>
        </div>
      </div>

      {onTiming && !collapsed && items.length > 0 && (
        <Button variant="ghost" size="xs" className="shrink-0 self-start mx-xs" onClick={onTiming}>
          Running order
        </Button>
      )}
      {!collapsed && (
        <div
          className={`flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto ${PANE_DENSITY_CLASS.padding}`}
        >
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              {items.map((item, index) => (
                <SortableItem
                  key={item.id}
                  item={item}
                  index={index}
                  totalItems={items.length}
                  isActive={item.id === activeId}
                  isLive={item.id === liveId}
                  onSelect={onSelect}
                  onDoubleClickItem={onDoubleClickItem}
                  onRemoveItem={onRemoveItem}
                  onDuplicateItem={onDuplicateItem}
                  onRenameItem={onRenameItem}
                  onMoveUp={onMoveUp}
                  onMoveDown={onMoveDown}
                  onEditSong={onEditSong}
                  onEditNotes={onEditNotes}
                />
              ))}
            </SortableContext>
          </DndContext>

          {isOpeningProject && items.length === 0 && (
            <div
              className="flex-1 flex flex-col items-center justify-center py-2xs gap-3xs text-center"
              data-testid="opening-project-empty"
            >
              <Spinner size={22} className="text-action-primary animate-spin" />
              <span className="text-[10px] text-text-muted font-medium">Opening project…</span>
            </div>
          )}

          {!isOpeningProject && items.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center py-2xs gap-3xs text-center">
              <span className="text-xs text-text-secondary font-medium">No items in service</span>
              <span className="text-[11px] text-text-muted">Use + to add an item</span>
              {suggestedSongs.length > 0 && onAddSuggestedSong && (
                <div className="mt-sm w-full max-w-[220px] px-sm flex flex-col gap-2xs text-left">
                  <span className="text-[8px] font-bold uppercase tracking-wide text-text-muted">
                    Frequently used
                  </span>
                  {suggestedSongs.slice(0, 5).map((song) => (
                    <Button
                      key={song.id}
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onAddSuggestedSong(song.id)}
                      className="w-full h-auto truncate justify-start text-left px-2xs py-[3px] rounded-sm text-[9px] font-medium border border-border-subtle bg-background-elevated hover:border-action-primary/40 text-text-primary"
                    >
                      {song.title}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
