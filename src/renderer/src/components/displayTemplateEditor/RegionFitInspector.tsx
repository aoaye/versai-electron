import type {
  DisplayTemplateFitPriority,
  DisplayTemplateRegion,
  DisplayTemplateSizeMode
} from '@shared/displayTemplates'
import { Input } from '@/components/ui/Input'

export interface RegionFitInspectorProps {
  region: DisplayTemplateRegion | null
  disabled?: boolean
  onChange: (patch: {
    sizeMode?: DisplayTemplateSizeMode
    preferredSizePt?: number
    minSizePt?: number
    fitPriority?: DisplayTemplateFitPriority
  }) => void
}

/** Fit / font-size controls. Core Free. */
export function RegionFitInspector({
  region,
  disabled = false,
  onChange
}: RegionFitInspectorProps): React.JSX.Element {
  if (!region) {
    return (
      <div
        data-testid="region-fit-inspector-empty"
        className="rounded border border-border-subtle bg-background p-sm text-[10px] text-text-muted"
      >
        Select a region to edit fit.
      </div>
    )
  }

  return (
    <div
      data-testid="region-fit-inspector"
      data-capability-gate="none"
      className="rounded border border-border-subtle bg-background p-sm flex flex-col gap-sm"
    >
      <div className="text-[10px] font-bold uppercase text-text-secondary">Fit</div>
      <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
        Size mode
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact fit inspector select */}
        <select
          data-testid="region-size-mode"
          disabled={disabled}
          className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px] text-text-primary"
          value={region.sizeMode}
          onChange={(event) =>
            onChange({ sizeMode: event.target.value as DisplayTemplateSizeMode })
          }
        >
          <option value="fixed">Fixed</option>
          <option value="auto-fit">Auto-fit</option>
        </select>
      </label>
      <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
        Preferred pt
        <Input
          data-testid="region-preferred-size"
          type="number"
          min={1}
          disabled={disabled}
          value={region.preferredSizePt}
          onChange={(event) => onChange({ preferredSizePt: Number(event.target.value) })}
          className="h-7 text-xs"
        />
      </label>
      <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
        Min pt
        <Input
          data-testid="region-min-size"
          type="number"
          min={1}
          disabled={disabled}
          value={region.minSizePt}
          onChange={(event) => onChange({ minSizePt: Number(event.target.value) })}
          className="h-7 text-xs"
        />
      </label>
      <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
        Fit priority
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact fit inspector select */}
        <select
          data-testid="region-fit-priority"
          disabled={disabled}
          className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px] text-text-primary"
          value={region.fitPriority}
          onChange={(event) =>
            onChange({ fitPriority: event.target.value as DisplayTemplateFitPriority })
          }
        >
          <option value="preserve-font">Preserve font</option>
          <option value="balanced">Balanced</option>
          <option value="minimize-pages">Minimize pages</option>
        </select>
      </label>
    </div>
  )
}
