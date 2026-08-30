import { useCallback, useEffect, useRef, useState } from 'react'
import {
  applyRotationDelta,
  hitTestElement,
  hitTestMarquee,
  moveTransforms,
  resizeTransform,
  rotationFromPointer,
  snapRect,
  type CanvasTransform,
  type HitTestTarget,
  type ResizeHandle,
  type SafeAreaInsets,
  type SnapCandidate,
  type SnapGuide
} from '@shared/designCanvas'
import type { Transform } from '@shared/slideDocuments'

export type GestureKind = 'idle' | 'marquee' | 'move' | 'resize' | 'rotate' | 'pan'

export interface GesturePreview {
  transforms: Record<string, Transform>
  marquee: { x: number; y: number; w: number; h: number } | null
  snapActive: SnapCandidate[]
}

export interface CanvasPointerGestureApi {
  gesture: GestureKind
  preview: GesturePreview
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void
  onPointerCancel: (event: React.PointerEvent<HTMLElement>) => void
  cancelGesture: () => void
}

export interface UseCanvasPointerGesturesOptions {
  canvas: CanvasTransform
  targets: readonly HitTestTarget[]
  transformsById: ReadonlyMap<string, Transform>
  selectedIds: readonly string[]
  onSelect: (id: string, options?: { additive?: boolean; toggle?: boolean }) => void
  onSelectMany: (ids: string[], options?: { additive?: boolean }) => void
  onClearSelection: () => void
  onCommitTransforms: (transforms: ReadonlyMap<string, Transform>) => void
  onPan?: (deltaX: number, deltaY: number) => void
  guides?: readonly SnapGuide[]
  safeArea?: SafeAreaInsets | null
  snapEnabled?: boolean
  snapModifierDisables?: boolean
}

interface ActiveGesture {
  kind: Exclude<GestureKind, 'idle'>
  pointerId: number
  originViewport: { x: number; y: number }
  originDoc: { x: number; y: number }
  startTransforms: Map<string, Transform>
  handle?: ResizeHandle
  /** Document-space pointer bearing at rotate gesture start. */
  startPointerAngle?: number
  additive: boolean
  snapDisabled: boolean
  moved: boolean
}

const EMPTY_PREVIEW: GesturePreview = {
  transforms: {},
  marquee: null,
  snapActive: []
}

function isAdditiveModifier(event: {
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
}): boolean {
  return event.shiftKey || event.metaKey || event.ctrlKey
}

function readHandle(target: EventTarget | null): ResizeHandle | null {
  if (!(target instanceof HTMLElement)) return null
  const handle = target.closest('[data-resize-handle]')?.getAttribute('data-resize-handle')
  if (
    handle === 'nw' ||
    handle === 'n' ||
    handle === 'ne' ||
    handle === 'e' ||
    handle === 'se' ||
    handle === 's' ||
    handle === 'sw' ||
    handle === 'w'
  ) {
    return handle
  }
  return null
}

function isRotateHandle(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('[data-rotate-handle]'))
}

