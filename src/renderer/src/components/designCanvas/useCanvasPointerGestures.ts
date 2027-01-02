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
  /** Primary element driving resize/rotate when group members are included. */
  primaryId?: string
  handle?: ResizeHandle
  /** Document-space pointer bearing at rotate gesture start. */
  startPointerAngle?: number
  additive: boolean
  snapDisabled: boolean
  moved: boolean
  captured: boolean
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

function isInteractiveControl(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(
      target.closest(
        'button, a, input, textarea, select, [contenteditable="true"], [data-canvas-interactive="true"]'
      )
    )
  )
}

function expandGroupStartTransforms(
  primaryId: string,
  targets: readonly HitTestTarget[],
  transformsById: ReadonlyMap<string, Transform>
): Map<string, Transform> {
  const startTransforms = new Map<string, Transform>()
  const primary = transformsById.get(primaryId)
  if (!primary) return startTransforms
  startTransforms.set(primaryId, primary)
  const groupId = targets.find((target) => target.id === primaryId)?.groupId
  if (!groupId) return startTransforms
  for (const target of targets) {
    if (target.id === primaryId || target.groupId !== groupId || target.locked) continue
    const transform = transformsById.get(target.id)
    if (transform) startTransforms.set(target.id, transform)
  }
  return startTransforms
}

function applyUniformDelta(
  startTransforms: ReadonlyMap<string, Transform>,
  primaryId: string,
  nextPrimary: Transform
): Record<string, Transform> {
  const start = startTransforms.get(primaryId)
  if (!start) return { [primaryId]: nextPrimary }
  const dx = nextPrimary.x - start.x
  const dy = nextPrimary.y - start.y
  const dw = nextPrimary.w - start.w
  const dh = nextPrimary.h - start.h
  const dRotation = (nextPrimary.rotation ?? 0) - (start.rotation ?? 0)
  const transforms: Record<string, Transform> = {}
  for (const [id, transform] of startTransforms) {
    if (id === primaryId) {
      transforms[id] = nextPrimary
      continue
    }
    transforms[id] = {
      ...transform,
      x: transform.x + dx,
      y: transform.y + dy,
      w: Math.max(0.5, transform.w + dw),
      h: Math.max(0.5, transform.h + dh),
      ...(dRotation !== 0 || transform.rotation !== undefined
        ? { rotation: (transform.rotation ?? 0) + dRotation }
        : {})
    }
  }
  return transforms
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

      const handle = readHandle(event.target)
      const rotate = isRotateHandle(event.target)
      if (button === 0 && !handle && !rotate && isInteractiveControl(event.target)) {
        return
      }

      const capturePointer = (): boolean => {
        try {
          event.currentTarget.setPointerCapture?.(pointerId)
          return true
        } catch {
          // jsdom may not implement pointer capture
          return false
        }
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
          moved: false,
          captured: capturePointer()
        }
        setGesture('pan')
        return
      }

      if (handle && opts.selectedIds.length === 1) {
        const id = opts.selectedIds[0]!
        const locked = opts.targets.find((target) => target.id === id)?.locked
        if (!locked && opts.transformsById.get(id)) {
          const startTransforms = expandGroupStartTransforms(id, opts.targets, opts.transformsById)
          activeRef.current = {
            kind: 'resize',
            pointerId,
            originViewport: viewportPoint,
            originDoc: docPoint,
            startTransforms,
            primaryId: id,
            handle,
            additive,
            snapDisabled,
            moved: false,
            captured: capturePointer()
          }
          setGesture('resize')
          writePreview({
            transforms: { [id]: startTransforms.get(id)! },
            marquee: null,
            snapActive: []
          })
          return
        }
      }

      if (rotate && opts.selectedIds.length === 1) {
        const id = opts.selectedIds[0]!
        const start = opts.transformsById.get(id)
        const locked = opts.targets.find((target) => target.id === id)?.locked
        if (start && !locked) {
          const startTransforms = expandGroupStartTransforms(id, opts.targets, opts.transformsById)
          activeRef.current = {
            kind: 'rotate',
            pointerId,
            originViewport: viewportPoint,
            originDoc: docPoint,
            startTransforms,
            primaryId: id,
            startPointerAngle: rotationFromPointer(start, docPoint),
            additive,
            snapDisabled,
            moved: false,
            captured: capturePointer()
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

        const expandedIds = new Set(moveIds)
        for (const id of moveIds) {
          const groupId = opts.targets.find((target) => target.id === id)?.groupId
          if (!groupId) continue
          for (const target of opts.targets) {
            if (target.groupId === groupId && !target.locked) expandedIds.add(target.id)
          }
        }

        const startTransforms = new Map<string, Transform>()
        for (const id of expandedIds) {
          const target = opts.targets.find((candidate) => candidate.id === id)
          if (target?.locked) continue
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
          moved: false,
          captured: false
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
        moved: false,
        captured: false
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
        if (!active.captured) {
          try {
            event.currentTarget.setPointerCapture?.(pointerId)
            active.captured = true
          } catch {
            // jsdom may not implement pointer capture
          }
        }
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
        if (!active.captured) {
          try {
            event.currentTarget.setPointerCapture?.(pointerId)
            active.captured = true
          } catch {
            // jsdom may not implement pointer capture
          }
        }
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
        const id = active.primaryId ?? [...active.startTransforms.keys()][0]!
        const start = active.startTransforms.get(id)!
        const next = resizeTransform(start, active.handle, docPoint, {
          lockAspect: event.shiftKey
        })
        writePreview({
          transforms: applyUniformDelta(active.startTransforms, id, next),
          marquee: null,
          snapActive: []
        })
        return
      }

      if (active.kind === 'rotate') {
        active.moved = true
        const id = active.primaryId ?? [...active.startTransforms.keys()][0]!
        const start = active.startTransforms.get(id)!
        const startAngle = active.startPointerAngle ?? rotationFromPointer(start, active.originDoc)
        const next = applyRotationDelta(start, startAngle, docPoint)
        writePreview({
          transforms: applyUniformDelta(active.startTransforms, id, next),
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
      if (active.captured) {
        try {
          event.currentTarget.releasePointerCapture?.(pointerId)
        } catch {
          // already released
        }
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
      if (active.captured) {
        try {
          event.currentTarget.releasePointerCapture?.(pointerId)
        } catch {
          // already released
        }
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
