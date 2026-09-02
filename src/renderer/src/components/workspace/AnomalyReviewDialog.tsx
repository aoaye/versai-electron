import React from 'react'
import { Button, Dialog } from '../ui'
import type {
  SongAnomalyFinding,
  VersionSuggestionFinding
} from '../../../../shared/songModel/anomalyReviewTypes'
import type { SourceDocument } from '../../../../shared/structuredGeneration/sourceSpans'
import type { PersistedSongStructure } from '../../../../shared/songModel/types'
import { VersionComparePanel } from './VersionComparePanel'

export interface AnomalyReviewDialogProps {
  isOpen: boolean
  sourceDocument: SourceDocument | null
  structure: PersistedSongStructure
  anomalies: SongAnomalyFinding[]
  versionSuggestions: VersionSuggestionFinding[]
  runErrors: string[]
  isStale: boolean
  isRunning: boolean
  compareTarget: VersionSuggestionFinding | null
  onClose: () => void
  onRescan: () => void
  onDismiss: (findingKey: string) => void
  onMarkIntentional: (findingKey: string) => void
  onOpenComparison: (suggestion: VersionSuggestionFinding) => void
  onCloseComparison: () => void
}

function atomPreview(sourceDocument: SourceDocument | null, spanIds: string[]): string {
  if (!sourceDocument || spanIds.length === 0) return '(structure-level finding)'
  const map = new Map(sourceDocument.atoms.map((atom) => [atom.id, atom.text]))
  return spanIds
    .map((id) => map.get(id) ?? `[missing:${id}]`)
    .join('')
    .replace(/\n/g, ' ↵ ')
}

export const AnomalyReviewDialog: React.FC<AnomalyReviewDialogProps> = ({
  isOpen,
  sourceDocument,
  structure,
  anomalies,
  versionSuggestions,
  runErrors,
  isStale,
  isRunning,
  compareTarget,
  onClose,
  onRescan,
  onDismiss,
  onMarkIntentional,
  onOpenComparison,
  onCloseComparison
}) => {
  const hasFindings = anomalies.length > 0 || versionSuggestions.length > 0

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Review song anomalies"
      size="lg"
      footer={
        <>
          <div className="text-[10px] text-text-muted mr-auto">
            Advisory only · no automatic merges or lyric edits
          </div>
          <Button variant="secondary" onClick={onRescan} disabled={isRunning}>
            Rescan
          </Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        {isStale ? (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-sm py-xs text-xs text-amber-200">
            Lyrics changed since the last scan. Rescan to refresh findings.
          </div>
        ) : null}

        {runErrors.length > 0 && !hasFindings ? (
          <div className="rounded-md border border-border-subtle bg-surface-2 px-sm py-xs text-xs text-text-secondary">
            {runErrors.join(' · ')}
          </div>
        ) : null}

        {compareTarget ? (
          <div className="flex flex-col gap-sm">
            <div className="flex items-center justify-between gap-sm">
              <span className="text-xs font-semibold text-text-primary">Version comparison</span>
              <Button variant="ghost" size="sm" onClick={onCloseComparison}>
                Back to findings
              </Button>
            </div>
            <VersionComparePanel
              currentStructure={structure}
              comparedSongId={compareTarget.comparedSongId}
              comparedVersionId={compareTarget.comparedVersionId}
              comparedTitle={compareTarget.comparedSongTitle}
            />
          </div>
        ) : (
          <>
            {anomalies.length > 0 ? (
              <div className="flex flex-col gap-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Anomalies ({anomalies.length})
                </span>
                {anomalies.map((finding) => (
                  <div
                    key={finding.findingKey}
                    className="rounded-md border border-border-subtle bg-surface-2 p-sm"
                  >
                    <div className="mb-2xs flex flex-wrap items-center gap-2xs">
                      <span className="text-[11px] font-semibold text-text-primary">
                        {finding.title}
                      </span>
                      <span className="text-[10px] text-text-muted">{finding.code}</span>
                    </div>
                    <p className="mb-xs text-[11px] text-text-secondary">{finding.explanation}</p>
                    <pre className="mb-sm max-h-24 overflow-auto text-[10px] whitespace-pre-wrap text-text-muted">
                      {atomPreview(sourceDocument, finding.evidence.sourceSpanIds)}
                    </pre>
                    <div className="flex flex-wrap gap-2xs">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onDismiss(finding.findingKey)}
                      >
                        Dismiss
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onMarkIntentional(finding.findingKey)}
                      >
                        Mark intentional
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {versionSuggestions.length > 0 ? (
              <div className="flex flex-col gap-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Version suggestions ({versionSuggestions.length})
                </span>
                {versionSuggestions.map((finding) => (
                  <div
                    key={finding.findingKey}
                    className="rounded-md border border-border-subtle bg-surface-2 p-sm"
                  >
                    <div className="mb-2xs text-[11px] font-semibold text-text-primary">
                      {finding.title}
                    </div>
                    <p className="mb-sm text-[11px] text-text-secondary">{finding.explanation}</p>
                    <div className="flex flex-wrap gap-2xs">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onOpenComparison(finding)}
                      >
                        Open comparison
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onDismiss(finding.findingKey)}
                      >
                        Dismiss
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onMarkIntentional(finding.findingKey)}
                      >
                        Mark intentional
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </Dialog>
  )
}
