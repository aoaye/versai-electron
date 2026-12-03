import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ServiceReviewWorkspace } from '../../../src/renderer/src/components/serviceReview/ServiceReviewWorkspace'
import { groupFactOccurrences } from '../../../src/renderer/src/components/serviceReview/groupFactOccurrences'
import { useServiceReviewStore } from '../../../src/renderer/src/stores/serviceReviewStore'
import type { FactOccurrence } from '../../../src/shared/serviceUnderstanding/facts/types'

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

  it('collapses repeated song slides and contiguous scripture verses while keeping standalone verses flat (AI-09)', async () => {
    const user = userEvent.setup()
    const makeSongOcc = (idx: number): FactOccurrence => ({
      id: `song-${idx}`,
      sequence: idx,
      kind: 'DISPLAYED_SONG',
      status: 'CONFIRMED',
      source: 'FACTUAL',
      startServiceUs: idx * 10_000_000,
      endServiceUs: (idx + 1) * 10_000_000,
      confidence: 1,
      payload: { label: 'Amazing Grace', resourceId: 'song-amazing-grace' },
      evidence: { segmentIds: [], eventIds: [`ev-s-${idx}`] },
      configVersion: 'fact-extractor-v1'
    })
    const makeVerseOcc = (
      verse: number,
      seq: number,
      triggerSource: 'live_suggestion' | 'manual_search' | 'planned_agenda',
      bookChapter = 'John 3'
    ): FactOccurrence => ({
      id: `verse-${seq}`,
      sequence: seq,
      kind: 'DISPLAYED_SCRIPTURE',
      status: 'CONFIRMED',
      source: 'FACTUAL',
      startServiceUs: seq * 10_000_000,
      endServiceUs: (seq + 1) * 10_000_000,
      confidence: 1,
      payload: { label: `${bookChapter}:${verse}`, triggerSource },
      evidence: { segmentIds: [], eventIds: [`ev-v-${seq}`] },
      configVersion: 'fact-extractor-v1'
    })

    const occurrences: FactOccurrence[] = [
      ...Array.from({ length: 6 }, (_, i) => makeSongOcc(i + 1)),
      makeVerseOcc(16, 7, 'live_suggestion'),
      makeVerseOcc(17, 8, 'live_suggestion'),
      makeVerseOcc(18, 9, 'live_suggestion'),
      makeVerseOcc(19, 10, 'live_suggestion'),
      makeVerseOcc(20, 11, 'live_suggestion'),
      makeVerseOcc(28, 12, 'manual_search', 'Romans 8')
    ]

    const grouped = groupFactOccurrences(occurrences)
    expect(grouped).toHaveLength(3)
    expect(grouped[0]).toMatchObject({
      type: 'group',
      groupKind: 'song',
      label: 'Amazing Grace (6 slides)'
    })
    expect(grouped[1]).toMatchObject({
      type: 'group',
      groupKind: 'scripture',
      label: 'John 3:16–20 (5 verses)',
      triggerSource: 'live_suggestion'
    })
    expect(grouped[2]).toMatchObject({ type: 'single', id: 'verse-12' })

    useServiceReviewStore.setState({
      factOccurrences: occurrences,
      timelineSegments: [
        {
          id: 'tl-1',
          serviceRunId: 'run-1',
          versionId: 'v-1',
          sequence: 1,
          kind: 'PHASE',
          phase: 'SERMON',
          label: 'SERMON',
          startServiceUs: 0,
          endServiceUs: 60_000_000,
          confidence: 1,
          evidenceEventIds: [],
          linkedResources: [],
          configVersion: 'tl-v1'
        } as never
      ],
      alignmentPairs: [
        {
          id: 'al-1',
          serviceRunId: 'run-1',
          versionId: 'v-1',
          sequence: 1,
          observation: 'matched',
          plannedItemId: 'p-1',
          actualOccurrenceId: 'a-1',
          confidence: 1,
          evidence: { matchBasis: 'exact_id' }
        } as never
      ],
      selection: {
        source: 'fact',
        id: 'verse-7',
        label: 'John 3:16',
        evidenceIds: ['ev-v-7'],
        provenance: { domain: 'facts', kind: 'DISPLAYED_SCRIPTURE', configVersion: 'v1' },
        startServiceUs: 70_000_000,
        endServiceUs: 80_000_000
      }
    } as never)

    render(<ServiceReviewWorkspace onClose={jest.fn()} />)

    // Header hierarchy & plain operator labels on Overview
    expect(screen.getByTestId('service-review-heading').className).toContain('text-base')
    expect(screen.getByText('AI Service Summary / Notes')).toBeInTheDocument()
    expect(screen.getByText('On Plan')).toBeInTheDocument()
    expect(screen.getByText('Sermon')).toBeInTheDocument()
    expect(screen.queryByText('Plan matched')).not.toBeInTheDocument()
    // Developer provenance collapsed by default
    expect(screen.getByTestId('service-review-provenance')).not.toHaveAttribute('open')

    await user.click(screen.getByRole('tab', { name: /Facts & Claims/i }))
    expect(screen.getByText('Amazing Grace (6 slides)')).toBeInTheDocument()
    expect(screen.getByText('John 3:16–20 (5 verses)')).toBeInTheDocument()
    expect(screen.getByText('Romans 8:28')).toBeInTheDocument()
    expect(screen.getByText('Live Suggestion')).toBeInTheDocument()
    expect(screen.getByText('Manual Search')).toBeInTheDocument()

    // Expand grouped scripture row
    await user.click(screen.getByTestId('review-fact-group-toggle-group-scripture-verse-7'))
    expect(screen.getByTestId('review-fact-verse-7')).toHaveTextContent('John 3:16')
  })
})
