import React from 'react'
import { Button, Dialog } from '../ui'
import type { SlideGroupingProposal } from '../../../../shared/structuredGeneration/tasks/slideGrouping'
import type { SourceDocument } from '../../../../shared/structuredGeneration/sourceSpans'
import type { EvaluateSlideGroupingProposalResult } from '../../../../shared/songModel/evaluateSlideGroupingProposal'

export interface SlideGroupingReviewDialogProps {
  isOpen: boolean
  sourceDocument: SourceDocument | null
  proposal: SlideGroupingProposal | null
  evaluation: EvaluateSlideGroupingProposalResult | null
  validationErrors: string[]
  isStale: boolean
  isRunning: boolean
  onClose: () => void
  onAccept: () => void
  onReformat: () => void
  onRevert: () => void
}

function atomPreview(sourceDocument: SourceDocument | null, spanIds: string[]): string {
  if (!sourceDocument) return ''
  const map = new Map(sourceDocument.atoms.map((atom) => [atom.id, atom.text]))
  return spanIds
    .map((id) => map.get(id) ?? `[missing:${id}]`)
    .join('')
    .replace(/\n/g, ' ↵ ')
}

export const SlideGroupingReviewDialog: React.FC<SlideGroupingReviewDialogProps> = ({
  isOpen,
  sourceDocument,
  proposal,
  evaluation,
  validationErrors,
  isStale,
  isRunning,
  onClose,
  onAccept,
  onReformat,
  onRevert
}) => {
  const canAccept =
    Boolean(proposal) &&
    validationErrors.length === 0 &&
    !isStale &&
    !isRunning &&
    evaluation?.ok === true

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Review projection grouping"
      size="lg"
      footer={
        <>
          <div className="text-[10px] text-text-muted mr-auto">
            Measured fit required · source spans preserved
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

        {evaluation && !evaluation.ok ? (
          <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-sm py-xs text-xs text-rose-200">
            {evaluation.rejectReasons.join(' · ') ||
              'No valid projection grouping for current template'}
          </div>
        ) : null}

        {evaluation?.ok ? (
          <div className="rounded-md border border-border-subtle bg-surface-2 px-sm py-xs text-xs text-text-secondary">
            Current: {evaluation.baselineSlideCount} slide
            {evaluation.baselineSlideCount === 1 ? '' : 's'}
            {evaluation.baselineFits ? ' (fits)' : ' (overflow)'} · Proposed:{' '}
            {evaluation.proposedSlideCount} slide
            {evaluation.proposedSlideCount === 1 ? '' : 's'} (fits)
          </div>
        ) : null}

        {proposal?.warnings.length ? (
          <div className="flex flex-col gap-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
              Warnings ({proposal.warnings.length})
            </span>
            <ul className="flex flex-col gap-3xs text-[11px] text-text-secondary">
              {proposal.warnings.map((warning, index) => (
                <li key={`${warning.code}-${index}`}>
                  {warning.code}: {warning.explanation}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-sm md:grid-cols-2">
          <div className="flex flex-col gap-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Current grouping
            </span>
            <pre className="max-h-64 overflow-auto rounded-md border border-border-subtle bg-surface-2 p-sm text-[11px] whitespace-pre-wrap text-text-secondary">
              {sourceDocument?.atoms.map((atom) => `${atom.id}: ${atom.text}`).join('\n') ?? ''}
            </pre>
          </div>
          <div className="flex flex-col gap-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Proposed slide groups
            </span>
            <div className="max-h-64 overflow-auto rounded-md border border-border-subtle bg-surface-2 p-sm">
              {proposal?.groups.map((group, index) => (
                <div key={`group-${index}`} className="mb-sm last:mb-0">
                  <div className="mb-2xs text-[10px] font-mono text-text-muted">
                    Group {index + 1}
                    {group.rationale ? ` · ${group.rationale}` : ''}
                  </div>
                  <div className="text-[11px] text-text-secondary whitespace-pre-wrap">
                    {atomPreview(sourceDocument, group.sourceSpanIds)}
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
