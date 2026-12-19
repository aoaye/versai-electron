import { useEffect, useState } from 'react'
import type { ProjectItem, SongWithTags } from '../../../../shared/types'
import { editAgendaSong, songOccurrences, sourceId } from '../../agenda/editSong'
import { openSongDocumentFromLibrary } from '../../documents/songDocumentActions'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { Button, Dialog, Textarea } from '../ui'

export function AgendaSongDialog({
  item,
  onClose,
  onSaved
}: {
  item: ProjectItem
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const [plan] = useState(() => useServiceFlowStore.getState())
  const initial =
    item.serviceLyrics ?? (plan.slidesByItemId[item.id] ?? []).map((s) => s.text).join('\n\n')
  const [lyrics, setLyrics] = useState(initial)
  const [source, setSource] = useState<SongWithTags | null>()
  const [compare, setCompare] = useState(false)
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = sourceId(item)
  const occurrences = songOccurrences(plan, item)
  useEffect(() => {
    if (!id) return
    let disposed = false
    void window.api.songs
      .getById(id)
      .then((r) => {
        if (!disposed) setSource(r.success ? (r.data ?? null) : null)
      })
      .catch(() => {
        if (!disposed) setSource(null)
      })
    return () => {
      disposed = true
    }
  }, [id])
  async function save(value: string | SongWithTags): Promise<void> {
    setBusy(true)
    try {
      await editAgendaSong(plan, item, all, value)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the agenda.')
      setBusy(false)
    }
  }
  return (
    <Dialog
      isOpen
      title="Edit lyrics"
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || !lyrics.trim() || (!all && lyrics === initial)}
            onClick={() => void save(lyrics)}
          >
            Save to service
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm text-sm max-h-[60vh] overflow-y-auto">
        {occurrences.length > 1 && (
          <div className="flex flex-wrap gap-xs">
            <Button
              aria-pressed={!all}
              variant={!all ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() => setAll(false)}
            >
              This occurrence
            </Button>
            <Button
              aria-pressed={all}
              variant={all ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() => setAll(true)}
            >
              All {occurrences.length} in service
            </Button>
          </div>
        )}
        <ul className="text-xs text-text-secondary break-words">
          {(all ? occurrences : [item]).map((i) => (
            <li key={i.id}>
              #{plan.items.indexOf(i) + 1} · {i.title} ·{' '}
              {i.serviceLyrics !== undefined ? 'Custom lyrics · ' : ''}
              {i.songVersionId ?? 'No saved version'}
            </li>
          ))}
        </ul>
        <p>
          Saving replaces lyrics and rebuilds slides for the listed items. The library and Live stay
          unchanged.
        </p>
        <Textarea
          aria-label="Service lyrics"
          className="min-h-36"
          value={lyrics}
          disabled={busy}
          onChange={(e) => setLyrics(e.target.value)}
        />
        {id && !source && (
          <p>
            {source === null
              ? 'Library song unavailable. You can still edit this service.'
              : 'Checking library…'}
          </p>
        )}
        {source && (
          <>
            <div className="flex flex-wrap gap-xs">
              <Button
                variant="secondary"
                aria-expanded={compare}
                onClick={() => setCompare(!compare)}
              >
                {compare ? 'Hide library' : 'Compare with library'}
              </Button>
              <Button
                variant="secondary"
                disabled={busy || lyrics !== initial}
                onClick={() => {
                  void openSongDocumentFromLibrary(source)
                  onClose()
                }}
              >
                Edit library song
              </Button>
            </div>
            {lyrics !== initial && (
              <p>Save or revert your service edits before opening the library editor.</p>
            )}
            {compare && (
              <>
                <p className="break-words">
                  {source.title} · {source.latestVersionId ?? 'Latest library version'}
                </p>
                <Textarea
                  aria-label="Library lyrics"
                  className="min-h-32"
                  readOnly
                  value={source.lyrics ?? ''}
                />
                <p>
                  Using this version removes custom lyrics from the listed items and discards
                  unsaved edits.
                </p>
                <Button
                  variant="secondary"
                  disabled={busy || !source.lyrics?.trim()}
                  onClick={() => void save(source)}
                >
                  Use library version in service
                </Button>
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}
