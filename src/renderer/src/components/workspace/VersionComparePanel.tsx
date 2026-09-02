import React, { useEffect, useState } from 'react'
import type { PersistedSongStructure } from '../../../../shared/songModel/types'
import { projectFlatFromStructure } from '../../../../shared/songModel/applySongEditorCommand'

export interface VersionComparePanelProps {
  currentStructure: PersistedSongStructure
  comparedSongId: string
  comparedVersionId?: string | null
  comparedTitle?: string
}

export const VersionComparePanel: React.FC<VersionComparePanelProps> = ({
  currentStructure,
  comparedSongId,
  comparedVersionId,
  comparedTitle
}) => {
  const [comparedStructure, setComparedStructure] = useState<PersistedSongStructure | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<void> => {
      setError(null)
      const res = await window.api.songs.getStructure(comparedSongId, {
        versionId: comparedVersionId ?? undefined
      })
      if (cancelled) return
      if (!res.success || !res.data) {
        setError('Could not load comparison song structure.')
        setComparedStructure(null)
        return
      }
      setComparedStructure(res.data)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [comparedSongId, comparedVersionId])

  const currentFlat = projectFlatFromStructure(currentStructure).projectedLyrics ?? ''
  const comparedFlat = comparedStructure
    ? (projectFlatFromStructure(comparedStructure).projectedLyrics ?? '')
    : ''

  return (
    <div className="grid gap-sm md:grid-cols-2">
      <div className="flex flex-col gap-xs">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
          Current version
        </span>
        <pre className="max-h-56 overflow-auto rounded-md border border-border-subtle bg-surface-2 p-sm text-[11px] whitespace-pre-wrap text-text-secondary">
          {currentFlat || '(empty)'}
        </pre>
      </div>
      <div className="flex flex-col gap-xs">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
          {comparedTitle ?? 'Comparison song'}
        </span>
        {error ? (
          <div className="text-xs text-rose-300">{error}</div>
        ) : (
          <pre className="max-h-56 overflow-auto rounded-md border border-border-subtle bg-surface-2 p-sm text-[11px] whitespace-pre-wrap text-text-secondary">
            {comparedFlat || 'Loading…'}
          </pre>
        )}
      </div>
    </div>
  )
}
