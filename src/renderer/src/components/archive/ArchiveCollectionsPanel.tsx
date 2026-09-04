import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Input, Textarea } from '../ui'
import { useArchiveStore } from '../../stores/archiveStore'
import { formatArchiveDate } from './labels'
import type {
  ArchiveEvidenceKind,
  ArchiveEvidenceRef,
  ArchiveSearchHit
} from '../../../../shared/serviceArchive'
import { archiveEvidenceRefIdentity } from '../../../../shared/serviceArchive'

export interface ArchiveCollectionsPanelProps {
  /** Currently focused search hit. When present, "Add to collection" is enabled. */
  selectedHit: ArchiveSearchHit | null
}

/** Map ingest source keys onto ArchiveEvidenceKind when hit.evidenceRef is absent. */
function evidenceKindForSourceKey(sourceKey: string): ArchiveEvidenceKind {
  switch (sourceKey) {
    case 'transcript':
      return 'transcript_segment'
    case 'topics':
      return 'topic_detection_version'
    case 'facts':
      return 'fact_version'
    case 'notes':
      return 'note_version'
    case 'plans':
      return 'plan_snapshot'
    case 'timelines':
      return 'timeline_version'
    default:
      return 'transcript_segment'
  }
}

function evidenceRefFromHit(hit: ArchiveSearchHit): ArchiveEvidenceRef {
  if (hit.evidenceRef) return hit.evidenceRef
  return {
    kind: evidenceKindForSourceKey(hit.sourceKey),
    id: hit.sourceRecordId
  }
}

/**
 * Collections side panel (VRS-272). Supports create, select, add-current-hit,
 * per-item manual notes, remove, and reference-only / self-contained exports.
 * Reordering is exposed via up/down buttons — good enough without adding
 * dnd-kit here; the store call underneath accepts any deterministic order.
 */
