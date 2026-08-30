import {
  ASPECT_FAMILY_DIMENSIONS,
  aspectTargetLabel,
  type DisplayAspectFamily,
  type DisplayAspectTarget
} from '@shared/displayTemplates'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

const NAMED_FAMILIES: Exclude<DisplayAspectFamily, 'custom'>[] = [
  '16:9',
  '16:10',
  '4:3',
  'portrait',
  'ultrawide'
]

export interface AspectSwitcherProps {
  active: DisplayAspectTarget
  onChange: (target: DisplayAspectTarget) => void
  disabled?: boolean
  /** Families that have an authored variant (for badges). */
  variantFamilies?: ReadonlySet<DisplayAspectFamily | string>
}

/**
 * Aspect / custom-size switcher for the display template editor (VRS-159).
 */
export function AspectSwitcher({
  active,
  onChange,
  disabled = false,
  variantFamilies
}: AspectSwitcherProps): React.JSX.Element {
  const customWidth = active.family === 'custom' ? (active.width ?? 1920) : 1920
  const customHeight = active.family === 'custom' ? (active.height ?? 1080) : 1080

  return (
    <div
      data-testid="aspect-switcher"
      className="flex flex-wrap items-center gap-2xs"
      role="group"
      aria-label="Preview aspect ratio"
    >
      <span className="text-[9px] uppercase text-text-muted">Aspect</span>
      {NAMED_FAMILIES.map((family) => {
        const dims = ASPECT_FAMILY_DIMENSIONS[family]
        const pressed = active.family === family
        const hasVariant = variantFamilies?.has(family)
        return (
          <Button
            key={family}
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 text-[9px]"
            data-testid={`aspect-${family}`}
            data-has-variant={hasVariant ? 'true' : 'false'}
            aria-pressed={pressed}
            disabled={disabled}
            title={`${family} · ${dims.width}×${dims.height}`}
            onClick={() => onChange({ family })}
          >
            {family}
            {hasVariant ? ' ●' : ''}
          </Button>
        )
      })}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 text-[9px]"
        data-testid="aspect-custom"
        data-has-variant={variantFamilies?.has('custom') ? 'true' : 'false'}
        aria-pressed={active.family === 'custom'}
        disabled={disabled}
        onClick={() => onChange({ family: 'custom', width: customWidth, height: customHeight })}
      >
        Custom
      </Button>
      {active.family === 'custom' ? (
        <div className="flex items-center gap-3xs" data-testid="aspect-custom-size">
          <Input
            type="number"
            min={1}
            className="h-6 w-16 text-[10px]"
            aria-label="Custom width"
            data-testid="aspect-custom-width"
            value={customWidth}
            disabled={disabled}
            onChange={(event) => {
              const width = Math.max(1, Number(event.target.value) || 1)
              onChange({ family: 'custom', width, height: customHeight })
            }}
          />
          <span className="text-[9px] text-text-muted">×</span>
          <Input
            type="number"
            min={1}
            className="h-6 w-16 text-[10px]"
            aria-label="Custom height"
            data-testid="aspect-custom-height"
            value={customHeight}
            disabled={disabled}
            onChange={(event) => {
              const height = Math.max(1, Number(event.target.value) || 1)
              onChange({ family: 'custom', width: customWidth, height })
            }}
          />
        </div>
      ) : null}
      <span className="text-[9px] text-text-secondary" data-testid="aspect-active-label">
        {aspectTargetLabel(active)}
      </span>
    </div>
  )
}
