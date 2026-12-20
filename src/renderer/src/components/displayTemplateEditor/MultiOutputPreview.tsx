import {
  describeOutputCanvas,
  formatDiagnosticMessage,
  validateTemplateAgainstOutputs,
  type DisplayTemplate,
  type DisplayTemplateAssignments,
  type OutputAspectDescriptor,
  type TemplateDiagnostic
} from '@shared/displayTemplates'
import { authorityPageCountFromSlides } from '@shared/textMeasurement'
import { TemplatePreviewFixtures, type PreviewFixtureKind } from './TemplatePreviewFixtures'

export interface MultiOutputPreviewProps {
  template: DisplayTemplate
  assignments: DisplayTemplateAssignments
  fixture: PreviewFixtureKind
  outputs?: OutputAspectDescriptor[]
  /**
   * Optional authority page count for overflow stub warnings.
   * Prefer `cueSlides` when a paginated cue is available — count is derived via
   * `authorityPageCountFromSlides`.
   */
  authorityPageCount?: number
  /**
   * Paginated cue slides from the live/preview path. When provided, shared page
   * counts are derived with `authorityPageCountFromSlides` (overrides a bare count).
   */
  cueSlides?: ReadonlyArray<{
    sourceSlideId?: string
    pageCount?: number
    pageIndex?: number
  }>
  /** Optional source group id when deriving page count from `cueSlides`. */
  cueSourceSlideId?: string
  fitsAtMinimum?: Partial<Record<'audience' | 'stage' | 'stream', boolean>>
}

/**
 * Simultaneous Audience / Stage / Stream preview with pre-service warnings (VRS-159).
 * Warnings never block emergency use.
 */
export function MultiOutputPreview({
  template,
  assignments,
  fixture,
  outputs,
  authorityPageCount,
  cueSlides,
  cueSourceSlideId,
  fitsAtMinimum
}: MultiOutputPreviewProps): React.JSX.Element {
  const resolvedAuthorityPageCount =
    cueSlides && cueSlides.length > 0
      ? authorityPageCountFromSlides(cueSlides, cueSourceSlideId)
      : authorityPageCount

  const validation = validateTemplateAgainstOutputs({
    template,
    outputs,
    assignments,
    authorityPageCount: resolvedAuthorityPageCount,
    fitsAtMinimum
  })

  return (
    <div data-testid="multi-output-preview" className="flex flex-col gap-2xs">
      <div className="flex items-center justify-between gap-2xs">
        <h3 className="text-xs font-bold uppercase text-text-secondary">Sample output previews</h3>
        <span className="text-xs text-text-muted" data-testid="pagination-authority-label">
          Pagination authority: {validation.paginationAuthority}
        </span>
      </div>

      {validation.diagnostics.length > 0 ? (
        <ul
          data-testid="pre-service-warnings"
          className="flex flex-col gap-3xs rounded border border-status-warning/40 bg-status-warning/5 p-2xs"
          role="status"
        >
          {validation.diagnostics.map((diagnostic, index) => (
            <li
              key={`${diagnostic.code}-${diagnostic.outputId ?? ''}-${index}`}
              data-testid={`pre-service-warning-${diagnostic.code}`}
              data-severity={diagnostic.severity}
              className="text-xs text-status-warning"
            >
              {formatWarning(diagnostic)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-text-muted" data-testid="pre-service-warnings-empty">
          No aspect warnings. Check the actual content on each output before presenting.
        </p>
      )}

      <div className="grid grid-cols-3 gap-3">
        {validation.results.map((result) => (
          <div
            key={result.outputId}
            data-testid={`output-preview-${result.outputId}`}
            data-resolution-kind={result.resolution.kind}
            className="flex flex-col gap-3xs rounded border border-border-subtle p-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase text-text-primary">
                {result.outputId}
              </span>
              <span className="text-xs uppercase text-text-muted">{result.resolution.kind}</span>
            </div>
            <p className="text-xs text-text-muted">
              {describeOutputCanvas(
                outputs?.find((o) => o.outputId === result.outputId) ?? {
                  outputId: result.outputId,
                  width: result.resolution.template.referenceWidth,
                  height: result.resolution.template.referenceHeight
                }
              )}
            </p>
            <div className="flex items-center justify-center overflow-hidden rounded border border-border bg-black/90 p-1">
              <TemplatePreviewFixtures
                viewport={outputs?.find((o) => o.outputId === result.outputId)}
                template={result.resolution.template}
                fixture={fixture}
                className="w-full max-w-full items-center"
              />
            </div>
            {validation.pageCounts ? (
              <span
                className="text-xs text-text-secondary"
                data-testid={`output-page-count-${result.outputId}`}
              >
                Pages: {validation.pageCounts[result.outputId]}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

function formatWarning(diagnostic: TemplateDiagnostic): string {
  const prefix = diagnostic.outputId ? `[${diagnostic.outputId}] ` : ''
  return `${prefix}${formatDiagnosticMessage(diagnostic)}`
}
