import type { ResizeHandle, SnapCandidate, SnapGuide, SafeAreaInsets } from '@shared/designCanvas'
import type { CanvasTransform } from '@shared/designCanvas'

const HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const HANDLE_CURSOR: Record<ResizeHandle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize'
}

export interface CanvasOverlaysProps {
  canvas: CanvasTransform
  showGrid?: boolean
  gridStep?: number
  showRulers?: boolean
  guides?: readonly SnapGuide[]
  safeArea?: SafeAreaInsets | null
  snapActive?: readonly SnapCandidate[]
  marquee?: { x: number; y: number; w: number; h: number } | null
  selectionViewport?: {
    x: number
    y: number
    w: number
    h: number
    rotation: number
  } | null
  showHandles?: boolean
  /** When false, omit the rotate handle (display regions have no rotation). */
  showRotateHandle?: boolean
}

export function CanvasOverlays({
  canvas,
  showGrid = true,
  gridStep = 5,
  showRulers = true,
  guides = [],
  safeArea = null,
  snapActive = [],
  marquee = null,
  selectionViewport = null,
  showHandles = true,
  showRotateHandle = true
}: CanvasOverlaysProps): React.JSX.Element {
  const stage = canvas.stage
  // Reserve room at both ends for the origin and the three-digit end label.
  const rulerTicks = (length: number, spacing: number): number[] => {
    const divisions = length >= spacing * 11 ? 10 : length >= spacing * 6 ? 5 : 2
    return Array.from({ length: divisions + 1 }, (_, i) => (100 * i) / divisions)
  }
  const lines: React.ReactNode[] = []

  if (showGrid) {
    for (let pct = gridStep; pct < 100; pct += gridStep) {
      const vx = canvas.docPercentToViewport({ x: pct, y: 0 })
      const hy = canvas.docPercentToViewport({ x: 0, y: pct })
      lines.push(
        <div
          key={`gv-${pct}`}
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/10"
          style={{ left: vx.x }}
          aria-hidden
        />,
        <div
          key={`gh-${pct}`}
          className="pointer-events-none absolute left-0 right-0 h-px bg-white/10"
          style={{ top: hy.y }}
          aria-hidden
        />
      )
    }
  }

  if (safeArea) {
    const rect = canvas.docRectToViewport({
      x: safeArea.left,
      y: safeArea.top,
      w: 100 - safeArea.left - safeArea.right,
      h: 100 - safeArea.top - safeArea.bottom
    })
    lines.push(
      <div
        key="safe-area"
        className="pointer-events-none absolute border border-dashed border-amber-400/70"
        style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
        aria-hidden
      />
    )
  }

  for (const guide of guides) {
    if (guide.orientation === 'vertical') {
      const x = canvas.docPercentToViewport({ x: guide.position, y: 0 }).x
      lines.push(
        <div
          key={guide.id}
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-cyan-400/80"
          style={{ left: x }}
          aria-hidden
        />
      )
    } else {
      const y = canvas.docPercentToViewport({ x: 0, y: guide.position }).y
      lines.push(
        <div
          key={guide.id}
          className="pointer-events-none absolute left-0 right-0 h-px bg-cyan-400/80"
          style={{ top: y }}
          aria-hidden
        />
      )
    }
  }

  for (const snap of snapActive) {
    if (snap.orientation === 'vertical') {
      const x = canvas.docPercentToViewport({ x: snap.position, y: 0 }).x
      lines.push(
        <div
          key={`snap-v-${snap.kind}-${snap.position}-${snap.sourceId ?? ''}`}
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-magenta-400 bg-fuchsia-400"
          style={{ left: x }}
          data-snap-indicator="vertical"
          aria-hidden
        />
      )
    } else {
      const y = canvas.docPercentToViewport({ x: 0, y: snap.position }).y
      lines.push(
        <div
          key={`snap-h-${snap.kind}-${snap.position}-${snap.sourceId ?? ''}`}
          className="pointer-events-none absolute left-0 right-0 h-px bg-fuchsia-400"
          style={{ top: y }}
          data-snap-indicator="horizontal"
          aria-hidden
        />
      )
    }
  }

  if (marquee) {
    const rect = canvas.docRectToViewport({
      x: Math.min(marquee.x, marquee.x + marquee.w),
      y: Math.min(marquee.y, marquee.y + marquee.h),
      w: Math.abs(marquee.w),
      h: Math.abs(marquee.h)
    })
    lines.push(
      <div
        key="marquee"
        data-testid="canvas-marquee"
        className="pointer-events-none absolute border border-action-primary bg-action-primary/15"
        style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      />
    )
  }

  return (
    <>
      {showRulers ? (
        <>
          <div
            className="pointer-events-none absolute left-0 right-0 top-0 h-4 bg-background-elevated/80 border-b border-border-subtle text-[10px] leading-none text-text-secondary overflow-hidden"
            aria-hidden
          >
            {rulerTicks(stage.w, 24).map((pct) => {
              const x = canvas.docPercentToViewport({ x: pct, y: 0 }).x
              return (
                <span
                  key={pct}
                  className="absolute top-0.5"
                  style={{ left: x, transform: pct === 100 ? 'translateX(-100%)' : undefined }}
                >
                  {pct === 0 ? '' : pct}
                </span>
              )
            })}
          </div>
          <div
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-5 bg-background-elevated/80 border-r border-border-subtle text-[10px] leading-none text-text-secondary overflow-hidden"
            aria-hidden
          >
            {rulerTicks(stage.h, 16).map((pct) => {
              const y = canvas.docPercentToViewport({ x: 0, y: pct }).y
              return (
                <span
                  key={pct}
                  className="absolute left-0"
                  style={{ top: y, transform: pct === 100 ? 'translateY(-100%)' : undefined }}
                >
                  {pct}
                </span>
              )
            })}
          </div>
        </>
      ) : null}

      <div
        className="pointer-events-none absolute border border-white/30"
        style={{ left: stage.x, top: stage.y, width: stage.w, height: stage.h }}
        aria-hidden
      />

      {lines}

      {selectionViewport ? (
        <div
          data-testid="canvas-selection-box"
          className="absolute border border-action-primary pointer-events-none"
          style={{
            left: selectionViewport.x,
            top: selectionViewport.y,
            width: selectionViewport.w,
            height: selectionViewport.h,
            transform:
              selectionViewport.rotation !== 0
                ? `rotate(${selectionViewport.rotation}deg)`
                : undefined,
            transformOrigin: 'center center'
          }}
        >
          {showHandles
            ? HANDLES.map((handle) => {
                const style = handlePosition(handle)
                return (
                  // eslint-disable-next-line no-restricted-syntax -- vrs-155: pointer-capture resize handles need native hit targets
                  <button
                    key={handle}
                    type="button"
                    data-resize-handle={handle}
                    data-testid={`resize-handle-${handle}`}
                    aria-label={`Resize ${handle}`}
                    className="pointer-events-auto absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 border border-action-primary bg-background"
                    style={{ ...style, cursor: HANDLE_CURSOR[handle] }}
                  />
                )
              })
            : null}
          {showHandles && showRotateHandle ? (
            // eslint-disable-next-line no-restricted-syntax -- vrs-155: pointer-capture rotate handle needs native hit target
            <button
              type="button"
              data-rotate-handle="true"
              data-testid="rotate-handle"
              aria-label="Rotate"
              className="pointer-events-auto absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-[18px] rounded-full border border-action-primary bg-background cursor-grab"
            />
          ) : null}
        </div>
      ) : null}
    </>
  )
}

function handlePosition(handle: ResizeHandle): React.CSSProperties {
  const map: Record<ResizeHandle, React.CSSProperties> = {
    nw: { left: '0%', top: '0%' },
    n: { left: '50%', top: '0%' },
    ne: { left: '100%', top: '0%' },
    e: { left: '100%', top: '50%' },
    se: { left: '100%', top: '100%' },
    s: { left: '50%', top: '100%' },
    sw: { left: '0%', top: '100%' },
    w: { left: '0%', top: '50%' }
  }
  return map[handle]
}
