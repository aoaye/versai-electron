import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import {
  isOperatorGroupId,
  resolveElementStyles,
  type NativeDeckDocument,
  type NativeElement,
  type NativeSlide,
  type Transform
} from '@shared/slideDocuments'
import { toLocalFileUrl } from '../../../../shared/utils'
import { Button } from '@/components/ui/Button'
import { measureAuthoredOverflowFromGeometry } from '@shared/slideDocuments'
import { renderRichTextDocument } from '../../utils/renderRichTextDocument'
import {
  renderNativeImage,
  renderNativeShape,
  renderNativeVideoPlaceholder
} from '../../utils/renderNativeElements'
import { CanvasOverlays } from './CanvasOverlays'
import { TransformInspector } from './TransformInspector'
import { useCanvasElementSelection } from './useCanvasElementSelection'
import { useCanvasPointerGestures } from './useCanvasPointerGestures'

export interface DesignCanvasProps {
  slide: NativeSlide
  /** When provided, named style refs are resolved for on-canvas rendering while editing. */
  document?: NativeDeckDocument
  referenceWidth: number
  referenceHeight: number
  onCommitTransforms: (transforms: ReadonlyMap<string, Transform>) => void
  guides?: readonly SnapGuide[]
  safeArea?: SafeAreaInsets | null
  className?: string
  /** Exposed for tests / parent Escape handling. */
  selectionRef?: React.MutableRefObject<ReturnType<typeof useCanvasElementSelection> | null>
  gestureCancelRef?: React.MutableRefObject<(() => void) | null>
  onSelectionChange?: (selectedIds: string[], primaryId: string | null) => void
  /** Select element ids from layers panel (includes locked). */
  externalSelectionIds?: readonly string[] | null
  onRelinkAsset?: (elementId: string) => void
  assetExists?: (path: string) => boolean
}

function elementLabel(element: NativeElement): string {
  if (element.name?.trim()) return element.name.trim()
  if (element.kind === 'richText') {
    const text = element.content.blocks
      .map((block) => block.spans.map((span) => span.text).join(''))
      .join(' ')
      .trim()
    return text.slice(0, 40) || 'Text'
  }
  if (element.kind === 'image') return 'Image'
  if (element.kind === 'video') return 'Video'
  return `Shape (${element.shapeType})`
}

function renderElementContent(
  element: NativeElement,
  referenceWidth: number,
  referenceHeight: number,
  options: {
    onRelinkAsset?: (elementId: string) => void
    assetExists?: (path: string) => boolean
    document?: NativeDeckDocument
  }
): React.ReactNode {
  if (element.kind === 'image') {
    return renderNativeImage(element, {
      assetExists: options.assetExists,
      showMissingChrome: true,
      onRelink: options.onRelinkAsset
    })
  }
  if (element.kind === 'video') {
    return renderNativeVideoPlaceholder(element, {
      assetExists: options.assetExists,
      showMissingChrome: true,
      onRelink: options.onRelinkAsset
    })
  }
  const resolved = options.document ? resolveElementStyles(options.document, element) : {}
  if (element.kind === 'shape') {
    const boxStyle = resolved.boxStyle ?? element.boxStyle
    return renderNativeShape({ ...element, boxStyle })
  }
  if (element.kind !== 'richText') return null
  const textStyle = resolved.textStyle ?? element.textStyle
  const boxStyle = resolved.boxStyle ?? element.boxStyle
  const overflow = measureAuthoredOverflowFromGeometry(
    element.content,
    textStyle,
    boxStyle,
    Math.max(40, (element.transform.w / 100) * referenceWidth),
    Math.max(24, (element.transform.h / 100) * referenceHeight)
  )
  const text = element.content.blocks
    .map((block) => block.spans.map((span) => span.text).join(''))
    .join('\n')
  return (
    <div className="relative h-full w-full overflow-hidden text-[11px] font-semibold leading-tight">
      {renderRichTextDocument(element.content, {
        textStyle: textStyle ?? { color: '#ffffff' },
        boxStyle,
        withBox: true,
        fontScale: overflow.scale,
        className: 'h-full w-full text-center',
        style: { color: textStyle?.color || '#ffffff' }
      })}
      {!text.trim() ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-white/50">
          Text
        </span>
      ) : null}
    </div>
  )
}

