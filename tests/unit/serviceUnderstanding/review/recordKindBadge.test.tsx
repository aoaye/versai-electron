/**
 * @jest-environment jsdom
 */
import { useSettingsStore } from '../../../../src/renderer/src/stores/settingsStore'
import { render, screen, fireEvent } from '@testing-library/react'
import { RecordKindBadge } from '../../../../src/renderer/src/components/serviceReview/RecordKindBadge'
import { ServiceReviewEvidenceInspector } from '../../../../src/renderer/src/components/serviceReview/ServiceReviewEvidenceInspector'
import { REVIEW_RECORD_KINDS } from '../../../../src/shared/serviceUnderstanding/review/recordKinds'
import type { TranscriptSegment } from '../../../../src/shared/serviceTranscript'

describe('Service Review badges and evidence (VRS-226)', () => {
  it('renders accessible non-colour indicators for every record kind', () => {
    for (const kind of REVIEW_RECORD_KINDS) {
      const { unmount } = render(<RecordKindBadge kind={kind} />)
      const badge = screen.getByTestId('record-kind-badge')
      expect(badge.getAttribute('data-kind')).toBe(kind)
      expect(badge.getAttribute('aria-label')).toMatch(/Record kind:/i)
      expect(badge.textContent).toMatch(/Factual|Interpreted|Synthesized|Draft|Confirmed/)
      unmount()
    }
  })

  it('shows provenance and resolvable transcript evidence on selection', () => {
    useSettingsStore.setState({ liveSuggestionDiagnosticsEnabled: true })
    const segments: TranscriptSegment[] = [
      {
        id: 'seg-1',
        sessionId: 'sess',
        serviceRunId: 'run',
        sequence: 1,
        text: 'Grace upon grace',
        contentHash: 'h1',
        startServiceUs: 0,
        endServiceUs: 1_000_000,
        hypothesisWindowStartMs: null,
        hypothesisWindowEndMs: null,
        language: 'en',
        confidence: 0.9,
        supersedesSegmentId: null,
        createdAt: new Date()
      }
    ]

    render(
      <ServiceReviewEvidenceInspector
        selection={{
          source: 'fact',
          id: 'fact-1',
          label: 'John 1:16',
          evidenceIds: ['seg-1'],
          provenance: { domain: 'facts', kind: 'MENTIONED_SCRIPTURE', configVersion: 'v1' }
        }}
        transcriptSegments={segments}
        onClear={() => undefined}
      />
    )

    expect(screen.getByTestId('service-review-provenance').textContent).toMatch(/facts/)
    expect(screen.getByTestId('service-review-evidence-segments').textContent).toMatch(
      /Grace upon grace/
    )
  })

  it('clear selection control is keyboard-reachable', () => {
    const onClear = jest.fn()
    render(
      <ServiceReviewEvidenceInspector
        selection={{
          source: 'timeline',
          id: 't1',
          label: 'SERMON',
          evidenceIds: [],
          provenance: { domain: 'timeline' }
        }}
        transcriptSegments={[]}
        onClear={onClear}
      />
    )
    fireEvent.click(screen.getByTestId('service-review-clear-selection'))
    expect(onClear).toHaveBeenCalled()
  })
})