export function useCanvasPointerGestures(
  options: UseCanvasPointerGesturesOptions
): CanvasPointerGestureApi {
  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  }, [options])
  const activeRef = useRef<ActiveGesture | null>(null)
  const previewRef = useRef<GesturePreview>(EMPTY_PREVIEW)
  const [gesture, setGesture] = useState<GestureKind>('idle')
  const [preview, setPreview] = useState<GesturePreview>(EMPTY_PREVIEW)

  const writePreview = useCallback((next: GesturePreview) => {
    previewRef.current = next
    setPreview(next)
  }, [])

  const cancelGesture = useCallback(() => {
    if (!activeRef.current) return
    activeRef.current = null
    setGesture('idle')
    writePreview(EMPTY_PREVIEW)
  }, [writePreview])

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const button = event.button ?? 0
      if (button !== 0 && button !== 1) return
      const opts = optionsRef.current
      const bounds = event.currentTarget.getBoundingClientRect()
      const clientX = event.clientX || 0
      const clientY = event.clientY || 0
      const viewportPoint = { x: clientX - bounds.left, y: clientY - bounds.top }
      const docPoint = opts.canvas.viewportToDocPercent(viewportPoint)
      const additive = isAdditiveModifier(event)
      const snapDisabled =
        opts.snapEnabled === false || (opts.snapModifierDisables !== false && event.altKey)
      const pointerId = event.pointerId || 1

      try {
        event.currentTarget.setPointerCapture?.(pointerId)
      } catch {
        // jsdom may not implement pointer capture
      }

      if (button === 1) {
        activeRef.current = {
          kind: 'pan',
          pointerId,
          originViewport: viewportPoint,
          originDoc: docPoint,
          startTransforms: new Map(),
          additive,
          snapDisabled,
          moved: false
        }
        setGesture('pan')
        return
      }

      const handle = readHandle(event.target)
      if (handle && opts.selectedIds.length === 1) {
        const id = opts.selectedIds[0]!
        const start = opts.transformsById.get(id)
        if (start) {
          activeRef.current = {
            kind: 'resize',
            pointerId,
            originViewport: viewportPoint,
            originDoc: docPoint,
            startTransforms: new Map([[id, start]]),
            handle,
            additive,
            snapDisabled,
            moved: false
          }
          setGesture('resize')
          writePreview({ transforms: { [id]: start }, marquee: null, snapActive: [] })
          return
        }
      }

      if (isRotateHandle(event.target) && opts.selectedIds.length === 1) {
        const id = opts.selectedIds[0]!
        const start = opts.transformsById.get(id)
        if (start) {
          activeRef.current = {
            kind: 'rotate',
            pointerId,
            originViewport: viewportPoint,
            originDoc: docPoint,
            startTransforms: new Map([[id, start]]),
            startPointerAngle: rotationFromPointer(start, docPoint),
            additive,
            snapDisabled,
            moved: false
          }
          setGesture('rotate')
          writePreview({ transforms: { [id]: start }, marquee: null, snapActive: [] })
          return
        }
      }

      const hit = hitTestElement(docPoint, opts.targets)
      if (hit) {
        let moveIds: string[]
        if (additive) {
          opts.onSelect(hit.id, { toggle: true })
          moveIds = opts.selectedIds.includes(hit.id)
            ? opts.selectedIds.filter((id) => id !== hit.id)
            : [...opts.selectedIds, hit.id]
          if (moveIds.length === 0) return
        } else if (!opts.selectedIds.includes(hit.id)) {
          opts.onSelect(hit.id)
          moveIds = [hit.id]
        } else {
          moveIds = [...opts.selectedIds]
        }

        const startTransforms = new Map<string, Transform>()
        for (const id of moveIds) {
          const transform = opts.transformsById.get(id)
          if (transform) startTransforms.set(id, transform)
        }
        if (startTransforms.size === 0) return

        activeRef.current = {
          kind: 'move',
          pointerId,
          originViewport: viewportPoint,
          originDoc: docPoint,
          startTransforms,
          additive,
          snapDisabled,
          moved: false
        }
        setGesture('move')
        const transforms: Record<string, Transform> = {}
        for (const [id, transform] of startTransforms) transforms[id] = transform
        writePreview({ transforms, marquee: null, snapActive: [] })
        return
      }

      if (!additive) opts.onClearSelection()
      activeRef.current = {
        kind: 'marquee',
        pointerId,
        originViewport: viewportPoint,
        originDoc: docPoint,
        startTransforms: new Map(),
        additive,
        snapDisabled,
        moved: false
      }
      setGesture('marquee')
      writePreview({
        transforms: {},
        marquee: { x: docPoint.x, y: docPoint.y, w: 0, h: 0 },
        snapActive: []
      })
    },
    [writePreview]
  )

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const active = activeRef.current
      const pointerId = event.pointerId || active?.pointerId || 1
      if (!active || active.pointerId !== pointerId) return
      const opts = optionsRef.current
      const bounds = event.currentTarget.getBoundingClientRect()
      const viewportPoint = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
      const docPoint = opts.canvas.viewportToDocPercent(viewportPoint)
      const snapDisabled =
        active.snapDisabled ||
        opts.snapEnabled === false ||
        (opts.snapModifierDisables !== false && event.altKey)

      if (active.kind === 'pan') {
        const dx = viewportPoint.x - active.originViewport.x
        const dy = viewportPoint.y - active.originViewport.y
        active.originViewport = viewportPoint
        active.moved = true
        opts.onPan?.(dx, dy)
        return
      }

      if (active.kind === 'marquee') {
        active.moved = true
        writePreview({
          transforms: {},
          marquee: {
            x: active.originDoc.x,
            y: active.originDoc.y,
            w: docPoint.x - active.originDoc.x,
            h: docPoint.y - active.originDoc.y
          },
          snapActive: []
        })
        return
      }

      if (active.kind === 'move') {
        active.moved = true
        let deltaX = docPoint.x - active.originDoc.x
        let deltaY = docPoint.y - active.originDoc.y
        const primary = [...active.startTransforms.values()][0]
        let snapActive: SnapCandidate[] = []
        if (primary) {
          const snapped = snapRect(
            {
              x: primary.x + deltaX,
              y: primary.y + deltaY,
              w: primary.w,
              h: primary.h
            },
            {
              safeArea: opts.safeArea,
              guides: opts.guides,
              siblings: opts.targets.map((target) => ({
                id: target.id,
                x: target.x,
                y: target.y,
                w: target.w,
                h: target.h
              })),
              excludeIds: new Set(active.startTransforms.keys())
            },
            { disabled: snapDisabled }
          )
          deltaX = snapped.x - primary.x
          deltaY = snapped.y - primary.y
          snapActive = snapped.active
        }
        const next = moveTransforms(active.startTransforms, deltaX, deltaY)
        const transforms: Record<string, Transform> = {}
        for (const [id, transform] of next) transforms[id] = transform
        writePreview({ transforms, marquee: null, snapActive })
        return
      }

      if (active.kind === 'resize' && active.handle) {
        active.moved = true
        const id = [...active.startTransforms.keys()][0]!
        const start = active.startTransforms.get(id)!
        const next = resizeTransform(start, active.handle, docPoint, {
          lockAspect: event.shiftKey
        })
        writePreview({ transforms: { [id]: next }, marquee: null, snapActive: [] })
        return
      }

      if (active.kind === 'rotate') {
        active.moved = true
        const id = [...active.startTransforms.keys()][0]!
        const start = active.startTransforms.get(id)!
        const startAngle = active.startPointerAngle ?? rotationFromPointer(start, active.originDoc)
        const next = applyRotationDelta(start, startAngle, docPoint)
        writePreview({
          transforms: { [id]: next },
          marquee: null,
          snapActive: []
        })
      }
    },
    [writePreview]
  )

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const active = activeRef.current
      const pointerId = event.pointerId || active?.pointerId || 1
      if (!active || active.pointerId !== pointerId) return
      const opts = optionsRef.current
      try {
        event.currentTarget.releasePointerCapture?.(pointerId)
      } catch {
        // already released
      }

      if (active.kind === 'marquee') {
        const bounds = event.currentTarget.getBoundingClientRect()
        const viewportPoint = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
        const docPoint = opts.canvas.viewportToDocPercent(viewportPoint)
        const ids = hitTestMarquee(
          {
            x: active.originDoc.x,
            y: active.originDoc.y,
            w: docPoint.x - active.originDoc.x,
            h: docPoint.y - active.originDoc.y
          },
          opts.targets
        )
        if (ids.length > 0) opts.onSelectMany(ids, { additive: active.additive })
        activeRef.current = null
        setGesture('idle')
        writePreview(EMPTY_PREVIEW)
        return
      }

      if (active.kind === 'pan') {
        activeRef.current = null
        setGesture('idle')
        writePreview(EMPTY_PREVIEW)
        return
      }

      const current = previewRef.current
      const map = new Map<string, Transform>()
      for (const [id, transform] of Object.entries(current.transforms)) {
        map.set(id, transform)
      }
      activeRef.current = null
      setGesture('idle')
      writePreview(EMPTY_PREVIEW)
      if (active.moved && map.size > 0) {
        opts.onCommitTransforms(map)
      }
    },
    [writePreview]
  )

  const onPointerCancel = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const active = activeRef.current
      const pointerId = event.pointerId || active?.pointerId || 1
      if (!active || active.pointerId !== pointerId) return
      try {
        event.currentTarget.releasePointerCapture?.(pointerId)
      } catch {
        // already released
      }
      cancelGesture()
    },
    [cancelGesture]
  )

  return {
    gesture,
    preview,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    cancelGesture
  }
}
