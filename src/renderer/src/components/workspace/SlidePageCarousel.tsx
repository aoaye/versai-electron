import React, { useCallback, useMemo, useRef } from 'react'
import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import type { ProjectSlide } from '../../../../shared/types'
import { resolveSlidePageGroup } from '../../../../shared/textMeasurement'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import { Button } from '../ui'

export interface SlidePageCarouselProps {
  slides: ProjectSlide[]
  activeSlideId: string
  /** Updates preview cue only; must not change serviceFlowStore.activeId. */
  onSelectPage: (slideId: string) => void
}

export const SlidePageCarousel: React.FC<SlidePageCarouselProps> = ({
  slides,
  activeSlideId,
  onSelectPage
}) => {
  const group = useMemo(() => resolveSlidePageGroup(slides, activeSlideId), [slides, activeSlideId])
  const rootRef = useRef<HTMLElement | null>(null)

  const selectRelative = useCallback(
    (delta: number) => {
      if (!group) return
      const nextIndex = Math.min(group.pages.length - 1, Math.max(0, group.pageIndex + delta))
      const next = group.pages[nextIndex]
      if (next && next.id !== activeSlideId) {
        onSelectPage(next.id)
      }
    },
    [activeSlideId, group, onSelectPage]
  )

  const handlers = useMemo(
    () => ({
      ArrowLeft: () => {
        selectRelative(-1)
        return true
      },
      ArrowRight: () => {
        selectRelative(1)
        return true
      },
      Escape: () => {
        const active = document.activeElement
        if (active instanceof HTMLElement) {
          active.blur()
        } else {
          rootRef.current?.blur()
        }
        return true
      }
    }),
    [selectRelative]
  )

  const scopeProps = useKeyboardScope('slide-page-carousel', handlers)
  const scopeRef = scopeProps.ref
  const setRef = useCallback(
    (node: HTMLElement | null) => {
      rootRef.current = node
      scopeRef(node)
    },
    [scopeRef]
  )

  if (!group) return null

  const label = `${group.pageIndex + 1} of ${group.pageCount}`
  const atStart = group.pageIndex <= 0
  const atEnd = group.pageIndex >= group.pages.length - 1

  return (
    <div
      data-kbd-scope={scopeProps['data-kbd-scope']}
      tabIndex={scopeProps.tabIndex}
      ref={setRef}
      data-testid="slide-page-carousel"
      role="group"
      aria-label={`Page ${label}`}
      className="flex items-center gap-xs rounded-md border border-border-subtle bg-background-elevated px-xs py-[2px] outline-none focus-visible:ring-2 focus-visible:ring-action-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background"
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Previous page"
        disabled={atStart}
        onClick={() => selectRelative(-1)}
        className="h-auto min-h-0 px-1 py-0.5 text-text-secondary hover:text-text-primary disabled:opacity-40"
      >
        <CaretLeft size={12} weight="bold" />
      </Button>
      <span
        data-testid="slide-page-carousel-indicator"
        className="min-w-[3.5rem] text-center font-mono text-[10px] tabular-nums text-text-secondary"
      >
        {label}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Next page"
        disabled={atEnd}
        onClick={() => selectRelative(1)}
        className="h-auto min-h-0 px-1 py-0.5 text-text-secondary hover:text-text-primary disabled:opacity-40"
      >
        <CaretRight size={12} weight="bold" />
      </Button>
    </div>
  )
}
