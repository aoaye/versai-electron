import type { RichTextDocument, TextMark } from '@shared/slideDocuments'
import {
  applyMarkToRange,
  removeMarkFromRange,
  resolveMixedMarkState,
  setBlockAlign,
  setBlockType,
  toggleMarkInRange,
  type DocumentRange,
  type MixedMarkState,
  type TriState
} from '@shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

export interface TextFormatToolbarProps {
  document: RichTextDocument
  range: DocumentRange
  onDocumentChange: (next: RichTextDocument) => void
  /** Core Free — never gate these controls. */
  disabled?: boolean
  /** Collapsed caret: pending marks applied to the next typed character. */
  pendingMarks?: TextMark[]
  onPendingMarksChange?: (marks: TextMark[]) => void
}

function pressed(state: TriState): boolean | 'mixed' {
  if (state === 'mixed') return 'mixed'
  return state
}

function FormatButton({
  label,
  title,
  state,
  onClick,
  disabled
}: {
  label: string
  title: string
  state: TriState
  onClick: () => void
  disabled?: boolean
}): React.JSX.Element {
  const value = pressed(state)
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      title={title}
      aria-pressed={value === true}
      aria-label={title}
      disabled={disabled}
      data-indeterminate={value === 'mixed' ? 'true' : undefined}
      onClick={onClick}
      className={`h-7 min-h-0 px-2 text-[11px] font-bold ${
        value === true
          ? 'bg-action-primary/20 text-action-primary'
          : value === 'mixed'
            ? 'bg-background-secondary text-text-secondary italic'
            : 'text-text-primary'
      }`}
    >
      {label}
      {value === 'mixed' ? '…' : ''}
    </Button>
  )
}

