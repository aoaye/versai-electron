import { useMemo } from 'react'
import { transformsEqual, transformRotation } from '@shared/designCanvas'
import type { Transform } from '@shared/slideDocuments'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

export interface TransformInspectorProps {
  transform: Transform | null
  disabled?: boolean
  onChange: (next: Transform) => void
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

export function TransformInspector({
  transform,
  disabled = false,
  onChange
}: TransformInspectorProps): React.JSX.Element {
  const fields = useMemo(() => {
    if (!transform) return null
    return {
      x: transform.x,
      y: transform.y,
      w: transform.w,
      h: transform.h,
      rotation: transformRotation(transform)
    }
  }, [transform])

  if (!fields || !transform) {
    return (
      <div
        data-testid="transform-inspector-empty"
        className="rounded border border-border-subtle bg-background p-sm text-[10px] text-text-muted"
      >
        Select an element to edit its transform.
      </div>
    )
  }

  const commitField = (key: 'x' | 'y' | 'w' | 'h' | 'rotation', raw: string): void => {
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed)) return
    const next: Transform = { ...transform }
    if (key === 'rotation') {
      if (parsed === 0) {
        delete next.rotation
      } else {
        next.rotation = parsed
      }
    } else {
      next[key] = parsed
    }
    if (!transformsEqual(next, transform)) onChange(next)
  }

  return (
    <div
      data-testid="transform-inspector"
      className="rounded border border-border-subtle bg-background p-sm flex flex-col gap-sm"
      role="group"
      aria-label="Element transform"
    >
      <div className="text-[10px] font-bold uppercase text-text-secondary">Transform</div>
      <div className="grid grid-cols-2 gap-xs">
        {(['x', 'y', 'w', 'h', 'rotation'] as const).map((key) => (
          <div key={key} className="flex flex-col gap-2xs">
            <label htmlFor={`transform-${key}`} className="text-[9px] uppercase text-text-muted">
              {key === 'rotation' ? 'Rotation °' : key.toUpperCase()}
            </label>
            <Input
              id={`transform-${key}`}
              data-testid={`transform-field-${key}`}
              type="number"
              step="0.01"
              disabled={disabled}
              defaultValue={formatValue(fields[key])}
              key={`${key}-${formatValue(fields[key])}`}
              onBlur={(event) => commitField(key, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur()
                }
              }}
              className="h-7 text-xs"
              aria-label={`Transform ${key}`}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2xs">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          className="h-6 text-[9px]"
          onClick={() =>
            onChange({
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
    </div>
  )
}
