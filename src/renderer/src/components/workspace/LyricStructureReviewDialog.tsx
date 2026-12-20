import React from 'react'
import { Button, Dialog } from '../ui'
import type {
  LyricFormattingProposal,
  LyricSectionType
} from '../../../../shared/structuredGeneration/tasks/lyricFormatting'
import type { SourceDocument } from '../../../../shared/structuredGeneration/sourceSpans'

const SECTION_TYPES: LyricSectionType[] = [
  'verse',
  'chorus',
  'bridge',
  'tag',
  'intro',
  'outro',
  'unknown'
]

export interface LyricStructureReviewDialogProps {
  isOpen: boolean
  sourceDocument: SourceDocument | null
  proposal: LyricFormattingProposal | null
  validationErrors: string[]
  isStale: boolean
  isRunning: boolean
  onClose: () => void
  onAccept: () => void
  onReformat: () => void
  onRevert: () => void
  onProposalChange: (proposal: LyricFormattingProposal) => void
}

function atomPreview(sourceDocument: SourceDocument | null, spanIds: string[]): string {
  if (!sourceDocument) return ''
  const map = new Map(sourceDocument.atoms.map((atom) => [atom.id, atom.text]))
  return spanIds
    .map((id) => map.get(id) ?? `[missing:${id}]`)
    .join('')
    .replace(/\n/g, ' ↵ ')
}

export const LyricStructureReviewDialog: React.FC<LyricStructureReviewDialogProps> = ({
  isOpen,
  sourceDocument,
  proposal,
  validationErrors,
  isStale,
  isRunning,
  onClose,
  onAccept,
  onReformat,
  onRevert,
  onProposalChange
}) => {
  const canAccept = Boolean(proposal) && validationErrors.length === 0 && !isStale && !isRunning

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Review lyric structure"
      size="lg"
      footer={
        <>
          <div className="text-[10px] text-text-muted mr-auto">
            Structure-only proposal · source spans preserved
          </div>
          <Button variant="secondary" onClick={onRevert}>
            Revert
          </Button>
          <Button variant="secondary" onClick={onReformat} disabled={isRunning}>
            Reformat
          </Button>
          <Button variant="primary" onClick={onAccept} disabled={!canAccept}>
            Accept
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        {isStale ? (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-sm py-xs text-xs text-amber-200">
            Lyrics changed since this proposal was generated. Reformat or revert before accepting.
          </div>
        ) : null}

        {validationErrors.length > 0 ? (
          <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-sm py-xs text-xs text-rose-200">
            {validationErrors.join(' · ')}
          </div>
        ) : null}

        {proposal?.warnings.length ? (
          <div className="flex flex-col gap-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
              Warnings ({proposal.warnings.length})
            </span>
            <ul className="flex flex-col gap-3xs text-[11px] text-text-secondary">
              {proposal.warnings.map((warning, index) => (
                <li key={`${warning.code}-${index}`}>{warning.explanation}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-sm md:grid-cols-2">
          <div className="flex flex-col gap-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Original source
            </span>
            <pre className="min-w-0 [overflow-wrap:anywhere] rounded-md border border-border-subtle bg-surface-2 p-sm text-[11px] whitespace-pre-wrap text-text-secondary">
              {sourceDocument?.atoms.map((atom) => `${atom.id}: ${atom.text}`).join('\n') ?? ''}
            </pre>
          </div>
          <div className="flex flex-col gap-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Proposed structure
            </span>
            <div className="min-w-0 [overflow-wrap:anywhere] rounded-md border border-border-subtle bg-surface-2 p-sm">
              {proposal?.sections.map((section, index) => (
                <div key={`section-${index}`} className="mb-sm last:mb-0">
                  <div className="mb-2xs flex flex-wrap items-center gap-2xs">
                    {SECTION_TYPES.map((type) => (
                      <Button
                        key={type}
                        type="button"
                        size="sm"
                        variant={section.proposedType === type ? 'primary' : 'ghost'}
                        className="h-auto min-h-0 text-[10px] capitalize"
                        onClick={() => {
                          if (!proposal) return
                          const nextSections = proposal.sections.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, proposedType: type } : entry
                          )
                          onProposalChange({ ...proposal, sections: nextSections })
                        }}
                      >
                        {type}
                      </Button>
                    ))}
                    <span className="text-[10px] text-text-muted">
                      {section.slides.length} slide group
                      {section.slides.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="text-[11px] text-text-secondary whitespace-pre-wrap">
                    {atomPreview(sourceDocument, section.sourceSpanIds)}
                  </div>
                </div>
              )) ?? null}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
