import type { BoxStyle, TextStyle } from '@shared/slideDocuments'
import { resolveMixedBoxStyle, resolveMixedTextStyle } from '@shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

export interface TextBoxInspectorProps {
  boxStyle?: BoxStyle
  textStyle?: TextStyle
  resolvedFontSizePt?: number | null
  overflowWarning?: string | null
  unresolvedOverflow?: boolean
  onChange: (patch: { boxStyle?: BoxStyle; textStyle?: TextStyle }) => void
  disabled?: boolean
}

/**
 * Text-box chrome + overflow controls. Core Free — no paid capability gates.
 */
export function TextBoxInspector({
  boxStyle,
  textStyle,
  resolvedFontSizePt,
  overflowWarning,
  unresolvedOverflow,
  onChange,
  disabled = false
}: TextBoxInspectorProps): React.JSX.Element {
  const mixedBox = resolveMixedBoxStyle([boxStyle])
  const mixedText = resolveMixedTextStyle([textStyle])

  const patchBox = (partial: Partial<BoxStyle>): void => {
    onChange({ boxStyle: { ...boxStyle, ...partial }, textStyle })
  }

  const patchText = (partial: Partial<TextStyle>): void => {
    onChange({ boxStyle, textStyle: { ...textStyle, ...partial } })
  }

  return (
    <div
      className="flex flex-col gap-2xs"
      data-testid="text-box-inspector"
      data-capability-gate="none"
    >
      <label className="text-[10px] font-bold uppercase text-text-secondary">Text box</label>
      <div className="grid grid-cols-2 gap-2xs">
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Fill
          {/* eslint-disable-next-line no-restricted-syntax -- native color input */}
          <input
            type="color"
            disabled={disabled}
            value={
              typeof mixedBox.backgroundColor === 'string' ? mixedBox.backgroundColor : '#000000'
            }
            onChange={(e) => patchBox({ backgroundColor: e.target.value })}
            className="h-7 w-full cursor-pointer rounded border border-border bg-transparent p-0"
          />
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Opacity
          <Input
            type="number"
            min={0}
            max={1}
            step={0.05}
            disabled={disabled}
            value={typeof mixedBox.opacity === 'number' ? mixedBox.opacity : 1}
            onChange={(e) => patchBox({ opacity: Number(e.target.value) })}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Padding
          <Input
            type="number"
            min={0}
            disabled={disabled}
            value={typeof mixedBox.padding === 'number' ? mixedBox.padding : 0}
            onChange={(e) => patchBox({ padding: Number(e.target.value) })}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Radius
          <Input
            type="number"
            min={0}
            disabled={disabled}
            value={typeof mixedBox.borderRadius === 'number' ? mixedBox.borderRadius : 0}
            onChange={(e) => patchBox({ borderRadius: Number(e.target.value) })}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Border
          <Input
            type="number"
            min={0}
            disabled={disabled}
            value={typeof mixedBox.borderWidth === 'number' ? mixedBox.borderWidth : 0}
            onChange={(e) => patchBox({ borderWidth: Number(e.target.value) })}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Border color
          {/* eslint-disable-next-line no-restricted-syntax -- native color input */}
          <input
            type="color"
            disabled={disabled}
            value={typeof mixedBox.borderColor === 'string' ? mixedBox.borderColor : '#ffffff'}
            onChange={(e) => patchBox({ borderColor: e.target.value })}
            className="h-7 w-full cursor-pointer rounded border border-border bg-transparent p-0"
          />
        </label>
      </div>

      <label className="mt-2xs text-[10px] font-bold uppercase text-text-secondary">
        Paragraph
      </label>
      <div className="grid grid-cols-2 gap-2xs">
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Line height
          <Input
            type="number"
            min={0.8}
            max={3}
            step={0.05}
            disabled={disabled}
            value={typeof mixedText.lineHeight === 'number' ? mixedText.lineHeight : 1.2}
            onChange={(e) => patchText({ lineHeight: Number(e.target.value) })}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Paragraph spacing
          <Input
            type="number"
            min={0}
            disabled={disabled}
            value={typeof mixedText.paragraphSpacing === 'number' ? mixedText.paragraphSpacing : 0}
            onChange={(e) => patchText({ paragraphSpacing: Number(e.target.value) })}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
      </div>

      <label className="mt-2xs text-[10px] font-bold uppercase text-text-secondary">Overflow</label>
      <div className="flex items-center gap-xs">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-pressed={(boxStyle?.overflow ?? 'fixed') === 'fixed'}
          onClick={() => patchBox({ overflow: 'fixed' })}
          className={`h-7 min-h-0 px-2 text-[11px] ${
            (boxStyle?.overflow ?? 'fixed') === 'fixed'
              ? 'bg-action-primary/20 text-action-primary'
              : ''
          }`}
        >
          Fixed
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-pressed={boxStyle?.overflow === 'shrink'}
          onClick={() => patchBox({ overflow: 'shrink' })}
          className={`h-7 min-h-0 px-2 text-[11px] ${
            boxStyle?.overflow === 'shrink' ? 'bg-action-primary/20 text-action-primary' : ''
          }`}
        >
          Shrink
        </Button>
        <label className="flex items-center gap-3xs text-[10px] text-text-secondary">
          Min pt
          <Input
            type="number"
            min={4}
            max={72}
            disabled={disabled || boxStyle?.overflow !== 'shrink'}
            value={boxStyle?.minFontSizePt ?? 8}
            onChange={(e) => patchBox({ minFontSizePt: Number(e.target.value) })}
            className="h-7 w-14 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
      </div>
      {resolvedFontSizePt != null ? (
        <p className="text-[10px] text-text-secondary">
          Resolved size: {resolvedFontSizePt.toFixed(1)}pt
        </p>
      ) : null}
      {overflowWarning ? (
        <p className="text-[10px] text-amber-500" role="status" data-testid="overflow-warning">
          {overflowWarning}
        </p>
      ) : null}
      {unresolvedOverflow ? (
        <p className="text-[10px] text-amber-500" role="status" data-testid="unresolved-overflow">
          Unresolved overflow remains after shrink floor.
        </p>
      ) : null}
    </div>
  )
}
