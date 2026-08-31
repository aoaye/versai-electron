import type {
  DisplayTemplateRegion,
  DisplayTemplateRegionRole,
  DisplayTemplateSplitRules
} from '@shared/displayTemplates'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

const REGION_ROLES: DisplayTemplateRegionRole[] = [
  'body',
  'reference',
  'title',
  'section',
  'speaker',
  'caption',
  'custom'
]

export interface RegionVisibilityInspectorProps {
  region: DisplayTemplateRegion | null
  disabled?: boolean
  onChangeVisible: (visible: boolean) => void
  onChangeZIndex: (zIndex: number) => void
  onChangeRole?: (role: DisplayTemplateRegionRole) => void
  onBringForward?: () => void
  onSendBackward?: () => void
}

/** Visibility + layer order. Core Free. */
export function RegionVisibilityInspector({
  region,
  disabled = false,
  onChangeVisible,
  onChangeZIndex,
  onChangeRole,
  onBringForward,
  onSendBackward
}: RegionVisibilityInspectorProps): React.JSX.Element {
  if (!region) {
    return (
      <div
        data-testid="region-visibility-inspector-empty"
        className="rounded border border-border-subtle bg-background p-sm text-[10px] text-text-muted"
      >
        Select a region to edit visibility.
      </div>
    )
  }

  return (
    <div
      data-testid="region-visibility-inspector"
      data-capability-gate="none"
      className="rounded border border-border-subtle bg-background p-sm flex flex-col gap-sm"
    >
      <div className="text-[10px] font-bold uppercase text-text-secondary">Visibility / layer</div>
      <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
        Role
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact role picker */}
        <select
          data-testid="region-role"
          disabled={disabled || !onChangeRole}
          className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px] text-text-primary"
          value={region.role}
          onChange={(event) => onChangeRole?.(event.target.value as DisplayTemplateRegionRole)}
        >
          {REGION_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2xs text-[11px] text-text-primary">
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact visibility checkbox */}
        <input
          type="checkbox"
          data-testid="region-visible"
          disabled={disabled}
          checked={region.visible}
          onChange={(event) => onChangeVisible(event.target.checked)}
        />
        Visible
      </label>
      <label className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
        Z-index
        <Input
          data-testid="region-z-index"
          type="number"
          disabled={disabled}
          value={region.zIndex}
          onChange={(event) => onChangeZIndex(Number(event.target.value))}
          className="h-7 text-xs"
        />
      </label>
      <div className="flex gap-2xs">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          data-testid="region-bring-forward"
          disabled={disabled || !onBringForward}
          onClick={onBringForward}
        >
          Forward
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[9px]"
          data-testid="region-send-backward"
          disabled={disabled || !onSendBackward}
          onClick={onSendBackward}
        >
          Backward
        </Button>
      </div>
    </div>
  )
}

export interface SplitRulesInspectorProps {
  splitRules: DisplayTemplateSplitRules
  disabled?: boolean
  onChange: (rules: DisplayTemplateSplitRules) => void
}

/**
 * Split-rule fields edit template budgets applied before measurement pagination.
 * Core Free.
 */
export function SplitRulesInspector({
  splitRules,
  disabled = false,
  onChange
}: SplitRulesInspectorProps): React.JSX.Element {
  const patch = (key: keyof DisplayTemplateSplitRules, raw: string): void => {
    if (raw.trim() === '') {
      onChange({ ...splitRules, [key]: undefined })
      return
    }
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed)) return
    // Coerce to positive integers; 0 / negative clear the field (treated as unset).
    const coerced = Math.floor(parsed)
    onChange({ ...splitRules, [key]: coerced >= 1 ? coerced : undefined })
  }

  return (
    <div
      data-testid="split-rules-inspector"
      data-capability-gate="none"
      className="rounded border border-border-subtle bg-background p-sm flex flex-col gap-sm"
    >
      <div className="text-[10px] font-bold uppercase text-text-secondary">Split rules</div>
      <p className="text-[9px] text-text-muted">
        Active upper bounds before auto-fit and overflow pagination. Leave blank for
        measurement-only splitting.
      </p>
      {(
        [
          ['maxCharacters', 'Max characters'],
          ['maxWords', 'Max words'],
          ['maxLines', 'Max lines'],
          ['linesPerSlide', 'Lines per slide']
        ] as const
      ).map(([key, label]) => (
        <label key={key} className="flex flex-col gap-2xs text-[9px] uppercase text-text-muted">
          {label}
          <Input
            data-testid={`split-rule-${key}`}
            type="number"
            min={1}
            step={1}
            disabled={disabled}
            value={splitRules[key] ?? ''}
            onChange={(event) => patch(key, event.target.value)}
            className="h-7 text-xs"
          />
        </label>
      ))}
    </div>
  )
}
