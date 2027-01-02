import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowsOutSimple,
  Columns,
  Magnet,
  Rows
} from '@phosphor-icons/react'
import {
  alignItems,
  createCanvasTransform,
  distributeItems,
  selectionBounds,
  transformRotation,
  zoomToFit,
  type AlignMode,
  type DistributeAxis,
  type HitTestTarget,
  type SafeAreaInsets,
  type SnapGuide
} from '@shared/designCanvas'
import type { Transform } from '@shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { CanvasOverlays } from './CanvasOverlays'
import { useCanvasElementSelection } from './useCanvasElementSelection'
import { useCanvasPointerGestures } from './useCanvasPointerGestures'

export interface InteractiveBoxItem {
  id: string
  transform: Transform
  zIndex: number
  locked?: boolean
  groupId?: string
}

export interface InteractiveBoxRenderContext {
  transform: Transform
  selected: boolean
  rotation: number
}

export interface InteractiveBoxInspectorContext {
  primaryId: string | null
  primaryTransform: Transform | null
  commitTransform: (next: Transform) => void
  selectedCount: number
}

export interface InteractiveBoxCanvasProps<TItem extends InteractiveBoxItem> {
  items: readonly TItem[]
  referenceWidth: number
  referenceHeight: number
  onCommitTransforms: (transforms: ReadonlyMap<string, Transform>) => void
  guides?: readonly SnapGuide[]
  safeArea?: SafeAreaInsets | null
  className?: string
  hostClassName?: string
  stageStyle?: React.CSSProperties
  selectionRef?: React.MutableRefObject<ReturnType<typeof useCanvasElementSelection> | null>
  gestureCancelRef?: React.MutableRefObject<(() => void) | null>
  onSelectionChange?: (selectedIds: string[], primaryId: string | null) => void
  externalSelectionIds?: readonly string[] | null
  snapEnabled?: boolean
  onSnapEnabledChange?: (enabled: boolean) => void
  showSnapToggle?: boolean
  allowRotation?: boolean
  readOnly?: boolean
  fillAvailableHeight?: boolean
  canvasTestId?: string
  stageTestId?: string
  zoomTestId?: string
  canvasAriaLabel?: string
  stopKeyDownPropagation?: boolean
  focusHostOnPointerDown?: boolean
  getItemProps?: (
    item: TItem,
    ctx: InteractiveBoxRenderContext
  ) => React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>
  renderItem: (item: TItem, ctx: InteractiveBoxRenderContext) => React.ReactNode
  renderInspector?: (ctx: InteractiveBoxInspectorContext) => React.ReactNode
}

/**
 * Shared interactive 2D box canvas for slide elements, display template regions,
 * and stage profile widgets. Composes selection, pointer gestures, snap/align/distribute,
 * zoom/pan, keyboard nudging, and selection overlays.
 */