export function TextFormatToolbar({
  document,
  range,
  onDocumentChange,
  disabled = false,
  pendingMarks = [],
  onPendingMarksChange
}: TextFormatToolbarProps): React.JSX.Element {
  const collapsed =
    range.start.blockIndex === range.end.blockIndex && range.start.offset === range.end.offset
  const mixed: MixedMarkState = resolveMixedMarkState(document, range)

  const effectiveTri = (key: 'bold' | 'italic' | 'underline' | 'strikethrough'): TriState => {
    if (collapsed && onPendingMarksChange) {
      return pendingMarks.some((mark) => mark.type === key)
    }
    return mixed[key]
  }

  const toggle = (
    type: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript'
  ): void => {
    if (collapsed && onPendingMarksChange) {
      const has = pendingMarks.some((mark) => mark.type === type)
      const next = has
        ? pendingMarks.filter((mark) => mark.type !== type)
        : [...pendingMarks, { type } as TextMark]
      onPendingMarksChange(next)
      return
    }
    onDocumentChange(toggleMarkInRange(document, range, type))
  }

  const applyValueMark = (mark: TextMark): void => {
    if (collapsed && onPendingMarksChange) {
      const next = [...pendingMarks.filter((candidate) => candidate.type !== mark.type), mark]
      onPendingMarksChange(next)
      return
    }
    onDocumentChange(applyMarkToRange(document, range, mark))
  }

  const clearMark = (type: TextMark['type']): void => {
    if (collapsed && onPendingMarksChange) {
      onPendingMarksChange(pendingMarks.filter((mark) => mark.type !== type))
      return
    }
    onDocumentChange(removeMarkFromRange(document, range, type))
  }

  return (
    <div
      className="flex flex-wrap items-center gap-3xs"
      data-testid="text-format-toolbar"
      data-capability-gate="none"
    >
      <FormatButton
        label="B"
        title="Bold"
        state={effectiveTri('bold')}
        disabled={disabled}
        onClick={() => toggle('bold')}
      />
      <FormatButton
        label="I"
        title="Italic"
        state={effectiveTri('italic')}
        disabled={disabled}
        onClick={() => toggle('italic')}
      />
      <FormatButton
        label="U"
        title="Underline"
        state={effectiveTri('underline')}
        disabled={disabled}
        onClick={() => toggle('underline')}
      />
      <FormatButton
        label="S"
        title="Strikethrough"
        state={effectiveTri('strikethrough')}
        disabled={disabled}
        onClick={() => toggle('strikethrough')}
      />
      <label className="flex items-center gap-3xs text-[10px] text-text-secondary">
        Color
        {/* eslint-disable-next-line no-restricted-syntax -- native color input */}
        <input
          type="color"
          aria-label="Glyph fill"
          disabled={disabled}
          value={typeof mixed.color === 'string' ? mixed.color : '#ffffff'}
          onChange={(e) => applyValueMark({ type: 'color', value: e.target.value })}
          className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent p-0"
        />
      </label>
      <label className="flex items-center gap-3xs text-[10px] text-text-secondary">
        Highlight
        {/* eslint-disable-next-line no-restricted-syntax -- native color input */}
        <input
          type="color"
          aria-label="Highlight"
          disabled={disabled}
          value={typeof mixed.highlight === 'string' ? mixed.highlight : '#ffff00'}
          onChange={(e) => applyValueMark({ type: 'highlight', value: e.target.value })}
          className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent p-0"
        />
      </label>
      <label className="flex items-center gap-3xs text-[10px] text-text-secondary">
        Size
        <Input
          type="number"
          min={6}
          max={200}
          disabled={disabled}
          aria-label="Font size"
          value={typeof mixed.fontSize === 'number' ? mixed.fontSize : ''}
          placeholder={mixed.fontSize === 'mixed' ? 'Mixed' : ''}
          onChange={(e) => {
            const value = Number(e.target.value)
            if (!Number.isFinite(value)) return
            applyValueMark({ type: 'fontSize', value })
          }}
          className="h-6 w-14 rounded border border-border bg-background-elevated px-1 text-[11px]"
        />
      </label>
      <label className="flex items-center gap-3xs text-[10px] text-text-secondary">
        Font
        <Input
          type="text"
          disabled={disabled}
          aria-label="Font family"
          value={typeof mixed.fontFamily === 'string' ? mixed.fontFamily : ''}
          placeholder={mixed.fontFamily === 'mixed' ? 'Mixed' : 'Family'}
          onChange={(e) => {
            const value = e.target.value.trim()
            if (!value) clearMark('fontFamily')
            else applyValueMark({ type: 'fontFamily', value })
          }}
          className="h-6 w-24 rounded border border-border bg-background-elevated px-1 text-[11px]"
        />
      </label>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        title="Outline"
        aria-pressed={mixed.outline !== null && mixed.outline !== 'mixed'}
        onClick={() => applyValueMark({ type: 'outline', color: '#000000', width: 1 })}
        className="h-7 min-h-0 px-2 text-[11px]"
      >
        Outline{mixed.outline === 'mixed' ? '…' : ''}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        title="Shadow"
        onClick={() =>
          applyValueMark({
            type: 'shadow',
            color: 'rgba(0,0,0,0.5)',
            blur: 4,
            offsetX: 1,
            offsetY: 1
          })
        }
        className="h-7 min-h-0 px-2 text-[11px]"
      >
        Shadow{mixed.shadow === 'mixed' ? '…' : ''}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        title="Bullet list"
        aria-pressed={mixed.blockType === 'bullet'}
        onClick={() => onDocumentChange(setBlockType(document, range, 'bullet'))}
        className="h-7 min-h-0 px-2 text-[11px]"
      >
        • List{mixed.blockType === 'mixed' ? '…' : ''}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        title="Numbered list"
        aria-pressed={mixed.blockType === 'numbered'}
        onClick={() => onDocumentChange(setBlockType(document, range, 'numbered'))}
        className="h-7 min-h-0 px-2 text-[11px]"
      >
        1. List
      </Button>
      {(['left', 'center', 'right', 'justify'] as const).map((align) => (
        <Button
          key={align}
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          title={`Align ${align}`}
          aria-pressed={mixed.align === align}
          onClick={() => onDocumentChange(setBlockAlign(document, range, align))}
          className={`h-7 min-h-0 px-2 text-[10px] capitalize ${
            mixed.align === align ? 'bg-action-primary/20 text-action-primary' : ''
          }`}
        >
          {align[0]}
          {mixed.align === 'mixed' && align === 'left' ? '…' : ''}
        </Button>
      ))}
    </div>
  )
}