export function ArchiveCollectionsPanel({
  selectedHit
}: ArchiveCollectionsPanelProps): React.ReactElement {
  const collections = useArchiveStore((s) => s.collections)
  const collectionsLoading = useArchiveStore((s) => s.collectionsLoading)
  const collectionsError = useArchiveStore((s) => s.collectionsError)
  const selectedId = useArchiveStore((s) => s.selectedCollectionId)
  const selected = useArchiveStore((s) => s.selectedCollection)
  const selectedLoading = useArchiveStore((s) => s.selectedCollectionLoading)
  const selectedError = useArchiveStore((s) => s.selectedCollectionError)
  const refresh = useArchiveStore((s) => s.refreshCollections)
  const select = useArchiveStore((s) => s.selectCollection)
  const create = useArchiveStore((s) => s.createCollection)
  const remove = useArchiveStore((s) => s.deleteCollection)
  const addRef = useArchiveStore((s) => s.addRefToCollection)
  const removeItem = useArchiveStore((s) => s.removeCollectionItem)
  const updateNote = useArchiveStore((s) => s.updateCollectionItemNote)
  const reorder = useArchiveStore((s) => s.reorderCollectionItems)
  const exportMd = useArchiveStore((s) => s.exportCollectionMarkdown)
  const exportJson = useArchiveStore((s) => s.exportCollectionJson)

  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    void refresh()
  }, [refresh])

  const hitRef = useMemo<ArchiveEvidenceRef | null>(() => {
    if (!selectedHit) return null
    return evidenceRefFromHit(selectedHit)
  }, [selectedHit])

  const handleCreate = useCallback(async () => {
    if (newName.trim().length === 0 || creating) return
    setCreating(true)
    const created = await create(newName.trim())
    setCreating(false)
    if (created) {
      setNewName('')
      await select(created.id)
    }
  }, [create, creating, newName, select])

  const handleAddCurrent = useCallback(async () => {
    if (!selectedId || !hitRef) return
    await addRef({ collectionId: selectedId, ref: hitRef })
  }, [addRef, hitRef, selectedId])

  const items = selected?.items ?? []

  return (
    <section
      className="flex min-h-0 flex-col gap-2xs rounded-sm border border-border-subtle bg-background-elevated p-xs"
      aria-label="Archive collections"
      data-testid="archive-collections-panel"
    >
      <header className="flex items-center justify-between">
        <h3 className="text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
          Collections
        </h3>
        <span className="text-[9px] text-text-muted">{collections.length}</span>
      </header>

      {collectionsError ? (
        <p className="text-[10px] text-action-danger" role="alert">
          {collectionsError}
        </p>
      ) : null}

      <div className="flex items-center gap-2xs">
        <Input
          type="text"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="New collection name"
          maxLength={200}
          className="h-6 text-[10px]"
          aria-label="New collection name"
          data-testid="archive-collection-new-name"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 text-[9px]"
          onClick={() => void handleCreate()}
          disabled={creating || newName.trim().length === 0}
          data-testid="archive-collection-create"
        >
          {creating ? 'Creating…' : 'New'}
        </Button>
      </div>

      {collectionsLoading ? (
        <p className="text-[10px] text-text-muted" role="status">
          Loading…
        </p>
      ) : collections.length === 0 ? (
        <p className="text-[10px] text-text-muted">
          No collections yet. Create one to start pinning evidence refs.
        </p>
      ) : (
        <ul className="flex flex-col gap-2xs" role="list">
          {collections.map((collection) => {
            const isActive = collection.id === selectedId
            return (
              <li
                key={collection.id}
                className={[
                  'flex items-center justify-between gap-2xs rounded-sm border px-2xs py-[2px] text-[10px]',
                  isActive
                    ? 'border-action-primary/60 bg-action-primary/10'
                    : 'border-border-subtle bg-background hover:border-border-strong'
                ].join(' ')}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void select(isActive ? null : collection.id)}
                  className="h-auto min-w-0 flex-1 flex-col items-start justify-start px-2xs py-[2px] text-left text-[10px] hover:bg-transparent"
                  aria-pressed={isActive}
                  data-testid="archive-collection-select"
                >
                  <span className="block truncate font-semibold text-text-primary">
                    {collection.name}
                  </span>
                  <span className="text-[9px] text-text-muted">
                    {collection.itemCount} item{collection.itemCount === 1 ? '' : 's'} ·{' '}
                    {formatArchiveDate(collection.updatedAt)}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-5 px-2xs text-[9px] text-action-danger"
                  onClick={() => void remove(collection.id)}
                  aria-label={`Delete collection ${collection.name}`}
                  data-testid="archive-collection-delete"
                >
                  Delete
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      {selectedId ? (
        <div
          className="flex min-h-0 flex-col gap-2xs border-t border-border-subtle pt-2xs"
          data-testid="archive-collection-detail"
        >
          <div className="flex flex-wrap items-center justify-between gap-2xs">
            <span className="text-[10px] font-semibold text-text-primary">
              {selected?.collection.name ?? 'Collection'}
            </span>
            <div className="flex flex-wrap gap-2xs">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[9px]"
                onClick={() => void handleAddCurrent()}
                disabled={!hitRef}
                title={
                  hitRef
                    ? 'Add the currently focused search hit to this collection.'
                    : 'Select a search hit first.'
                }
                data-testid="archive-collection-add-current"
              >
                Add current hit
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[9px]"
                onClick={() => void exportMd(selectedId, 'reference_only')}
                data-testid="archive-collection-export-md"
              >
                Export MD (ref-only)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[9px]"
                onClick={() => void exportJson(selectedId, 'reference_only')}
                data-testid="archive-collection-export-json"
              >
                Export JSON (ref-only)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[9px]"
                onClick={() => void exportMd(selectedId, 'self_contained')}
                data-testid="archive-collection-export-md-self"
              >
                Export MD (self-contained)…
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[9px]"
                onClick={() => void exportJson(selectedId, 'self_contained')}
                data-testid="archive-collection-export-json-self"
              >
                Export JSON (self-contained)…
              </Button>
            </div>
          </div>

          {selectedError ? (
            <p className="text-[10px] text-action-danger" role="alert">
              {selectedError}
            </p>
          ) : null}
          {selectedLoading ? (
            <p className="text-[10px] text-text-muted" role="status">
              Loading collection…
            </p>
          ) : null}

          {items.length === 0 ? (
            <p className="text-[10px] text-text-muted">
              Empty collection — select a hit above and click “Add current hit”.
            </p>
          ) : (
            <ul className="flex flex-col gap-2xs" role="list">
              {items.map((item, index) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-2xs rounded-sm border border-border-subtle bg-background p-2xs text-[10px]"
                  data-testid="archive-collection-item"
                >
                  <div className="flex items-start justify-between gap-2xs">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-text-primary">
                        {item.ref.kind} · {item.ref.id}
                      </div>
                      <div className="text-[9px] text-text-muted">
                        {archiveEvidenceRefIdentity(item.ref)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-[2px]">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-5 px-2xs text-[9px]"
                        disabled={index === 0}
                        onClick={() => {
                          const ids = items.map((entry) => entry.id)
                          const [moved] = ids.splice(index, 1)
                          if (moved !== undefined) ids.splice(index - 1, 0, moved)
                          void reorder(selectedId, ids)
                        }}
                        aria-label="Move up"
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-5 px-2xs text-[9px]"
                        disabled={index === items.length - 1}
                        onClick={() => {
                          const ids = items.map((entry) => entry.id)
                          const [moved] = ids.splice(index, 1)
                          if (moved !== undefined) ids.splice(index + 1, 0, moved)
                          void reorder(selectedId, ids)
                        }}
                        aria-label="Move down"
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-5 px-2xs text-[9px] text-action-danger"
                        onClick={() => void removeItem(item.id)}
                        aria-label="Remove from collection"
                        data-testid="archive-collection-item-remove"
                      >
                        ×
                      </Button>
                    </div>
                  </div>
                  <ManualNoteField
                    key={`${item.id}:${item.updatedAt}`}
                    itemId={item.id}
                    initialValue={item.manualNote ?? ''}
                    onSave={updateNote}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  )
}

interface ManualNoteFieldProps {
  itemId: string
  initialValue: string
  onSave: (itemId: string, manualNote: string | null) => Promise<boolean>
}

function ManualNoteField({
  itemId,
  initialValue,
  onSave
}: ManualNoteFieldProps): React.ReactElement {
  const [value, setValue] = useState(initialValue)
  const [dirty, setDirty] = useState(false)
  return (
    <div className="flex flex-col gap-[2px]">
      <label
        htmlFor={`archive-manual-note-${itemId}`}
        className="text-[9px] font-semibold uppercase tracking-wide text-text-muted"
      >
        Manual note
      </label>
      <Textarea
        id={`archive-manual-note-${itemId}`}
        className="min-h-[36px] rounded-sm border border-border-subtle bg-background px-2xs py-[2px] text-[10px] text-text-primary focus:border-action-primary focus:outline-none"
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setDirty(true)
        }}
        placeholder="Optional note (never confused with source evidence)"
        maxLength={4000}
        data-testid="archive-collection-item-note"
      />
      {dirty ? (
        <div className="flex items-center gap-2xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-5 px-2xs text-[9px]"
            onClick={async () => {
              const trimmed = value.trim()
              const ok = await onSave(itemId, trimmed.length > 0 ? trimmed : null)
              if (ok) setDirty(false)
            }}
          >
            Save note
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-5 px-2xs text-[9px]"
            onClick={() => {
              setValue(initialValue)
              setDirty(false)
            }}
          >
            Reset
          </Button>
        </div>
      ) : null}
    </div>
  )
}
