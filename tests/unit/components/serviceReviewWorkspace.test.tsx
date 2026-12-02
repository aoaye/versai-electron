import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ServiceReviewWorkspace } from '../../../src/renderer/src/components/serviceReview/ServiceReviewWorkspace'
import { useServiceReviewStore } from '../../../src/renderer/src/stores/serviceReviewStore'

describe('ServiceReviewWorkspace streamlined layout (UI-08)', () => {
  beforeEach(() => {
    useServiceReviewStore.setState({
      selectedRunId: 'run-1',
      runMeta: {
        serviceRunId: 'run-1',
        title: 'Sunday Morning',
        startedAt: '2026-11-18T10:00:00Z',
        endedAt: '2026-11-18T11:15:00Z',
        status: 'ENDED'
      } as never,
      retentionMode: 'SAVE_LOCAL',
      transcriptSession: null,
      loading: false,
      busy: false,
      cancelling: false,
      lastError: null,
      timelineSegments: [],
      topicOccurrences: [],
      alignmentPairs: [],
      factOccurrences: [],
      noteCurrent: null,
      noteAccepted: null,
      transcriptSegments: [],
      selection: null,
      stalePreview: null,
      diarizationRun: null,
      diarizationSummary: null,
      speakerClusters: [],
      speakerTurns: [],
      participants: [],
      assignments: [],
      suggestions: [],
      persons: [],
      speakerPlaybackUri: null,
      speakerSelection: { clusterId: null, turnId: null, participantId: null },
      speakerBusy: false,
      speakerError: null,
      speakerStalePreview: null,
      speakerUndoStack: [],
      loadRun: jest.fn().mockResolvedValue(undefined),
      requestRerun: jest.fn(),
      cancelBusy: jest.fn().mockResolvedValue(undefined),
      exportNotesMarkdown: jest.fn().mockResolvedValue('# Notes'),
      exportNotesJson: jest.fn().mockResolvedValue('{}'),
      deleteTranscriptAndDerived: jest.fn().mockResolvedValue(undefined),
      refreshCurrentRun: jest.fn().mockResolvedValue(undefined)
    } as never)
  })

  it('groups rerun/export actions into dropdowns and switches sub-tabs cleanly including Speakers', async () => {
    const user = userEvent.setup()
    const previewRerun = jest.fn().mockResolvedValue(undefined)
    useServiceReviewStore.setState({ previewRerun } as never)

    render(<ServiceReviewWorkspace onClose={jest.fn()} />)

    expect(screen.getByTestId('service-review-rerun-menu')).toBeInTheDocument()
    expect(screen.getByTestId('service-review-actions-menu')).toBeInTheDocument()
    expect(screen.getByTestId('service-review-tabs')).toBeInTheDocument()

    await user.click(screen.getByTestId('service-review-rerun-menu'))
    await user.click(screen.getByText('Rerun Timeline'))
    expect(previewRerun).toHaveBeenCalledWith('timeline')

    await user.click(screen.getByRole('tab', { name: /Speakers/i }))
    expect(screen.getByTestId('service-review-speakers-panel')).toBeInTheDocument()
    expect(screen.getByTestId('speaker-turn-list')).toBeInTheDocument()
    expect(screen.getByText('No speaker turns.')).toBeInTheDocument()
  })

  it('formats turn and cluster labels via formatSpeakerClusterLabel on selectSpeaker', () => {
    useServiceReviewStore.setState({
      speakerClusters: [
        {
          id: 'cl-1',
          diarizationRunId: 'dr-1',
          label: 'speaker_1',
          anonymous: true,
          sourceTurnCount: 1,
          createdAt: new Date('2026-12-01T10:00:00Z')
        },
        {
          id: 'cl-2',
          diarizationRunId: 'dr-1',
          label: 'cluster_worship_song',
          anonymous: true,
          sourceTurnCount: 1,
          createdAt: new Date('2026-12-01T10:00:00Z')
        }
      ],
      speakerTurns: [
        {
          id: 't-1',
          diarizationRunId: 'dr-1',
          serviceRunId: 'run-1',
          recordingId: 'rec-1',
          speakerClusterId: 'cl-1',
          source: 'auto',
          stale: false,
          transcriptSegmentIds: ['seg-1'],
          startServiceUs: 0,
          endServiceUs: 5_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: 0.9,
          notes: null,
          createdAt: new Date('2026-12-01T10:00:00Z')
        }
      ]
    })

    useServiceReviewStore.getState().selectSpeaker({ kind: 'turn', id: 't-1' })
    const turnSelection = useServiceReviewStore.getState().selection
    expect(turnSelection?.label).toBe('Speaker 1')
    expect(turnSelection?.provenance?.clusterLabel).toBe('Speaker 1')

    useServiceReviewStore.getState().selectSpeaker({ kind: 'cluster', id: 'cl-2' })
    const clusterSelection = useServiceReviewStore.getState().selection
    expect(clusterSelection?.label).toBe('Worship / Song')
  })
})
