import { useMemo, useState } from 'react'
import type { NativeElement, NativeSlide } from '@shared/slideDocuments'
import { isOperatorGroupId } from '@shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

export interface LayersPanelProps {
  slide: NativeSlide
  selectedIds: readonly string[]
  onSelect: (ids: string[]) => void
  onBringToFront: () => void
  onSendToBack: () => void
  onToggleLock: () => void
  onToggleHide: () => void
  onRename: (elementId: string, name: string) => void
  onGroup: () => void
  onUngroup: () => void
}

function defaultLabel(element: NativeElement): string {
  if (element.name?.trim()) return element.name.trim()
  if (element.kind === 'richText') {
    const text = element.content.blocks
      .map((block) => block.spans.map((span) => span.text).join(''))
      .join(' ')
      .trim()
    return text.slice(0, 28) || 'Text'
  }
  if (element.kind === 'image') return 'Image'
  if (element.kind === 'video') return 'Video'
  return `Shape (${element.shapeType})`
}

/**
 * Layers panel: reorder, lock/unlock, hide/show, rename, group/ungroup.
 * Locked elements remain selectable here (canvas transforms stay blocked).
 */
export function LayersPanel({
  slide,
  selectedIds,
  onSelect,
  onBringToFront,
  onSendToBack,
  onToggleLock,
  onToggleHide,
  onRename,
  onGroup,
  onUngroup
}: LayersPanelProps): React.JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')

  const ordered = useMemo(
    () => [...slide.elements].sort((a, b) => b.zIndex - a.zIndex),
    [slide.elements]
  )

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const canGroup = selectedIds.length >= 2
  const canUngroup = selectedIds.some((id) => {
    const el = slide.elements.find((candidate) => candidate.id === id)
    return isOperatorGroupId(el?.groupId)
  })

  return (
    <div
      className="flex flex-col gap-2xs rounded border border-border-subtle bg-background p-sm"
      data-testid="layers-panel"
    >
      <div className="flex items-center justify-between gap-2xs">
        <label className="text-[10px] font-bold uppercase text-text-secondary">Layers</label>
        <div className="flex flex-wrap gap-3xs">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-1 text-[9px]"
            disabled={selectedIds.length === 0}
            data-testid="layers-bring-front"
            onClick={onBringToFront}
          >
            Front
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-1 text-[9px]"
            disabled={selectedIds.length === 0}
            data-testid="layers-send-back"
            onClick={onSendToBack}
          >
            Back
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-1 text-[9px]"
            disabled={selectedIds.length === 0}
            data-testid="layers-toggle-lock"
            onClick={onToggleLock}
          >
            Lock
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-1 text-[9px]"
            disabled={selectedIds.length === 0}
            data-testid="layers-toggle-hide"
            onClick={onToggleHide}
          >
            Hide
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-1 text-[9px]"
            disabled={!canGroup}
            data-testid="layers-group"
            onClick={onGroup}
          >
            Group
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-1 text-[9px]"
            disabled={!canUngroup}
            data-testid="layers-ungroup"
            onClick={onUngroup}
          >
            Ungroup
          </Button>
        </div>
      </div>

      <ul
        className="flex max-h-48 flex-col gap-3xs overflow-y-auto"
        role="listbox"
        aria-label="Layers"
      >
        {ordered.map((element) => {
          const selected = selectedSet.has(element.id)
          const isEditing = editingId === element.id
          return (
            <li key={element.id}>
              <Button
                type="button"
                variant="ghost"
                role="option"
                aria-selected={selected}
                data-testid={`layer-row-${element.id}`}
                data-locked={element.locked ? 'true' : 'false'}
                data-hidden={element.hidden ? 'true' : 'false'}
                className={`h-auto min-h-0 w-full justify-start gap-2xs rounded px-1 py-0.5 text-left text-[11px] ${
                  selected
                    ? 'bg-action-primary/20 text-action-primary'
                    : 'hover:bg-background-secondary text-text-primary'
                }`}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey) {
                    const next = selected
                      ? selectedIds.filter((id) => id !== element.id)
                      : [...selectedIds, element.id]
                    onSelect(next)
                  } else {
                    onSelect([element.id])
                  }
                }}
                onDoubleClick={() => {
                  setEditingId(element.id)
                  setDraftName(element.name ?? defaultLabel(element))
                }}
              >
                <span className="w-4 shrink-0 text-[9px] text-text-secondary">
                  {element.locked ? 'L' : ''}
                  {element.hidden ? 'H' : ''}
                </span>
                {isEditing ? (
                  <Input
                    autoFocus
                    value={draftName}
                    data-testid={`layer-rename-${element.id}`}
                    className="h-6 flex-1 rounded border border-border bg-background-elevated px-1 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={() => {
                      onRename(element.id, draftName)
                      setEditingId(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onRename(element.id, draftName)
                        setEditingId(null)
                      }
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                  />
                ) : (
                  <span className="truncate flex-1">{defaultLabel(element)}</span>
                )}
                <span className="shrink-0 text-[9px] uppercase text-text-secondary">
                  {element.kind}
                </span>
              </Button>
            </li>
          )
        })}
        {ordered.length === 0 ? (
          <li className="text-[10px] text-text-secondary">No elements</li>
        ) : null}
      </ul>
    </div>
  )
}
