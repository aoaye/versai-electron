import { useEffect, useState } from 'react'
import { Button, Checkbox, Dialog } from '../ui'
import { useSongStore } from '../../stores/songStore'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import type { ServiceManifest } from '../../../../shared/servicePackage'
import type { ProjectData } from '../../../../shared/types'

export function OpenService({
  file,
  planGeneration,
  onClose,
  onOpen
}: {
  file: string
  planGeneration?: () => number
  onClose: () => void
  onOpen: (plan: ProjectData, unchanged: boolean) => void
}): React.JSX.Element {
  const [snapshot] = useState(() => useServiceFlowStore.getState())
  const [review, setReview] = useState<{ id: string; manifest: ServiceManifest }>()
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const titles = useSongStore((s) => s.songs)
  const [stopping, setStopping] = useState(false)
  useEffect(() => {
    const id = crypto.randomUUID()
    let active = true
    void window.api.project
      .inspectPortable(id, file)
      .then((manifest) => {
        if (active) setReview({ id, manifest })
      })
      .catch(() => {
        if (active) setError('Could not verify this package. Check its version and original file.')
      })
    return () => {
      active = false
      void window.api.project.cancelPortable(id)
    }
  }, [file])
  async function load(): Promise<void> {
    if (!review) return
    const generation = planGeneration?.()
    setBusy(true)
    try {
      const data = await window.api.project.openPortable(review.id, selected)
      if (selected.length) void useSongStore.getState().fetchSongs()
      const current = useServiceFlowStore.getState()
      onOpen(
        data,
        generation === planGeneration?.() &&
          current.items === snapshot.items &&
          current.slidesByItemId === snapshot.slidesByItemId
      )
      onClose()
    } catch (e) {
      if (String(e).includes('AbortError')) {
        onClose()
        return
      }
      setError(
        'Could not open this service. Check storage and the source file, then reopen the package.'
      )
      setBusy(false)
    }
  }
  return (
    <Dialog
      isOpen
      title="Open portable service"
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={busy && stopping}
            onClick={() => {
              if (busy && review) {
                setStopping(true)
                void window.api.project.cancelPortable(review.id)
              } else onClose()
            }}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!review || busy || !!error}
            onClick={() => void load()}
          >
            {busy
              ? 'Copying…'
              : selected.length
                ? 'Import selected and open'
                : 'Open without importing'}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert">{error}</p>
      ) : !review ? (
        <p>Verifying package…</p>
      ) : (
        <div className="flex flex-col gap-sm text-sm">
          <strong className="break-words">{review.manifest.title}</strong>
          <p>
            Open a local copy. Live stays unchanged. Select songs only if you want to add their
            prepared words to this library as new songs. Existing songs are kept.
          </p>
          <ol className="max-h-[42vh] overflow-y-auto">
            {review.manifest.cues.map((cue, i) => (
              <li className="py-xs break-words" key={cue.id}>
                {i + 1}. {cue.title} ·{' '}
                {cue.rights === 'reference-only' ? 'Unavailable' : cue.slides.length + ' slides'}
                {cue.dependencies.map((d, j) => (
                  <p key={j} className="text-status-warning">
                    {d.kind} · {d.label} · {d.reason}
                  </p>
                ))}
                {cue.type === 'song' && cue.slides.some((s) => s.text.trim()) && (
                  <label className="flex items-center gap-xs">
                    <Checkbox
                      disabled={busy}
                      checked={selected.includes(cue.id)}
                      onCheckedChange={(v) =>
                        setSelected((prev) =>
                          v === true ? [...prev, cue.id] : prev.filter((id) => id !== cue.id)
                        )
                      }
                    />
                    {titles.some((t) => t.title.toLowerCase() === cue.title.toLowerCase())
                      ? 'Keep both songs'
                      : 'Add to library'}{' '}
                    · {cue.slides[0].text.slice(0, 60)}
                  </label>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Dialog>
  )
}