export function InteractiveBoxCanvas<TItem extends InteractiveBoxItem>({
  items,
  referenceWidth,
  referenceHeight,
  onCommitTransforms,
  guides = [],
  safeArea = null,
  className,
  hostClassName,
  stageStyle,
  selectionRef,
  gestureCancelRef,
  onSelectionChange,
  externalSelectionIds,
  snapEnabled: snapEnabledProp,
  onSnapEnabledChange,
  showSnapToggle = false,
  allowRotation = true,
  readOnly = false,
  fillAvailableHeight = false,
  canvasTestId = 'interactive-box-canvas',
  stageTestId = 'interactive-box-canvas-stage',
  zoomTestId = 'canvas-zoom',
  canvasAriaLabel = 'Interactive design canvas',
  stopKeyDownPropagation = false,
  focusHostOnPointerDown = false,
  getItemProps,
  renderItem,
  renderInspector
}: InteractiveBoxCanvasProps<TItem>): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 640, height: 360 })
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [snapLocal, setSnapLocal] = useState(true)
  const snapEnabled = snapEnabledProp ?? snapLocal
  const setSnapEnabled = onSnapEnabledChange ?? setSnapLocal
  const selection = useCanvasElementSelection()

  useEffect(() => {
    if (selectionRef) selectionRef.current = selection
  }, [selection, selectionRef])

  useEffect(() => {
    if (!externalSelectionIds) return
    const key = externalSelectionIds.join(',')
    const currentKey = selection.selectedIds.join(',')
    if (key !== currentKey) {
      if (externalSelectionIds.length === 0) selection.clear()
      else selection.selectMany([...externalSelectionIds])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional external sync
  }, [externalSelectionIds])

  const onSelectionChangeRef = useRef(onSelectionChange)
  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange
  }, [onSelectionChange])

  useEffect(() => {
    onSelectionChangeRef.current?.(selection.selectedIds, selection.primaryId)
  }, [selection.primaryId, selection.selectedIds])

  useEffect(() => {
    const node = hostRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const applySize = (width: number, height: number): void => {
      if (width < 2 || height < 2) return
      setSize({ width, height })
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      applySize(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(node)
    applySize(node.clientWidth, node.clientHeight)
    return () => observer.disconnect()
  }, [])

  const canvas = useMemo(
    () =>
      createCanvasTransform({
        viewportWidth: size.width,
        viewportHeight: size.height,
        referenceWidth,
        referenceHeight,
        zoom,
        panX: pan.x,
        panY: pan.y
      }),
    [size, referenceWidth, referenceHeight, zoom, pan]
  )

  const itemsById = useMemo(() => {
    const map = new Map<string, TItem>()
    for (const item of items) {
      map.set(item.id, item)
    }
    return map
  }, [items])

  const transformsById = useMemo(() => {
    const map = new Map<string, Transform>()
    for (const item of items) {
      map.set(item.id, item.transform)
    }
    return map
  }, [items])

  const targets: HitTestTarget[] = useMemo(
    () =>
      items.map((item) => ({
        id: item.id,
        x: item.transform.x,
        y: item.transform.y,
        w: item.transform.w,
        h: item.transform.h,
        ...(allowRotation && item.transform.rotation !== undefined
          ? { rotation: item.transform.rotation }
          : {}),
        zIndex: item.zIndex,
        locked: Boolean(item.locked),
        ...(item.groupId ? { groupId: item.groupId } : {})
      })),
    [items, allowRotation]
  )

  const noopCommit = useCallback(() => {
    /* read-only */
  }, [])

  const gestures = useCanvasPointerGestures({
    canvas,
    targets,
    transformsById,
    selectedIds: selection.selectedIds,
    onSelect: selection.select,
    onSelectMany: selection.selectMany,
    onClearSelection: selection.clear,
    onCommitTransforms: readOnly ? noopCommit : onCommitTransforms,
    onPan: (dx, dy) => setPan((current) => ({ x: current.x + dx, y: current.y + dy })),
    guides,
    safeArea,
    snapEnabled,
    snapModifierDisables: true
  })

  useEffect(() => {
    if (gestureCancelRef) gestureCancelRef.current = gestures.cancelGesture
  }, [gestureCancelRef, gestures.cancelGesture])

  const cancelGesture = gestures.cancelGesture
  const activeGestureKind = gestures.gesture

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (readOnly) return
      if (event.key === 'Escape' && activeGestureKind !== 'idle') {
        event.preventDefault()
        if (stopKeyDownPropagation) event.stopPropagation()
        cancelGesture()
        return
      }
      if (selection.selectedCount === 0) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, [contenteditable="true"]')
      ) {
        return
      }

      const step = event.shiftKey ? 5 : 1
      let dx = 0
      let dy = 0
      if (event.key === 'ArrowLeft') dx = -step
      else if (event.key === 'ArrowRight') dx = step
      else if (event.key === 'ArrowUp') dy = -step
      else if (event.key === 'ArrowDown') dy = step
      else return

      event.preventDefault()
      if (stopKeyDownPropagation) event.stopPropagation()
      const next = new Map<string, Transform>()
      for (const id of selection.selectedIds) {
        const current = transformsById.get(id)
        if (!current || itemsById.get(id)?.locked) continue
        next.set(id, { ...current, x: current.x + dx, y: current.y + dy })
      }
      if (next.size > 0) onCommitTransforms(next)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeGestureKind,
    cancelGesture,
    itemsById,
    onCommitTransforms,
    readOnly,
    selection.selectedCount,
    selection.selectedIds,
    stopKeyDownPropagation,
    transformsById
  ])

  const resolvedTransforms = useMemo(() => {
    const map = new Map(transformsById)
    for (const [id, transform] of Object.entries(gestures.preview.transforms)) {
      map.set(id, transform)
    }
    return map
  }, [transformsById, gestures.preview.transforms])

  const selectedTargets = useMemo((): HitTestTarget[] => {
    const result: HitTestTarget[] = []
    for (const id of selection.selectedIds) {
      const transform = resolvedTransforms.get(id)
      const item = itemsById.get(id)
      if (!transform || !item) continue
      result.push({
        id,
        x: transform.x,
        y: transform.y,
        w: transform.w,
        h: transform.h,
        ...(allowRotation ? { rotation: transform.rotation } : {}),
        zIndex: item.zIndex,
        locked: Boolean(item.locked)
      })
    }
    return result
  }, [selection.selectedIds, resolvedTransforms, itemsById, allowRotation])

  const selectionViewport = useMemo(() => {
    if (selectedTargets.length === 0) return null
    if (selectedTargets.length === 1) {
      const target = selectedTargets[0]!
      const rect = canvas.docRectToViewport(target)
      return {
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        rotation: allowRotation ? transformRotation(target) : 0
      }
    }
    const bounds = selectionBounds(selectedTargets)
    if (!bounds) return null
    const rect = canvas.docRectToViewport(bounds)
    return { x: rect.x, y: rect.y, w: rect.w, h: rect.h, rotation: 0 }
  }, [selectedTargets, canvas, allowRotation])

  const primaryTransform =
    selection.primaryId !== null ? (resolvedTransforms.get(selection.primaryId) ?? null) : null

  const commitInspector = useCallback(
    (next: Transform) => {
      if (readOnly || !selection.primaryId) return
      onCommitTransforms(new Map([[selection.primaryId, next]]))
    },
    [onCommitTransforms, readOnly, selection.primaryId]
  )

  const runAlign = (mode: AlignMode): void => {
    if (readOnly) return
    const alignable = selectedTargets.map((target) => ({
      id: target.id,
      x: target.x,
      y: target.y,
      w: target.w,
      h: target.h,
      locked: target.locked
    }))
    const aligned = alignItems(alignable, mode)
    const next = new Map<string, Transform>()
    for (const item of aligned) {
      const current = transformsById.get(item.id)
      if (!current) continue
      next.set(item.id, { ...current, x: item.x, y: item.y })
    }
    if (next.size > 0) onCommitTransforms(next)
  }

  const runDistribute = (axis: DistributeAxis): void => {
    if (readOnly) return
    const distributable = selectedTargets.map((target) => ({
      id: target.id,
      x: target.x,
      y: target.y,
      w: target.w,
      h: target.h,
      locked: target.locked
    }))
    const distributed = distributeItems(distributable, axis)
    const next = new Map<string, Transform>()
    for (const item of distributed) {
      const current = transformsById.get(item.id)
      if (!current) continue
      next.set(item.id, { ...current, x: item.x, y: item.y })
    }
    if (next.size > 0) onCommitTransforms(next)
  }

  const fit = (): void => {
    setZoom(zoomToFit(size.width, size.height, referenceWidth, referenceHeight, 24))
    setPan({ x: 0, y: 0 })
  }

  const resolvedStageStyle: React.CSSProperties = {
    position: 'absolute',
    left: canvas.stage.x,
    top: canvas.stage.y,
    width: canvas.stage.w,
    height: canvas.stage.h,
    overflow: 'hidden',
    ...stageStyle
  }

  const primaryItemLocked = Boolean(
    selection.primaryId !== null && itemsById.get(selection.primaryId)?.locked
  )

  return (
    <div className={`flex w-full flex-col gap-sm ${className ?? ''}`}>
      <div className="flex flex-wrap items-center gap-2xs">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
          aria-label="Zoom out"
        >
          −
        </Button>
        <span className="text-[10px] tabular-nums text-text-secondary" data-testid={zoomTestId}>
          {Math.round(zoom * 100)}%
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
          aria-label="Zoom in"
        >
          +
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          aria-label="Fit to canvas"
          title="Fit to canvas"
          onClick={fit}
        >
          <ArrowsOutSimple size={12} />
        </Button>
        {showSnapToggle ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={`h-6 px-xs text-[10px] gap-1 ${snapEnabled ? 'bg-action-primary/15 text-action-primary' : ''}`}
            data-testid="toggle-snap"
            aria-pressed={snapEnabled}
            title={snapEnabled ? 'Snap on' : 'Snap off'}
            onClick={() => setSnapEnabled(!snapEnabled)}
          >
            <Magnet size={12} weight={snapEnabled ? 'fill' : 'regular'} />
            <span>Snap</span>
          </Button>
        ) : null}
        <div className="mx-xs h-4 w-px bg-border-subtle" />
        {(
          [
            ['left', 'Align left', <AlignLeft key="left" size={12} />],
            ['center', 'Align center', <AlignCenterHorizontal key="center" size={12} />],
            ['right', 'Align right', <AlignRight key="right" size={12} />],
            ['top', 'Align top', <AlignTop key="top" size={12} />],
            ['middle', 'Align middle', <AlignCenterVertical key="middle" size={12} />],
            ['bottom', 'Align bottom', <AlignBottom key="bottom" size={12} />]
          ] as const
        ).map(([mode, label, icon]) => (
          <Button
            key={mode}
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0"
            disabled={readOnly || selection.selectedCount < 1}
            aria-label={label}
            title={label}
            onClick={() => runAlign(mode)}
          >
            {icon}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          disabled={readOnly || selection.selectedCount < 3}
          aria-label="Distribute horizontally"
          title="Distribute horizontally"
          onClick={() => runDistribute('horizontal')}
        >
          <Columns size={12} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          disabled={readOnly || selection.selectedCount < 3}
          aria-label="Distribute vertically"
          title="Distribute vertically"
          onClick={() => runDistribute('vertical')}
        >
          <Rows size={12} />
        </Button>
      </div>

      <div
        className={
          fillAvailableHeight
            ? 'flex w-full flex-1 min-h-0'
            : 'flex w-full flex-wrap gap-md items-start'
        }
      >
        <div
          ref={hostRef}
          data-testid={canvasTestId}
          role="application"
          tabIndex={focusHostOnPointerDown ? 0 : undefined}
          aria-label={canvasAriaLabel}
          className={
            hostClassName ??
            'relative h-[360px] w-full max-w-[640px] flex-1 overflow-hidden rounded border border-border bg-background-secondary touch-none select-none outline-none'
          }
          style={{ cursor: gestures.gesture === 'pan' ? 'grabbing' : 'default' }}
          onPointerDown={(event) => {
            if (focusHostOnPointerDown) hostRef.current?.focus()
            gestures.onPointerDown(event)
          }}
          onPointerMove={gestures.onPointerMove}
          onPointerUp={gestures.onPointerUp}
          onPointerCancel={gestures.onPointerCancel}
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) return
            event.preventDefault()
            const factor = event.deltaY > 0 ? 0.9 : 1.1
            setZoom((z) => Math.min(4, Math.max(0.25, z * factor)))
          }}
        >
          <div style={resolvedStageStyle} data-testid={stageTestId}>
            {[...items]
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((item) => {
                const transform = resolvedTransforms.get(item.id) ?? item.transform
                const rotation = allowRotation ? transformRotation(transform) : 0
                const selected = selection.isSelected(item.id)
                const extraProps = getItemProps?.(item, { transform, selected, rotation }) ?? {}
                const { style: extraStyle, className: extraClassName, ...restProps } = extraProps
                return (
                  <div
                    key={item.id}
                    {...restProps}
                    className={`absolute ${extraClassName ?? ''}`}
                    style={{
                      left: `${transform.x}%`,
                      top: `${transform.y}%`,
                      width: `${transform.w}%`,
                      height: `${transform.h}%`,
                      transform:
                        allowRotation && rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
                      transformOrigin:
                        allowRotation && rotation !== 0 ? 'center center' : undefined,
                      outline: selected ? '1px solid rgba(59,130,246,0.5)' : undefined,
                      ...extraStyle
                    }}
                  >
                    {renderItem(item, { transform, selected, rotation })}
                  </div>
                )
              })}
          </div>

          <CanvasOverlays
            canvas={canvas}
            guides={guides}
            safeArea={safeArea}
            snapActive={gestures.preview.snapActive}
            marquee={gestures.preview.marquee}
            selectionViewport={selectionViewport}
            showHandles={!readOnly && selection.selectedCount === 1 && !primaryItemLocked}
            showRotateHandle={allowRotation}
          />
        </div>

        {renderInspector?.({
          primaryId: selection.primaryId,
          primaryTransform,
          commitTransform: commitInspector,
          selectedCount: selection.selectedCount
        })}
      </div>
    </div>
  )
}
