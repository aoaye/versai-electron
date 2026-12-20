import {
  resolveAssignmentCell,
  type DisplayContentType,
  type DisplayOutputId,
  type DisplayTemplate,
  type DisplayTemplateAssignments
} from '@shared/displayTemplates'

const CONTENT_TYPES: DisplayContentType[] = ['song', 'scripture', 'presentation', 'media', 'other']
const OUTPUT_IDS: DisplayOutputId[] = ['audience', 'stage', 'stream']

export interface AssignmentMatrixProps {
  templates: DisplayTemplate[]
  assignments: DisplayTemplateAssignments
  onSetDefault: (contentType: DisplayContentType, templateId: string) => void
  onSetOverride: (
    contentType: DisplayContentType,
    outputId: DisplayOutputId,
    templateId: string | null
  ) => void
}

/**
 * Content-type × output assignment matrix with inheritance indicators.
 * Core Free.
 */
export function AssignmentMatrix({
  templates,
  assignments,
  onSetDefault,
  onSetOverride
}: AssignmentMatrixProps): React.JSX.Element {
  return (
    <div
      data-testid="display-template-assignment-matrix"
      data-capability-gate="none"
      className="overflow-x-auto rounded border border-border-subtle"
    >
      <table className="w-full min-w-[520px] table-fixed border-collapse text-xs">
        <thead>
          <tr className="bg-background-secondary text-left text-text-secondary">
            <th className="w-[15%] p-2xs font-bold">Content</th>
            <th className="p-2xs font-bold">Default</th>
            {OUTPUT_IDS.map((output) => (
              <th key={output} className="p-2xs font-bold">
                {output}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CONTENT_TYPES.map((contentType) => (
            <tr key={contentType} className="border-t border-border-subtle">
              <td className="p-2xs font-semibold capitalize text-text-primary [overflow-wrap:anywhere]">
                {contentType}
              </td>
              <td className="p-2xs">
                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact assignment matrix select */}
                <select
                  data-testid={`assignment-default-${contentType}`}
                  className="h-7 w-full rounded border border-border bg-background-elevated px-1 text-xs"
                  title={templates.find((t) => t.id === assignments.defaults[contentType])?.name}
                  value={assignments.defaults[contentType] ?? ''}
                  onChange={(event) => onSetDefault(contentType, event.target.value)}
                  aria-label={`${contentType} default template`}
                >
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </td>
              {OUTPUT_IDS.map((outputId) => {
                const cell = resolveAssignmentCell(assignments, contentType, outputId)
                return (
                  <td key={outputId} className="p-2xs">
                    <div className="flex flex-col gap-3xs">
                      {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact assignment matrix select */}
                      <select
                        data-testid={`assignment-${outputId}-${contentType}`}
                        data-inherited={cell.inherited ? 'true' : 'false'}
                        className="h-7 w-full rounded border border-border bg-background-elevated px-1 text-xs"
                        title={
                          templates.find(
                            (t) =>
                              t.id ===
                              (cell.inherited ? assignments.defaults[contentType] : cell.templateId)
                          )?.name
                        }
                        value={cell.inherited ? '' : (cell.templateId ?? '')}
                        onChange={(event) => {
                          const value = event.target.value
                          onSetOverride(contentType, outputId, value === '' ? null : value)
                        }}
                        aria-label={`${contentType} ${outputId} template`}
                      >
                        <option value="">Inherit default</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </select>
                      <span
                        className="text-[8px] text-text-muted"
                        data-testid={`assignment-flag-${outputId}-${contentType}`}
                      >
                        {cell.inherited ? 'Inherited' : 'Override'}
                      </span>
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
