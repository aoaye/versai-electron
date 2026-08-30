import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  alignItems,
  createCanvasTransform,
  distributeItems,
  selectionBounds,
  zoomToFit,
  type AlignMode,
  type DistributeAxis,
  type HitTestTarget,
  type SafeAreaInsets,
  type SnapGuide
} from '@shared/designCanvas'
import {
  regionToTransform,
  regionsToHitTargets,
  transformsFromRegions,
  type DisplayTemplate,
  type DisplayTemplateRegion,
  type TemplateEdges
} from '@shared/displayTemplates'
import type { Transform } from '@shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { CanvasOverlays } from '../designCanvas/CanvasOverlays'
import { useCanvasElementSelection } from '../designCanvas/useCanvasElementSelection'
import { useCanvasPointerGestures } from '../designCanvas/useCanvasPointerGestures'
import { RegionGeometryInspector } from './RegionGeometryInspector'

export interface DisplayRegionCanvasProps {
  template: DisplayTemplate
  onCommitTransforms: (transforms: ReadonlyMap<string, Transform>) => void
  onChangePadding?: (regionId: string, padding: TemplateEdges) => void
  onChangeAlign?: (
    regionId: string,
    patch: {
      horizontalAlign?: DisplayTemplateRegion['horizontalAlign']
      verticalAlign?: DisplayTemplateRegion['verticalAlign']
    }
  ) => void
  guides?: readonly SnapGuide[]
  className?: string
  selectionRef?: React.MutableRefObject<ReturnType<typeof useCanvasElementSelection> | null>
  gestureCancelRef?: React.MutableRefObject<(() => void) | null>
  onSelectionChange?: (selectedIds: string[], primaryId: string | null) => void
  externalSelectionIds?: readonly string[] | null
  snapEnabled?: boolean
  onSnapEnabledChange?: (enabled: boolean) => void
  readOnly?: boolean
}

function regionLabel(region: DisplayTemplateRegion): string {
  return `${region.role} (${region.id})`
}

function backgroundCss(template: DisplayTemplate): string {
  const bg = template.background
  if (bg.mode === 'custom') return bg.color
  if (bg.mode === 'black') return '#000000'
  if (bg.mode === 'green') return '#00ff00'
  if (bg.mode === 'transparent' || bg.mode === 'none') return 'transparent'
  return '#111827'
}

/**
 * Region design surface composed from VRS-155 canvas hooks. No rotation.
 */