export function DesignCanvas({
  slide,
  document,
  referenceWidth,
  referenceHeight,
  onCommitTransforms,
  guides = [],
  safeArea = { top: 5, right: 5, bottom: 5, left: 5 },
  className,
  selectionRef,
  gestureCancelRef,
  onSelectionChange,
  externalSelectionIds,
  onRelinkAsset,
  assetExists
}: DesignCanvasProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 640, height: 360 })
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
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
    // Only react to externalSelectionIds changes from layers panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional external sync
  }, [externalSelectionIds])

  useEffect(() => {
    onSelectionChange?.(selection.selectedIds, selection.primaryId)
  }, [onSelectionChange, selection.primaryId, selection.selectedIds])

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

  const transformsById = useMemo(() => {
    const map = new Map<string, Transform>()
    for (const element of slide.elements) {
      map.set(element.id, element.transform)
    }
    return map
  }, [slide.elements])

  const targets: HitTestTarget[] = useMemo(
    () =>
      slide.elements.map((element) => ({
        id: element.id,
        x: element.transform.x,
        y: element.transform.y,
        w: element.transform.w,
        h: element.transform.h,
        rotation: element.transform.rotation,
        zIndex: element.zIndex,
        locked: element.locked,
        ...(isOperatorGroupId(element.groupId) ? { groupId: element.groupId } : {})
      })),
    [slide.elements]
  )

  const gestures = useCanvasPointerGestures({
    canvas,
    targets,
    transformsById,
    selectedIds: selection.selectedIds,
    onSelect: selection.select,
    onSelectMany: selection.selectMany,
    onClearSelection: selection.clear,
    onCommitTransforms,
    onPan: (dx, dy) => setPan((current) => ({ x: current.x + dx, y: current.y + dy })),
    guides,
    safeArea,
    snapEnabled: true,
    snapModifierDisables: true
  })

  useEffect(() => {
    if (gestureCancelRef) gestureCancelRef.current = gestures.cancelGesture
  }, [gestureCancelRef, gestures.cancelGesture])

  const cancelGesture = gestures.cancelGesture
  const activeGestureKind = gestures.gesture

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && activeGestureKind !== 'idle') {
        event.preventDefault()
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
      const next = new Map<string, Transform>()
      for (const id of selection.selectedIds) {
        const current = transformsById.get(id)
        if (!current || slide.elements.find((el) => el.id === id)?.locked) continue
        next.set(id, { ...current, x: current.x + dx, y: current.y + dy })
      }
      if (next.size > 0) onCommitTransforms(next)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeGestureKind,
    cancelGesture,
    onCommitTransforms,
    selection.selectedCount,
    selection.selectedIds,
    slide.elements,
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
      const element = slide.elements.find((candidate) => candidate.id === id)
      if (!transform || !element) continue
      result.push({
        id,
        x: transform.x,
        y: transform.y,
        w: transform.w,
        h: transform.h,
        rotation: transform.rotation,
        zIndex: element.zIndex,
        locked: element.locked
      })
    }
    return result
  }, [selection.selectedIds, resolvedTransforms, slide.elements])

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
        rotation: transformRotation(target)
      }
    }
    const bounds = selectionBounds(selectedTargets)
    if (!bounds) return null
    const rect = canvas.docRectToViewport(bounds)
    return { x: rect.x, y: rect.y, w: rect.w, h: rect.h, rotation: 0 }
  }, [selectedTargets, canvas])

  const primaryTransform =
    selection.primaryId !== null ? (resolvedTransforms.get(selection.primaryId) ?? null) : null

  const commitInspector = useCallback(
    (next: Transform) => {
      if (!selection.primaryId) return
      onCommitTransforms(new Map([[selection.primaryId, next]]))
    },
    [onCommitTransforms, selection.primaryId]
  )

  const runAlign = (mode: AlignMode): void => {
    const items = selectedTargets.map((target) => ({
      id: target.id,
      x: target.x,
      y: target.y,
      w: target.w,
      h: target.h,
      locked: target.locked
    }))
    const aligned = alignItems(items, mode)
    const next = new Map<string, Transform>()
    for (const item of aligned) {
      const current = transformsById.get(item.id)
      if (!current) continue
      next.set(item.id, { ...current, x: item.x, y: item.y })
    }
    if (next.size > 0) onCommitTransforms(next)
  }

  const runDistribute = (axis: DistributeAxis): void => {
    const items = selectedTargets.map((target) => ({
      id: target.id,
      x: target.x,
      y: target.y,
      w: target.w,
      h: target.h,
      locked: target.locked
    }))
    const distributed = distributeItems(items, axis)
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

  const background = slide.background
  const stageStyle: React.CSSProperties = {
    position: 'absolute',
    left: canvas.stage.x,
    top: canvas.stage.y,
    width: canvas.stage.w,
    height: canvas.stage.h,
    backgroundColor:
      background?.kind === 'color'
        ? background.color
        : background?.kind === 'none'
          ? 'transparent'
          : '#000',
    backgroundImage:
      background?.kind === 'image' ? `url(${toLocalFileUrl(background.asset.path)})` : undefined,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    overflow: 'hidden'
  }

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
        <span className="text-[10px] tabular-nums text-text-secondary" data-testid="canvas-zoom">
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
        <Button type="button" size="sm" variant="ghost" className="h-6 text-[9px]" onClick={fit}>
          Fit
        </Button>
        <div className="mx-xs h-4 w-px bg-border-subtle" />
        {(
          [
            ['left', 'Align left'],
            ['center', 'Align center'],
            ['right', 'Align right'],
            ['top', 'Align top'],
            ['middle', 'Align middle'],
            ['bottom', 'Align bottom']
          ] as const
        ).map(([mode, label]) => (
          <Button
            key={mode}
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 text-[9px]"
            disabled={selection.selectedCount < 1}
            aria-label={label}
            onClick={() => runAlign(mode)}
          >
            {mode}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          disabled={selection.selectedCount < 3}
          aria-label="Distribute horizontally"
          onClick={() => runDistribute('horizontal')}
        >
          Dist H
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          disabled={selection.selectedCount < 3}
          aria-label="Distribute vertically"
          onClick={() => runDistribute('vertical')}
        >
          Dist V
        </Button>
      </div>

      <div className="flex w-full gap-md items-start">
        <div
          ref={hostRef}
          data-testid="design-canvas"
          role="application"
          aria-label="Slide design canvas"
          className="relative h-[360px] w-full max-w-[640px] flex-1 overflow-hidden rounded border border-border bg-background-secondary touch-none select-none"
          style={{ cursor: gestures.gesture === 'pan' ? 'grabbing' : 'default' }}
          onPointerDown={gestures.onPointerDown}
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
          <div style={stageStyle} data-testid="design-canvas-stage">
            {[...slide.elements]
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((element) => {
                const transform = resolvedTransforms.get(element.id) ?? element.transform
                const rotation = transformRotation(transform)
                const selected = selection.isSelected(element.id)
                return (
                  <div
                    key={element.id}
                    data-testid={`canvas-element-${element.id}`}
                    data-element-id={element.id}
                    data-locked={element.locked ? 'true' : 'false'}
                    data-hidden={element.hidden ? 'true' : 'false'}
                    aria-label={elementLabel(element)}
                    aria-selected={selected}
                    className="absolute"
                    style={{
                      left: `${transform.x}%`,
                      top: `${transform.y}%`,
                      width: `${transform.w}%`,
                      height: `${transform.h}%`,
                      transform: rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
                      transformOrigin: 'center center',
                      outline: selected ? '1px solid rgba(59,130,246,0.5)' : undefined,
                      opacity: element.hidden ? 0.35 : undefined,
                      pointerEvents: element.locked ? 'none' : undefined
                    }}
                  >
                    {renderElementContent(element, referenceWidth, referenceHeight, {
                      onRelinkAsset,
                      assetExists,
                      document
                    })}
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
            showHandles={
              selection.selectedCount === 1 &&
              !slide.elements.find((el) => el.id === selection.primaryId)?.locked
            }
          />
        </div>

        <div className="w-[180px] shrink-0">
          <TransformInspector
            transform={primaryTransform}
            onChange={commitInspector}
            disabled={Boolean(slide.elements.find((el) => el.id === selection.primaryId)?.locked)}
          />
        </div>
      </div>
    </div>
  )
}
