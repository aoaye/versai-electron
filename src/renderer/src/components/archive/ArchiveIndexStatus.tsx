import React from 'react'
import { Button } from '../ui'
import type { ArchiveIndexChrome } from '../../stores/archiveStore'

export interface ArchiveIndexStatusProps {
  chrome: ArchiveIndexChrome
  onReconcile?: () => void
}

function partialLabel(chrome: ArchiveIndexChrome): string | null {
  const partial = chrome.partial
  if (!partial) return null
  const notes: string[] = []
  if (partial.semantic) notes.push(`semantic: ${partial.semanticOutcome}`)
  if (partial.exactMatrixSkipped) notes.push('exact matrix skipped')
  if (partial.postFiltered) notes.push('post-filtered')
  return notes.length > 0 ? notes.join(' · ') : null
}

export function ArchiveIndexStatus({
  chrome,
  onReconcile
}: ArchiveIndexStatusProps): React.ReactElement {
  const jobs = chrome.jobs
  const running = jobs.filter((j) => j.status === 'running' || j.status === 'pending').length
  const paused = jobs.filter((j) => j.status === 'paused').length
  const failed = jobs.filter((j) => j.status === 'failed').length
  const partial = partialLabel(chrome)
  return (
    <div
      className="flex flex-wrap items-center gap-xs border-t border-border-subtle px-2xs py-2xs text-[9px] text-text-muted"
      data-testid="archive-index-status"
      aria-label="Archive index status"
    >
      <span className="font-semibold uppercase tracking-wide">Index</span>
      <span>
        Gen: <span className="tabular-nums">{chrome.generationId ?? '—'}</span>
      </span>
      <span>Model: {chrome.modelId ?? '—'}</span>
      <span>Profile: {chrome.profileVersion || '—'}</span>
      {partial ? <span className="text-action-warning">{partial}</span> : null}
      <span>
        Jobs — running {running} · paused {paused} · failed {failed}
      </span>
      {onReconcile ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onReconcile}
          className="h-auto rounded-sm border border-border-subtle px-2xs py-[1px] text-[9px] font-semibold uppercase tracking-wide text-text-secondary hover:border-border-strong hover:bg-transparent"
          aria-label="Reconcile archive index"
          data-testid="archive-reconcile"
        >
          Reconcile
        </Button>
      ) : null}
    </div>
  )
}
