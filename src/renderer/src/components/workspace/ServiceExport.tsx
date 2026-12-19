import { useEffect, useState } from 'react'
import type { ProjectMetadata } from '../../../../shared/types'
import type { ExportReview } from '../../../../shared/servicePackage'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { Button, Checkbox, Dialog } from '../ui'

export function ServiceExport({
  project,
  onClose,
  onSaved
}: {
  project: ProjectMetadata
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const [snapshot] = useState(() => useServiceFlowStore.getState())
  const [source] = useState(project)
  const [review, setReview] = useState<ExportReview>()
  const [job, setJob] = useState('')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [writing, setWriting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  useEffect(() => {
    const id = crypto.randomUUID()

    let active = true
    const api = window.api.project
    const unsubscribe = api.onExportProgress((key, done, total) => {
      if (id === key) setProgress(Math.floor((done / total) * 100))
    })
    void api
      .reviewExport(id, {
        metadata: source,
        items: snapshot.items,
        slidesData: snapshot.slidesByItemId
      })
      .then((result) => {
        if (active) {
          setJob(id)
          setReview(result)
        }
      })
      .catch(() => {
        if (active)
          setError('Could not prepare this plan. Check its media, size and slide formats.')
      })
    return () => {
      active = false
      unsubscribe()
      void api.cancelExport(id)
    }
  }, [snapshot, source])
  async function publish(): Promise<void> {
    setProgress(0)
    setWriting(true)
    try {
      if (await window.api.project.publishExport(job, confirmed)) onSaved()
      onClose()
    } catch (e) {
      if (String(e).includes('AbortError')) {
        onClose()
        return
      }
      setWriting(false)
      setError(
        'Export stopped. Check for changed files, available space and write access, then review again.'
      )
    }
  }
  if (writing)
    return (
      <div
        role="status"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-sm bg-background border border-border-subtle rounded-lg shadow-lg p-sm text-sm"
      >
        {cancelling
          ? 'Stopping export…'
          : progress === 100
            ? 'Checking package…'
            : 'Exporting service · ' + progress + '%'}
        <Button
          size="sm"
          disabled={cancelling}
          onClick={() => {
            setCancelling(true)
            void window.api.project.cancelExport(job)
          }}
        >
          Cancel export
        </Button>
      </div>
    )
  return (
    <Dialog
      isOpen
      title="Export portable service"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!review || !confirmed || !!error}
            onClick={() => void publish()}
          >
            Export service
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm text-sm">
        {error ? (
          <p role="alert">{error}</p>
        ) : !review ? (
          <p>Checking media · {progress}%</p>
        ) : (
          <>
            <strong>
              {source.name} · {review.assets} media files · {(review.bytes / 1048576).toFixed(2)}{' '}
              MiB
            </strong>
            <p>
              Includes the current draft. Scripture text is excluded. Media links and custom
              formatting may need attention on the other computer.
            </p>
            <ol className="max-h-[34vh] overflow-y-auto">
              {review.cues.map((cue, i) => (
                <li className="break-words py-xs" key={i}>
                  {i + 1}. {cue.title} ·{' '}
                  {cue.rights === 'permitted' ? 'Included' : 'Reference only'}
                  {cue.files.length > 0 && (
                    <p className="text-xs text-text-secondary">{cue.files.join(' · ')}</p>
                  )}
                  {cue.dependencies.map((d, j) => (
                    <p key={j} className="text-status-warning">
                      {d.kind} · {d.label} · {d.reason}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
            <label className="flex items-center gap-sm">
              <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />I
              have permission to share the included content.
            </label>
          </>
        )}
      </div>
    </Dialog>
  )
}
