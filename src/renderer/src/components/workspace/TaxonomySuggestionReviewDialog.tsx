import React, { useState } from 'react'
import { Button, Dialog } from '../ui'
import type { TaxonomySuggestionFinding } from '../../../../shared/songModel/taxonomyReviewTypes'
import type { SourceDocument } from '../../../../shared/structuredGeneration/sourceSpans'
import { REGISTERED_TAXONOMY, getTaxonomyEntry } from '../../../../shared/taxonomy/registry'
import { buildLocalMediaSearchQuery } from '../../../../shared/songModel/applyTaxonomySuggestions'
import type { MediaInfo } from '../../../../shared/types'

function atomPreview(sourceDocument: SourceDocument | null, spanIds: string[]): string {
  if (!sourceDocument) return ''
  const map = new Map(sourceDocument.atoms.map((atom) => [atom.id, atom.text]))
  return spanIds
    .map((id) => map.get(id) ?? `[missing:${id}]`)
    .join('')
    .replace(/\n/g, ' ↵ ')
}

export interface TaxonomySuggestionReviewDialogProps {
  isOpen: boolean
  sourceDocument: SourceDocument | null
  suggestions: TaxonomySuggestionFinding[]
  selectedKeys: string[]
  runErrors: string[]
  isStale: boolean
  isRunning: boolean
  onClose: () => void
  onRescan: () => void
  onToggleSelected: (findingKey: string) => void
  onEditTaxonomy: (findingKey: string, taxonomyId: string) => void
  onDismiss: (findingKey: string) => void
  onAccept: () => void
}

export const TaxonomySuggestionReviewDialog: React.FC<TaxonomySuggestionReviewDialogProps> = ({
  isOpen,
  sourceDocument,
  suggestions,
  selectedKeys,
  runErrors,
  isStale,
  isRunning,
  onClose,
  onRescan,
  onToggleSelected,
  onEditTaxonomy,
  onDismiss,
  onAccept
}) => {
  const [mediaResults, setMediaResults] = useState<Record<string, MediaInfo[]>>({})

  const searchLocalMedia = async (finding: TaxonomySuggestionFinding): Promise<void> => {
    const query = buildLocalMediaSearchQuery(finding)
    const res = await window.api.media.search(query, 5)
    if (!res.success || !res.data) return
    setMediaResults((current) => ({ ...current, [finding.findingKey]: res.data ?? [] }))
  }

  const canAccept = selectedKeys.length > 0 && !isStale && !isRunning && suggestions.length > 0

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Review theme and metadata suggestions"
      size="lg"
      footer={
        <>
          <div className="text-[10px] text-text-muted mr-auto">
            Registered taxonomy IDs only · local media search reference
          </div>
          <Button variant="secondary" onClick={onRescan} disabled={isRunning}>
            Rescan
          </Button>
          <Button variant="primary" onClick={onAccept} disabled={!canAccept}>
            Accept selected
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        {isStale ? (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-sm py-xs text-xs text-amber-200">
            Song content changed since this scan. Rescan before accepting.
          </div>
        ) : null}

        {runErrors.length > 0 && suggestions.length === 0 ? (
          <div className="rounded-md border border-border-subtle bg-surface-2 px-sm py-xs text-xs text-text-secondary">
            {runErrors.join(' · ')}
          </div>
        ) : null}

        {suggestions.map((finding) => {
          const selected = selectedKeys.includes(finding.findingKey)
          const taxonomy = getTaxonomyEntry(finding.taxonomyId)
          return (
            <div
              key={finding.findingKey}
              className="rounded-md border border-border-subtle bg-surface-2 p-sm"
            >
              <div className="mb-2xs flex flex-wrap items-center gap-2xs">
                <Button
                  type="button"
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  onClick={() => onToggleSelected(finding.findingKey)}
                >
                  {selected ? 'Selected' : 'Select'}
                </Button>
                <span className="text-[11px] font-semibold text-text-primary">{finding.label}</span>
                <span className="text-[10px] text-text-muted">{finding.taxonomyId}</span>
                <span className="text-[10px] text-text-muted">
                  {Math.round(finding.confidence * 100)}%
                </span>
              </div>
              <p className="mb-xs text-[11px] text-text-secondary">{finding.explanation}</p>
              <pre className="mb-sm max-h-20 overflow-auto text-[10px] whitespace-pre-wrap text-text-muted">
                {atomPreview(sourceDocument, finding.evidenceSpanIds)}
              </pre>
              <div className="mb-sm flex flex-wrap gap-2xs">
                {REGISTERED_TAXONOMY.map((entry) => (
                  <Button
                    key={entry.id}
                    type="button"
                    size="sm"
                    variant={finding.taxonomyId === entry.id ? 'primary' : 'ghost'}
                    className="h-auto min-h-0 text-[10px]"
                    onClick={() => onEditTaxonomy(finding.findingKey, entry.id)}
                  >
                    {entry.label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2xs">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void onDismiss(finding.findingKey)}
                >
                  Dismiss
                </Button>
                {taxonomy?.mediaSearchTerms?.length ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void searchLocalMedia(finding)}
                  >
                    Search local media
                  </Button>
                ) : null}
              </div>
              {mediaResults[finding.findingKey]?.length ? (
                <ul className="mt-sm flex flex-col gap-3xs text-[10px] text-text-secondary">
                  {mediaResults[finding.findingKey]!.map((item) => (
                    <li key={item.id}>{item.title ?? item.id}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        })}
      </div>
    </Dialog>
  )
}
