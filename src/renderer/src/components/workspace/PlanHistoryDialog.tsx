import { useEffect, useState } from 'react'
import type {
  ProjectData,
  ProjectMetadata,
  PlanRevision,
  RevisionInfo,
  IpcResponse
} from '../../../../shared/types'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { Button, Dialog, Input } from '../ui'

function nextWeek(date?: string): string {
  const d = date ? new Date(date + 'T12:00:00') : new Date()
  d.setDate(d.getDate() + 7)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-')
}

function revisionDiff(plan: ProjectData, revision: PlanRevision): string[] {
  const before = new Map(plan.items.map((item, index) => [item.id, { item, index }]))
  const changes: string[] = []
  revision.items.forEach((item, index) => {
    const old = before.get(item.id)
    before.delete(item.id)
    const label = '#' + (index + 1) + ' · ' + item.title
    if (!old) {
      changes.push('Add ' + label)
      return
    }
    if (old.index !== index) changes.push('Move ' + label + ' from #' + (old.index + 1))
    if (
      JSON.stringify(old.item) !== JSON.stringify(item) ||
      JSON.stringify(plan.slidesData[item.id]) !== JSON.stringify(revision.slidesData[item.id])
    ) {
      const previous = plan.slidesData[item.id] ?? []
      const next = revision.slidesData[item.id] ?? []
      const line = next.findIndex((slide, i) => previous[i]?.text !== slide.text)
      const detail =
        line >= 0
          ? ' · Slide ' +
            (line + 1) +
            ' · ' +
            (previous[line]?.text ?? '—').slice(0, 90) +
            ' → ' +
            next[line].text.slice(0, 90)
          : ''
      changes.push(
        'Update ' + label + ' · ' + previous.length + ' → ' + next.length + ' slides' + detail
      )
    }
  })
  for (const { item, index } of before.values())
    changes.push('Remove #' + (index + 1) + ' · ' + item.title)
  return changes
}

function unwrap<T>(result: IpcResponse<T>): T {
  if (!result.success || !result.data)
    throw new Error(result.error?.message ?? 'Could not complete the operation.')
  return result.data
}

export function PlanHistoryDialog({
  mode,
  project,
  onClose,
  onCopy,
  onSaved,
  isCurrent,
  planGeneration
}: {
  mode: 'duplicate' | 'history'
  project: ProjectMetadata
  onClose: () => void
  onCopy: (copy: ProjectData) => void
  onSaved: (id: string, restored?: PlanRevision) => void
  isCurrent: () => boolean
  planGeneration?: () => number
}): React.JSX.Element {
  const duplicate = mode === 'duplicate'
  const [snapshot] = useState(() => useServiceFlowStore.getState())
  const plan = { metadata: project, items: snapshot.items, slidesData: snapshot.slidesByItemId }
  const [name, setName] = useState(duplicate ? project.name.replace(/ \d{4}-\d{2}-\d{2}$/, '') : '')
  const [date, setDate] = useState(() => nextWeek(project.serviceDate))
  const [history, setHistory] = useState<RevisionInfo[]>()
  const [preview, setPreview] = useState<PlanRevision>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (duplicate) return
    let disposed = false
    void window.api.project
      .history(project)
      .then((result) => {
        if (!disposed) setHistory(unwrap(result))
      })
      .catch((e) => {
        if (!disposed) setError(String(e))
      })
    return () => {
      disposed = true
    }
  }, [duplicate, project])
  function assertCurrent(): void {
    const flow = useServiceFlowStore.getState()
    if (
      !isCurrent() ||
      flow.items !== snapshot.items ||
      flow.slidesByItemId !== snapshot.slidesByItemId
    )
      throw new Error('The plan changed. Close this window and try again.')
  }
  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    setError('')
    try {
      assertCurrent()
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  async function submit(): Promise<void> {
    const generation = planGeneration?.()
    if (duplicate) {
      const copy = unwrap(await window.api.project.duplicate(plan, name, date))
      onCopy(copy)
    } else {
      const info = unwrap(
        await window.api.project.checkpoint(
          plan,
          preview ? 'Before restoring ' + preview.info.name.slice(0, 100) : name
        )
      )
      if (generation !== planGeneration?.())
        throw new Error('The checkpoint was saved. Review the current plan before restoring.')
      assertCurrent()
      onSaved(preview?.info.id ?? info.id, preview)
    }
    onClose()
  }
  const changes = preview ? revisionDiff(plan, preview) : []
  return (
    <Dialog
      isOpen
      title={duplicate ? 'Duplicate plan' : 'Plan checkpoints'}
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
            disabled={busy || (preview ? !changes.length : !name.trim() || (duplicate && !date))}
            onClick={() => void run(submit)}
          >
            {duplicate ? 'Create copy' : preview ? 'Restore to draft' : 'Save checkpoint'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm text-sm max-h-[60vh] overflow-y-auto break-words">
        {duplicate ? (
          <>
            <Input
              label="Plan name"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Service date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <p>
              Save the current draft beside this plan as{' '}
              <strong>
                {name} {date}.json
              </strong>
              . The original stays open. Both plans reference the same media files.
            </p>
          </>
        ) : preview ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setPreview(undefined)}>
              Back to checkpoints
            </Button>
            <strong>
              {preview.info.name} · {new Date(preview.info.createdAt).toLocaleString()}
            </strong>
            <p>
              Restoring saves your current draft as a checkpoint first. Live stays unchanged. Save
              the plan to keep the restored draft.
            </p>
            {preview.missing.length > 0 && (
              <div role="alert" className="text-status-warning">
                Missing or unverified media
                <ul>
                  {preview.missing.map((file) => (
                    <li key={file}>{file}</li>
                  ))}
                </ul>
              </div>
            )}
            {changes.length ? (
              <ul>
                {changes.map((change, i) => (
                  <li key={i}>{change}</li>
                ))}
              </ul>
            ) : (
              <p>This checkpoint matches your draft.</p>
            )}
          </>
        ) : (
          <>
            <Input
              label="Checkpoint name"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="After rehearsal"
            />
            <p>
              Keep this draft on this computer, including slides and links to media. Media files are
              not copied.
            </p>
            <strong>Previous checkpoints</strong>
            {!history && !error && <p>Loading…</p>}
            {history?.length === 0 && <p>No checkpoints yet.</p>}
            {history?.map((info) => (
              <div key={info.id} className="flex gap-sm items-center justify-between">
                <div className="min-w-0 break-words">
                  {info.name}
                  <p className="text-xs text-text-secondary">
                    {new Date(info.createdAt).toLocaleString()}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={'Preview ' + info.name}
                  onClick={() =>
                    void run(async () =>
                      setPreview(
                        unwrap(await window.api.project.previewCheckpoint(project, info.id))
                      )
                    )
                  }
                >
                  Preview
                </Button>
              </div>
            ))}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}
