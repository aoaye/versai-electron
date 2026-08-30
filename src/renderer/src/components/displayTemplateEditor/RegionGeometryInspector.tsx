import { useMemo } from 'react'
import { transformsEqual } from '@shared/designCanvas'
import type { DisplayTemplateRegion, TemplateEdges } from '@shared/displayTemplates'
import type { Transform } from '@shared/slideDocuments'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

export interface RegionGeometryInspectorProps {
  transform: Transform | null
  region: DisplayTemplateRegion | null
  disabled?: boolean
  onChangeTransform: (next: Transform) => void
  onChangePadding?: (padding: TemplateEdges) => void
  onChangeAlign?: (patch: {
    horizontalAlign?: DisplayTemplateRegion['horizontalAlign']
    verticalAlign?: DisplayTemplateRegion['verticalAlign']
  }) => void
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

/**
 * Numeric geometry + padding + alignment. No rotation (display regions).
 * Core Free — no paid capability gates.
 */
export function RegionGeometryInspector({
  transform,
  region,
  disabled = false,
  onChangeTransform,
  onChangePadding,
  onChangeAlign
}: RegionGeometryInspectorProps): React.JSX.Element {
  const fields = useMemo(() => {
    if (!transform) return null
    return { x: transform.x, y: transform.y, w: transform.w, h: transform.h }
  }, [transform])

  if (!fields || !transform || !region) {
    return (
      <div
        data-testid="region-geometry-inspector-empty"
        className="rounded border border-border-subtle bg-background p-sm text-[10px] text-text-muted"
      >
        Select a region to edit geometry.
      </div>
    )
  }

  const commitField = (key: 'x' | 'y' | 'w' | 'h', raw: string): void => {
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed)) return
    const next: Transform = { ...transform, [key]: parsed }
    if (!transformsEqual(next, transform)) onChangeTransform(next)
  }

  const commitPad = (key: keyof TemplateEdges, raw: string): void => {
    if (!onChangePadding) return
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed)) return
    onChangePadding({ ...region.padding, [key]: parsed })
  }

  return (
    <div
      data-testid="region-geometry-inspector"
      data-capability-gate="none"
      className="rounded border border-border-subtle bg-background p-sm flex flex-col gap-sm"
      role="group"
      aria-label="Region geometry"
    >
      <div className="text-[10px] font-bold uppercase text-text-secondary">Geometry</div>
      <div className="grid grid-cols-2 gap-xs">
        {(['x', 'y', 'w', 'h'] as const).map((key) => (
          <div key={key} className="flex flex-col gap-2xs">
            <label htmlFor={`region-${key}`} className="text-[9px] uppercase text-text-muted">
              {key.toUpperCase()}
            </label>
            <Input
              id={`region-${key}`}
              data-testid={`region-field-${key}`}
              type="number"
              step="0.01"
              disabled={disabled}
              defaultValue={formatValue(fields[key])}
              key={`${key}-${formatValue(fields[key])}`}
              onBlur={(event) => commitField(key, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              className="h-7 text-xs"
              aria-label={`Region ${key}`}
            />
          </div>
        ))}
      </div>

      <div className="text-[10px] font-bold uppercase text-text-secondary">Padding %</div>
      <div className="grid grid-cols-2 gap-xs">
        {(['top', 'right', 'bottom', 'left'] as const).map((key) => (
          <div key={key} className="flex flex-col gap-2xs">
            <label htmlFor={`region-pad-${key}`} className="text-[9px] uppercase text-text-muted">
              {key}
            </label>
            <Input
              id={`region-pad-${key}`}
              data-testid={`region-padding-${key}`}
              type="number"
              step="0.5"
              disabled={disabled || !onChangePadding}
              defaultValue={formatValue(region.padding[key])}
              key={`pad-${key}-${formatValue(region.padding[key])}`}
              onBlur={(event) => commitPad(key, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              className="h-7 text-xs"
              aria-label={`Padding ${key}`}
            />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-xs">
        <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
          H align
          {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact geometry inspector select */}
          <select
            data-testid="region-h-align"
            disabled={disabled || !onChangeAlign}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px] text-text-primary"
            value={region.horizontalAlign}
            onChange={(event) =>
              onChangeAlign?.({
                horizontalAlign: event.target.value as DisplayTemplateRegion['horizontalAlign']
              })
            }
          >
            <option value="start">Start</option>
            <option value="center">Center</option>
            <option value="end">End</option>
          </select>
        </label>
        <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
          V align
          {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact geometry inspector select */}
          <select
            data-testid="region-v-align"
            disabled={disabled || !onChangeAlign}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px] text-text-primary"
            value={region.verticalAlign}
            onChange={(event) =>
              onChangeAlign?.({
                verticalAlign: event.target.value as DisplayTemplateRegion['verticalAlign']
              })
            }
          >
            <option value="start">Start</option>
            <option value="center">Center</option>
            <option value="end">End</option>
          </select>
        </label>
      </div>

      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={disabled}
        className="h-6 text-[9px]"
        onClick={() =>
          onChangeTransform({
            ...transform,
            x: Math.round(transform.x),
            y: Math.round(transform.y),
            w: Math.round(transform.w),
            h: Math.round(transform.h)
          })
        }
      >
        Round
      </Button>
    </div>
  )
}
