import React, { useState } from 'react'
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
import { DotsSix } from '@phosphor-icons/react'

interface LeftPanelStackProps {
  renderServiceFlow: (dragHandle: React.ReactNode) => React.ReactNode
  renderLibraryBrowser: (dragHandle: React.ReactNode) => React.ReactNode
}

interface SortablePanelProps {
  id: string
  children: (dragHandleProps: Record<string, unknown>) => React.ReactNode
}

const SortablePanel: React.FC<SortablePanelProps> = ({ id, children }) => {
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
      className="flex-1 min-h-[150px] min-w-0 overflow-hidden flex flex-col relative border-b border-border-subtle last:border-b-0"
    >
      {children(dragHandleProps)}
    </div>
  )
}

export const LeftPanelStack: React.FC<LeftPanelStackProps> = ({
  renderServiceFlow,
  renderLibraryBrowser
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5
      }
    })
  )

  const [order, setOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('versai-left-panel-order')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (
          Array.isArray(parsed) &&
          parsed.includes('service-flow') &&
          parsed.includes('library-browser')
        ) {
          return parsed
        }
      }
    } catch (e) {
      console.error(e)
    }
    return ['service-flow', 'library-browser']
  })

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = order.indexOf(active.id as string)
      const newIndex = order.indexOf(over.id as string)
      const newOrder = arrayMove(order, oldIndex, newIndex)
      setOrder(newOrder)
      localStorage.setItem('versai-left-panel-order', JSON.stringify(newOrder))
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0 min-w-0 overflow-hidden bg-background-elevated">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          {order.map((id) => (
            <SortablePanel key={id} id={id}>
              {(dragHandleProps) => {
                const dragHandle = (
                  <button
                    {...dragHandleProps}
                    type="button"
                    className="cursor-grab active:cursor-grabbing p-[2px] text-text-muted hover:text-text-primary transition-colors flex items-center bg-transparent border-0 focus:outline-none"
                    title="Drag to reorder panels"
                  >
                    <DotsSix size={14} weight="bold" />
                  </button>
                )

                return id === 'service-flow'
                  ? renderServiceFlow(dragHandle)
                  : renderLibraryBrowser(dragHandle)
              }}
            </SortablePanel>
          ))}
        </SortableContext>
      </DndContext>
    </div>
  )
}
