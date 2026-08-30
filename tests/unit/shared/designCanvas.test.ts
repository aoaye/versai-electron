import {
  ROUND_TRIP_TOLERANCE,
  alignItems,
  applyRotationDelta,
  collectSnapCandidates,
  createCanvasTransform,
  distributeItems,
  hitTestElement,
  hitTestMarquee,
  resizeTransform,
  rotationFromPointer,
  snapRect,
  zoomToFit
} from '../../../src/shared/designCanvas'
import { validateNativeDeckDocument } from '../../../src/shared/slideDocuments'

describe('CanvasTransform', () => {
  const zooms = [0.25, 0.5, 1, 2, 4]

  it.each(zooms)('round-trips document percents within 0.01 at zoom %s', (zoom) => {
    const canvas = createCanvasTransform({
      viewportWidth: 800,
      viewportHeight: 450,
      referenceWidth: 1920,
      referenceHeight: 1080,
      zoom,
      panX: 12,
      panY: -8
    })
    const samples = [
      { x: 0, y: 0 },
      { x: 50, y: 50 },
      { x: 100, y: 100 },
      { x: 12.345, y: 67.89 },
      { x: 99.99, y: 0.01 }
    ]
    for (const point of samples) {
      const back = canvas.viewportToDocPercent(canvas.docPercentToViewport(point))
      expect(Math.abs(back.x - point.x)).toBeLessThanOrEqual(ROUND_TRIP_TOLERANCE)
      expect(Math.abs(back.y - point.y)).toBeLessThanOrEqual(ROUND_TRIP_TOLERANCE)
    }
  })

  it('does not mutate document coordinates when zoom/viewport change', () => {
    const point = { x: 33.3, y: 66.6 }
    const a = createCanvasTransform({
      viewportWidth: 400,
      viewportHeight: 300,
      referenceWidth: 1920,
      referenceHeight: 1080,
      zoom: 1,
      panX: 0,
      panY: 0
    })
    const b = createCanvasTransform({
      viewportWidth: 900,
      viewportHeight: 500,
      referenceWidth: 1920,
      referenceHeight: 1080,
      zoom: 2.5,
      panX: 40,
      panY: -20
    })
    const backA = a.viewportToDocPercent(a.docPercentToViewport(point))
    const backB = b.viewportToDocPercent(b.docPercentToViewport(point))
    expect(Math.abs(backA.x - backB.x)).toBeLessThanOrEqual(ROUND_TRIP_TOLERANCE)
    expect(Math.abs(backA.y - backB.y)).toBeLessThanOrEqual(ROUND_TRIP_TOLERANCE)
  })

  it('zoomToFit stays within 25–400%', () => {
    expect(zoomToFit(200, 100, 1920, 1080)).toBeGreaterThanOrEqual(0.25)
    expect(zoomToFit(4000, 3000, 1920, 1080)).toBeLessThanOrEqual(4)
  })
})

describe('snap', () => {
  it('identifies canvas, guide, safe-area, and sibling candidates', () => {
    const candidates = collectSnapCandidates({
      canvas: true,
      safeArea: { top: 5, right: 5, bottom: 5, left: 5 },
      guides: [{ id: 'g1', orientation: 'vertical', position: 25 }],
      siblings: [{ id: 'sib', x: 10, y: 20, w: 30, h: 40 }]
    })
    const kinds = new Set(candidates.map((c) => c.kind))
    expect(kinds.has('canvas')).toBe(true)
    expect(kinds.has('safeArea')).toBe(true)
    expect(kinds.has('guide')).toBe(true)
    expect(kinds.has('elementEdge')).toBe(true)
    expect(kinds.has('elementCentre')).toBe(true)
  })

  it('snaps near a canvas edge and can be disabled by modifier', () => {
    const rect = { x: 0.4, y: 10, w: 20, h: 20 }
    const snapped = snapRect(rect, { canvas: true }, { threshold: 0.75 })
    expect(snapped.snappedX).toBe(true)
    expect(snapped.x).toBe(0)
    expect(snapped.active.some((c) => c.kind === 'canvas')).toBe(true)

    const disabled = snapRect(rect, { canvas: true }, { disabled: true })
    expect(disabled.snappedX).toBe(false)
    expect(disabled.x).toBe(rect.x)
    expect(disabled.active).toHaveLength(0)
  })
})

