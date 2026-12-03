import React from 'react'
import { RecordKindBadge } from './RecordKindBadge'
import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { NoteVersion } from '../../../../shared/serviceUnderstanding/notes/types'
import type { ReviewRecordKind } from '../../../../shared/serviceUnderstanding/review/recordKinds'
import { Button } from '../ui'

function noteVersionKind(version: NoteVersion | null): ReviewRecordKind {
  if (!version) return 'draft'
  if (version.status === 'ACCEPTED') return 'confirmed'
  if (version.status === 'DRAFT') return 'draft'
  return 'synthesized'
}

export interface ServiceReviewNotesProps {
  noteCurrent: NoteVersion | null
  noteAccepted: NoteVersion | null
  selectedId: string | null
  busy: boolean
  onSelect: (selection: ReviewSelection) => void
  onAccept: () => void
  onRequestNoteRegen: () => void
}

export function ServiceReviewNotes({
  noteCurrent,
  noteAccepted,
  selectedId,
  busy,
  onSelect,
  onAccept,
  onRequestNoteRegen
}: ServiceReviewNotesProps): React.ReactElement {
  const doc = noteCurrent?.document
  const sections = doc?.sections ?? []

  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-border-subtle @[900px]:border-l @[900px]:border-t-0"
      aria-label="Reviewed notes"
      data-testid="service-review-notes"
    >
      <header className="flex flex-wrap items-center justify-between gap-2xs border-b border-border-subtle px-xs py-2xs">
        <div>
          <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
            AI Service Summary / Notes
          </h3>
          <div className="mt-[2px] flex items-center gap-2xs">
            <RecordKindBadge kind={noteVersionKind(noteCurrent)} />
            <span className="text-[9px] text-text-muted">Generated from service transcript</span>
            {noteAccepted ? (
              <span className="text-[9px] text-text-muted">· Accepted v{noteAccepted.version}</span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !noteCurrent || noteCurrent.status === 'ACCEPTED'}
            className="h-6 text-[9px]"
            aria-label="Accept current note draft"
            onClick={onAccept}
          >
            Accept
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !noteCurrent}
            className="h-6 text-[9px]"
            aria-label="Regenerate notes with confirmation"
            onClick={onRequestNoteRegen}
          >
            Regenerate…
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-xs overflow-auto p-xs" tabIndex={0}>
        {sections.length === 0 ? (
          <p className="text-[10px] text-text-muted">No note draft for this run.</p>
        ) : (
          sections.map((section) => (
            <article
              key={section.id}
              className="rounded-sm border border-border-subtle p-2xs"
              data-testid={`review-note-section-${section.id}`}
            >
              <h4 className="text-[10px] font-semibold text-text-primary">
                {section.title || section.level}
              </h4>
              <ul className="mt-2xs space-y-2xs">
                {section.blocks.map((block, idx) => {
                  if (block.kind === 'claim') {
                    const selected = selectedId === block.claim.id
                    return (
                      <li key={block.claim.id}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={[
                            'h-auto w-full justify-start rounded-sm border px-2xs py-2xs text-left text-[10px]',
                            selected
                              ? 'border-action-primary bg-action-primary/10'
                              : 'border-transparent hover:border-border-subtle'
                          ].join(' ')}
                          data-testid={`review-note-claim-${block.claim.id}`}
                          aria-pressed={selected}
                          aria-label={`Note claim: ${block.claim.text}`}
                          onClick={() =>
                            onSelect({
                              source: 'note',
                              id: block.claim.id,
                              label: block.claim.text,
                              evidenceIds: block.claim.evidenceIds,
                              provenance: {
                                domain: 'notes',
                                sectionId: section.id,
                                blockKind: 'claim',
                                version: String(noteCurrent?.version ?? ''),
                                status: noteCurrent?.status ?? 'DRAFT',
                                ...Object.fromEntries(
                                  Object.entries(
                                    noteCurrent?.document.provenance.sourceHashes ?? {}
                                  )
                                )
                              },
                              startServiceUs: section.startServiceUs,
                              endServiceUs: section.endServiceUs
                            })
                          }
                        >
                          <div className="flex w-full flex-col items-start gap-2xs">
                            <div className="flex items-center gap-2xs">
                              <RecordKindBadge kind="synthesized" />
                              {block.claim.unsupported ? (
                                <span className="text-[9px] text-action-warning">Unsupported</span>
                              ) : null}
                            </div>
                            <span className="whitespace-normal text-left">{block.claim.text}</span>
                          </div>
                        </Button>
                      </li>
                    )
                  }
                  if (block.kind === 'manual_locked') {
                    return (
                      <li
                        key={block.manual.id}
                        className="rounded-sm border border-border-subtle px-2xs py-2xs text-[10px]"
                      >
                        <div className="mb-[2px]">
                          <RecordKindBadge kind="confirmed" />
                          <span className="ml-2xs text-[9px] text-text-muted">Manual locked</span>
                        </div>
                        {block.manual.text}
                      </li>
                    )
                  }
                  if (block.kind === 'exact_quote') {
                    return (
                      <li
                        key={block.exactQuote.id}
                        className="rounded-sm border border-border-subtle px-2xs py-2xs text-[10px] italic"
                      >
                        <div className="mb-[2px]">
                          <RecordKindBadge kind="factual" />
                        </div>
                        “{block.exactQuote.quoteText}”
                      </li>
                    )
                  }
                  if (block.kind === 'factual_list') {
                    return (
                      <li
                        key={block.factualList.id}
                        className="rounded-sm border border-border-subtle px-2xs py-2xs text-[10px]"
                      >
                        <RecordKindBadge kind="factual" />
                        <span className="ml-2xs">
                          {block.factualList.listKind} ×{block.factualList.factOccurrenceIds.length}
                        </span>
                      </li>
                    )
                  }
                  return (
                    <li
                      key={block.uncertainty.id || `uncertainty-${idx}`}
                      className="text-[10px] text-text-muted"
                    >
                      <RecordKindBadge kind="interpreted" /> {block.uncertainty.text}
                    </li>
                  )
                })}
              </ul>
            </article>
          ))
        )}
      </div>
    </section>
  )
}
