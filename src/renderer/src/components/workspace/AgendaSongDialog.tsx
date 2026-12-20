import { useEffect, useState } from 'react'
import type { ProjectItem, SongWithTags } from '../../../../shared/types'
import { editAgendaSong, songOccurrences, sourceId } from '../../agenda/editSong'
import { openSongDocumentFromLibrary } from '../../documents/songDocumentActions'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { Button, Dialog, Textarea, Input } from '../ui'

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
  const [slides] = useState(() => plan.slidesByItemId[item.id] ?? [])
  const [aligned, setAligned] = useState(slides)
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
    if (aligned !== slides && value === initial && !all) {
      const flow = useServiceFlowStore.getState()
      if (flow.items !== plan.items || flow.slidesByItemId !== plan.slidesByItemId) {
        setError('The Agenda changed. Reopen this song.')
        return
      }
      flow.setSlidesForItem(item.id, aligned)
      onSaved()
      return
    }
    if (
      (all ? occurrences : [item]).some((i) =>
        plan.slidesByItemId[i.id]?.some((s) => s.alternateLyrics)
      ) &&
      !window.confirm('Rebuilding these slides will remove aligned translations. Continue?')
    )
      return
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
            disabled={busy || !lyrics.trim() || (!all && lyrics === initial && aligned === slides)}
            onClick={() => void save(lyrics)}
          >
            Save to service
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm text-sm">
        {aligned === slides && occurrences.length > 1 && (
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
          disabled={busy || aligned !== slides}
          onChange={(e) => setLyrics(e.target.value)}
        />
        {!all && lyrics === initial && slides.length > 0 && (
          <details>
            <summary className="cursor-pointer">Translations and transliteration</summary>
            <p>
              Align each slide for this occurrence. Keep one line per original line when splitting
              slides. Missing text uses the original. Choose the language in Settings → Outputs.
            </p>
            {aligned.map((slide, index) => {
              const a = slide.alternateLyrics
              const change = (patch: typeof a): void =>
                setAligned((prev) =>
                  prev.map((s, n) =>
                    n === index ? { ...s, alternateLyrics: { ...s.alternateLyrics, ...patch } } : s
                  )
                )
              return (
                <div key={slide.id} className="my-sm grid gap-xs rounded border border-border p-sm">
                  <div dir="auto" className="whitespace-pre-line">
                    {slide.text}
                  </div>
                  <Textarea
                    dir="auto"
                    aria-label={'Translation ' + (index + 1)}
                    placeholder="Translation"
                    value={a?.translation ?? ''}
                    onChange={(e) => change({ translation: e.target.value })}
                  />
                  <Textarea
                    dir="auto"
                    aria-label={'Transliteration ' + (index + 1)}
                    placeholder="Transliteration"
                    value={a?.transliteration ?? ''}
                    onChange={(e) => change({ transliteration: e.target.value })}
                  />
                  <div className="editor-tools">
                    <Input
                      type="color"
                      label="Alternate colour"
                      value={a?.color ?? '#b4dcff'}
                      onChange={(e) => change({ color: e.target.value })}
                    />
                    <Input
                      type="range"
                      min={50}
                      max={150}
                      step={5}
                      label={'Size ' + Math.round((a?.scale ?? 0.85) * 100) + '%'}
                      value={(a?.scale ?? 0.85) * 100}
                      onChange={(e) => change({ scale: Number(e.target.value) / 100 })}
                    />
                  </div>
                </div>
              )
            })}
            {aligned !== slides && (
              <Button variant="ghost" onClick={() => setAligned(slides)}>
                Discard translation edits
              </Button>
            )}
          </details>
        )}
        {id && !source && (
          <p>
            {source === null
              ? 'Library song unavailable. You can still edit this service.'
              : 'Checking library…'}
          </p>
        )}
        {source && aligned === slides && (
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