describe('alignDistribute', () => {
  it('aligns and distributes unlocked items', () => {
    const items = [
      { id: 'a', x: 0, y: 0, w: 10, h: 10 },
      { id: 'b', x: 40, y: 5, w: 10, h: 10 },
      { id: 'c', x: 80, y: 20, w: 10, h: 10 }
    ]
    const aligned = alignItems(items, 'left')
    expect(aligned.every((item) => item.x === 0)).toBe(true)
    const distributed = distributeItems(items, 'horizontal')
    const centres = distributed.map((item) => item.x + item.w / 2)
    expect(centres[1]! - centres[0]!).toBeCloseTo(centres[2]! - centres[1]!, 5)
  })
})

describe('hitTest', () => {
  it('hits topmost unlocked element and marquee selects', () => {
    const targets = [
      { id: 'back', x: 0, y: 0, w: 50, h: 50, zIndex: 1 },
      { id: 'front', x: 10, y: 10, w: 20, h: 20, zIndex: 2 },
      { id: 'locked', x: 10, y: 10, w: 5, h: 5, zIndex: 3, locked: true }
    ]
    expect(hitTestElement({ x: 15, y: 15 }, targets)?.id).toBe('front')
    expect(hitTestMarquee({ x: 0, y: 0, w: 60, h: 60 }, targets).sort()).toEqual(['back', 'front'])
  })
})

describe('Transform.rotation migrate/validate', () => {
  it('accepts optional rotation and treats omit as valid', () => {
    const result = validateNativeDeckDocument({
      schemaVersion: 2,
      referenceWidth: 1920,
      referenceHeight: 1080,
      slides: [
        {
          id: 's1',
          elements: [
            {
              id: 'e1',
              kind: 'shape',
              shapeType: 'rect',
              zIndex: 0,
              transform: { x: 1, y: 2, w: 3, h: 4, rotation: 15 }
            },
            {
              id: 'e2',
              kind: 'shape',
              shapeType: 'rect',
              zIndex: 1,
              transform: { x: 0, y: 0, w: 10, h: 10 }
            }
          ]
        }
      ]
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.slides[0]!.elements[0]!.transform.rotation).toBe(15)
      expect(result.value.slides[0]!.elements[1]!.transform.rotation).toBeUndefined()
    }
  })
})

describe('transformOps', () => {
  it('applyRotationDelta preserves start rotation for a small pointer move from the top handle', () => {
    const start = { x: 40, y: 40, w: 20, h: 20 }
    // Top-centre handle bearing ≈ -90°
    const startAngle = rotationFromPointer(start, { x: 50, y: 30 })
    expect(startAngle).toBeCloseTo(-90, 0)
    const next = applyRotationDelta(start, startAngle, { x: 52, y: 30 })
    expect(Math.abs(next.rotation ?? 0)).toBeLessThan(20)
  })

  it('resizeTransform keeps the opposite edge fixed when the element is rotated', () => {
    const start = { x: 40, y: 40, w: 20, h: 20, rotation: 90 }
    const cx = 50
    const cy = 50
    // Local +x (east handle) is world +y when rotated 90°
    const pointer = { x: cx, y: cy + 20 }
    const next = resizeTransform(start, 'e', pointer)
    expect(next.rotation).toBe(90)
    expect(next.w).toBeGreaterThan(start.w - 0.01)
    // West edge in local stays fixed → centre shifts along local +x → world +y
    expect(next.y + next.h / 2).toBeGreaterThan(cy)
  })
})