export function DisplayRegionCanvas({
  template,
  onCommitTransforms,
  onChangePadding,
  onChangeAlign,
  guides = [],
  className,
  selectionRef,
  gestureCancelRef,
  onSelectionChange,
  externalSelectionIds,
  snapEnabled: snapEnabledProp,
  onSnapEnabledChange,
  readOnly = false
}: DisplayRegionCanvasProps): React.JSX.Element {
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
        referenceWidth: template.referenceWidth,
        referenceHeight: template.referenceHeight,
        zoom,
        panX: pan.x,
        panY: pan.y
      }),
    [size, template.referenceWidth, template.referenceHeight, zoom, pan]
  )

  const transformsById = useMemo(() => transformsFromRegions(template.regions), [template.regions])

  const targets: HitTestTarget[] = useMemo(
    () => regionsToHitTargets(template.regions),
    [template.regions]
  )

  const safeArea: SafeAreaInsets = template.safeArea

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
      event.stopPropagation()
      const next = new Map<string, Transform>()
      for (const id of selection.selectedIds) {
        const current = transformsById.get(id)
        if (!current) continue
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
    readOnly,
    selection.selectedCount,
    selection.selectedIds,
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
      const region = template.regions.find((candidate) => candidate.id === id)
      if (!transform || !region) continue
      result.push({
        id,
        x: transform.x,
        y: transform.y,
        w: transform.w,
        h: transform.h,
        zIndex: region.zIndex,
        locked: false
      })
    }
    return result
  }, [selection.selectedIds, resolvedTransforms, template.regions])

  const selectionViewport = useMemo(() => {
    if (selectedTargets.length === 0) return null
    if (selectedTargets.length === 1) {
      const target = selectedTargets[0]!
      const rect = canvas.docRectToViewport(target)
      return { x: rect.x, y: rect.y, w: rect.w, h: rect.h, rotation: 0 }
    }
    const bounds = selectionBounds(selectedTargets)
    if (!bounds) return null
    const rect = canvas.docRectToViewport(bounds)
    return { x: rect.x, y: rect.y, w: rect.w, h: rect.h, rotation: 0 }
  }, [selectedTargets, canvas])

  const primaryRegion =
    selection.primaryId !== null
      ? (template.regions.find((region) => region.id === selection.primaryId) ?? null)
      : null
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
    if (readOnly) return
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
    setZoom(
      zoomToFit(size.width, size.height, template.referenceWidth, template.referenceHeight, 24)
    )
    setPan({ x: 0, y: 0 })
  }

  const stageStyle: React.CSSProperties = {
    position: 'absolute',
    left: canvas.stage.x,
    top: canvas.stage.y,
    width: canvas.stage.w,
    height: canvas.stage.h,
    backgroundColor: backgroundCss(template),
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
        <span
          className="text-[10px] tabular-nums text-text-secondary"
          data-testid="region-canvas-zoom"
        >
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
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          data-testid="toggle-snap"
          aria-pressed={snapEnabled}
          onClick={() => setSnapEnabled(!snapEnabled)}
        >
          Snap {snapEnabled ? 'on' : 'off'}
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
            disabled={readOnly || selection.selectedCount < 1}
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
          disabled={readOnly || selection.selectedCount < 3}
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
          disabled={readOnly || selection.selectedCount < 3}
          aria-label="Distribute vertically"
          onClick={() => runDistribute('vertical')}
        >
          Dist V
        </Button>
      </div>

      <div className="flex w-full gap-md items-start">
        <div
          ref={hostRef}
          data-testid="display-region-canvas"
          role="application"
          tabIndex={0}
          aria-label="Display template region canvas"
          className="relative h-[360px] w-full max-w-[640px] flex-1 overflow-hidden rounded border border-border bg-background-secondary touch-none select-none outline-none"
          style={{ cursor: gestures.gesture === 'pan' ? 'grabbing' : 'default' }}
          onPointerDown={(event) => {
            hostRef.current?.focus()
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
          <div style={stageStyle} data-testid="display-region-canvas-stage">
            {[...template.regions]
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((region) => {
                const transform = resolvedTransforms.get(region.id) ?? regionToTransform(region)
                const selected = selection.isSelected(region.id)
                return (
                  <div
                    key={region.id}
                    data-testid={`region-element-${region.id}`}
                    data-region-id={region.id}
                    data-region-role={region.role}
                    data-hidden={region.visible ? 'false' : 'true'}
                    aria-label={regionLabel(region)}
                    aria-selected={selected}
                    className="absolute flex items-center justify-center border border-white/20 text-[10px] font-semibold text-white/80"
                    style={{
                      left: `${transform.x}%`,
                      top: `${transform.y}%`,
                      width: `${transform.w}%`,
                      height: `${transform.h}%`,
                      outline: selected ? '1px solid rgba(59,130,246,0.5)' : undefined,
                      opacity: region.visible ? 1 : 0.35,
                      zIndex: region.zIndex,
                      backgroundColor:
                        typeof region.boxStyle.backgroundColor === 'string'
                          ? region.boxStyle.backgroundColor
                          : 'rgba(255,255,255,0.06)'
                    }}
                  >
                    {region.role}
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
            showHandles={!readOnly && selection.selectedCount === 1}
            showRotateHandle={false}
          />
        </div>

        <div className="w-[200px] shrink-0">
          <RegionGeometryInspector
            transform={primaryTransform}
            region={primaryRegion}
            disabled={readOnly}
            onChangeTransform={commitInspector}
            onChangePadding={
              selection.primaryId && onChangePadding
                ? (padding) => onChangePadding(selection.primaryId!, padding)
                : undefined
            }
            onChangeAlign={
              selection.primaryId && onChangeAlign
                ? (patch) => onChangeAlign(selection.primaryId!, patch)
                : undefined
            }
          />
        </div>
      </div>
    </div>
  )
}
