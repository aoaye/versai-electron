import React from 'react'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CaretDown, CaretRight, DotsSix } from '@phosphor-icons/react'
import {
  applyVisibleLeftPanelReorder,
  LEFT_PANEL_LABELS,
  normalizeLeftPanelCollapsed,
  normalizeLeftPanelOrder,
  visibleLeftPanelOrder
} from '../../../../shared/leftPanelStack'
import type { LeftPanelId } from '../../../../shared/types'
import { useSettingsStore } from '../../stores'
import { Button } from '../ui'

export interface LeftPanelChrome {
  dragHandle: React.ReactNode
  collapseControl: React.ReactNode
  collapsed: boolean
}

interface LeftPanelStackProps {
  renderServiceFlow: (chrome: LeftPanelChrome) => React.ReactNode
  renderLibraryBrowser: (chrome: LeftPanelChrome) => React.ReactNode
  renderLiveTranscript: (chrome: LeftPanelChrome) => React.ReactNode
}

interface SortablePanelProps {
  id: LeftPanelId
  collapsed: boolean
  children: (dragHandleProps: Record<string, unknown>) => React.ReactNode
}

const SortablePanel: React.FC<SortablePanelProps> = ({ id, collapsed, children }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 20 : undefined
  }

  const dragHandleProps = {
    ...attributes,
    ...listeners
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`left-panel-${id}`}
      data-collapsed={collapsed ? 'true' : 'false'}
      className={`${
        collapsed ? 'shrink-0 min-h-0' : 'flex-1 min-h-[150px]'
      } min-w-0 overflow-hidden flex flex-col relative border-b border-border-subtle last:border-b-0`}
    >
      {children(dragHandleProps)}
    </div>
  )
}

export const LeftPanelStack: React.FC<LeftPanelStackProps> = ({
  renderServiceFlow,
  renderLibraryBrowser,
  renderLiveTranscript
}) => {
  const order = normalizeLeftPanelOrder(useSettingsStore((s) => s.leftPanelOrder))
  const collapsedMap = normalizeLeftPanelCollapsed(useSettingsStore((s) => s.leftPanelCollapsed))
  const liveTranscriptVisible = useSettingsStore((s) => s.liveTranscriptVisible)
  const setLeftPanelOrder = useSettingsStore((s) => s.setLeftPanelOrder)
  const setLeftPanelCollapsed = useSettingsStore((s) => s.setLeftPanelCollapsed)

  const visibleOrder = visibleLeftPanelOrder(order, liveTranscriptVisible !== false)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5
      }
    })
  )

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = visibleOrder.indexOf(active.id as LeftPanelId)
    const newIndex = visibleOrder.indexOf(over.id as LeftPanelId)
    if (oldIndex < 0 || newIndex < 0) return
    const newVisible = arrayMove(visibleOrder, oldIndex, newIndex)
    void setLeftPanelOrder(applyVisibleLeftPanelReorder(order, newVisible))
  }

  const renderPane = (id: LeftPanelId, chrome: LeftPanelChrome): React.ReactNode => {
    if (id === 'service-flow') return renderServiceFlow(chrome)
    if (id === 'library-browser') return renderLibraryBrowser(chrome)
    return renderLiveTranscript(chrome)
  }

  return (
    <div className="flex flex-col h-full min-h-0 min-w-0 overflow-hidden bg-background-elevated">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={visibleOrder} strategy={verticalListSortingStrategy}>
          {visibleOrder.map((id) => {
            const collapsed = collapsedMap[id] ?? false
            const label = LEFT_PANEL_LABELS[id]
            return (
              <SortablePanel key={id} id={id} collapsed={collapsed}>
                {(dragHandleProps) => {
                  const dragHandle = (
                    <Button
                      {...dragHandleProps}
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="cursor-grab active:cursor-grabbing p-[2px] h-auto min-h-0 text-text-muted hover:text-text-primary transition-colors flex items-center bg-transparent border-0 focus:outline-none"
                      title="Drag to reorder panels"
                    >
                      <DotsSix size={14} weight="bold" />
                    </Button>
                  )

                  const collapseControl = (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="p-[2px] h-auto min-h-0 text-text-muted hover:text-text-primary transition-colors flex items-center bg-transparent border-0 focus:outline-none"
                      aria-expanded={!collapsed}
                      aria-label={collapsed ? `Expand ${label}` : `Collapse ${label}`}
                      data-testid={`left-panel-collapse-${id}`}
                      title={collapsed ? `Expand ${label}` : `Collapse ${label}`}
                      onClick={() => {
                        void setLeftPanelCollapsed(id, !collapsed)
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      {collapsed ? (
                        <CaretRight size={12} weight="bold" />
                      ) : (
                        <CaretDown size={12} weight="bold" />
                      )}
                    </Button>
                  )

                  return renderPane(id, { dragHandle, collapseControl, collapsed })
                }}
              </SortablePanel>
            )
          })}
        </SortableContext>
      </DndContext>
    </div>
  )
}
