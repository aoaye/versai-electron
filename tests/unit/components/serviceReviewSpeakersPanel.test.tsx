/**
 * VRS-278 — component tests for the Speakers panel.
 *
 * Focus is on the invariants that matter to reviewers:
 * - cluster legend renders both colour AND text label (a11y)
 * - stale suggestions may not be accepted, only rejected
 * - bulk-accept batches pass through onBulkAcceptSuggestions
 * - action-less mode disables editing (Archive read-only path)
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import {
  buildSpeakerDisplay,
  segmentSpeakerLabel
} from '../../../src/renderer/src/components/serviceReview/speakerDisplay'
import { operatorCommandBus } from '../../../src/renderer/src/commands/operatorCommandBus'
import { ServiceReviewSpeakersPanel } from '../../../src/renderer/src/components/serviceReview/ServiceReviewSpeakersPanel'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type {
  DiarizationRun,
  DiarizationRunSummary,
  SpeakerCluster,
  SpeakerTurn
} from '../../../src/shared/speakerDiarization'
import type {
  Person,
  ServiceParticipant,
  SpeakerAssignment,
  SpeakerSuggestion
} from '../../../src/shared/speakerIdentity'

const now = new Date('2026-09-04T12:00:00Z')

function makeRun(): DiarizationRun {
  return {
    id: 'diar-1',
    serviceRunId: 'run-1',
    recordingId: 'rec-1',
    version: 1,
    status: 'COMPLETE',
    versionStatus: 'CURRENT',
    profileId: 'manual_baseline',
    featureId: 'speaker-perception',
    taskId: 'speaker.diarize',
    configVersion: 'diarization-manual-baseline-v1',
    analysisRunId: null,
    sourceHashes: {},
    failureReason: null,
    startedAt: now,
    endedAt: now,
    createdAt: now
  }
}

function makeSummary(): DiarizationRunSummary {
  return {
    diarizationRunId: 'diar-1',
    serviceRunId: 'run-1',
    recordingId: 'rec-1',
    version: 1,
    status: 'COMPLETE',
    versionStatus: 'CURRENT',
    clusterCount: 2,
    turnCount: 2,
    reviewerTurnCount: 0,
    staleTurnCount: 0,
    createdAt: now
  }
}

function makeCluster(id: string, label: string): SpeakerCluster {
  return {
    id,
    diarizationRunId: 'diar-1',
    label,
    anonymous: true,
    sourceTurnCount: 1,
    createdAt: now
  }
}

function makeTurn(overrides: Partial<SpeakerTurn>): SpeakerTurn {
  return {
    id: 't-1',
    diarizationRunId: 'diar-1',
    serviceRunId: 'run-1',
    recordingId: 'rec-1',
    speakerClusterId: 'cl-1',
    source: 'auto',
    stale: false,
    transcriptSegmentIds: [],
    startServiceUs: 0,
    endServiceUs: 1_000_000,
    overlap: false,
    gapAfterUs: null,
    confidence: null,
    notes: null,
    createdAt: now,
    ...overrides
  }
}

function makeParticipant(overrides: Partial<ServiceParticipant>): ServiceParticipant {
  return {
    id: 'part-1',
    serviceRunId: 'run-1',
    kind: 'ANONYMOUS',
    personId: null,
    displayLabel: 'Speaker A',
    invitedAt: null,
    createdAt: now,
    ...overrides
  }
}

function makePerson(overrides: Partial<Person>): Person {
  return {
    id: 'per-1',
    displayName: 'Alice',
    status: 'ACTIVE',
    role: 'other',
    tags: [],
    notes: null,
    tombstoneReason: null,
    deletionGeneration: 0,
    createdAt: now,
    updatedAt: now,
    tombstonedAt: null,
    hardDeletedAt: null,
    ...overrides
  }
}

function makeAssignment(overrides: Partial<SpeakerAssignment>): SpeakerAssignment {
  return {
    id: 'a-1',
    serviceRunId: 'run-1',
    diarizationRunId: 'diar-1',
    serviceParticipantId: 'part-1',
    scope: 'CLUSTER',
    speakerClusterId: 'cl-1',
    speakerTurnId: null,
    source: 'reviewer',
    acceptedFromSuggestionId: null,
    supersedesAssignmentId: null,
    reviewerNoteExcerpt: null,
    createdAt: now,
    ...overrides
  }
}

function makeSuggestion(overrides: Partial<SpeakerSuggestion>): SpeakerSuggestion {
  return {
    id: 'sug-1',
    serviceRunId: 'run-1',
    diarizationRunId: 'diar-1',
    speakerClusterId: 'cl-1',
    suggestedPersonId: 'per-1',
    origin: 'manual_hint',
    confidence: null,
    profileVersion: null,
    status: 'PENDING',
    acceptedAssignmentId: null,
    rejectedReason: null,
    createdAt: now,
    resolvedAt: null,
    ...overrides
  }
}

const NOOP_ACTIONS = {
  onSelectSpeaker: jest.fn(),
  onAssignCluster: jest.fn(async () => true),
  onAssignTurn: jest.fn(async () => true),
  onAcceptSuggestion: jest.fn(async () => true),
  onRejectSuggestion: jest.fn(async () => true),
  onBulkAcceptSuggestions: jest.fn(async () => true),
  onSplitTurn: jest.fn(async () => true),
  onMergeTurns: jest.fn(async () => true),
  onRelabelCluster: jest.fn(async () => true),
  onCorrectBoundary: jest.fn(async () => true),
  onCreateParticipant: jest.fn(async () => null),
  onCreatePerson: jest.fn(async () => null),
  onLinkParticipantToPerson: jest.fn(async () => true),
  onUndo: jest.fn(async () => true),
  onClearStalePreview: jest.fn(),
  onClearError: jest.fn()
}

beforeEach(() => {
  Object.values(NOOP_ACTIONS).forEach((fn) => {
    if (typeof fn === 'function' && 'mockClear' in fn) (fn as jest.Mock).mockClear()
  })
})

describe('ServiceReviewSpeakersPanel (VRS-278)', () => {
  it('keeps repeated solo spans quiet and worship distinct from unknown', () => {
    const bundle = {
      clusters: [makeCluster('cl-1', 'speaker_1')],
      turns: [
        makeTurn({ transcriptSegmentIds: ['line'] }),
        makeTurn({
          id: 'next',
          transcriptSegmentIds: ['line'],
          startServiceUs: 2000000,
          endServiceUs: 3000000
        })
      ],
      assignments: [],
      participants: []
    }
    expect(segmentSpeakerLabel(buildSpeakerDisplay(bundle), 'line')).toBeNull()
    bundle.clusters = [makeCluster('cl-1', 'cluster_worship_song')]
    expect(segmentSpeakerLabel(buildSpeakerDisplay(bundle), 'line')).toEqual('Worship / Song')
  })

  it('keeps different people sharing a service name visible on one transcript line', () => {
    const display = buildSpeakerDisplay({
      clusters: [makeCluster('cl-1', 'speaker_1'), makeCluster('cl-2', 'speaker_2')],
      turns: [
        makeTurn({ transcriptSegmentIds: ['line'] }),
        makeTurn({
          id: 'next',
          speakerClusterId: 'cl-2',
          transcriptSegmentIds: ['line'],
          startServiceUs: 1000000,
          endServiceUs: 2000000
        })
      ],
      assignments: [
        makeAssignment({}),
        makeAssignment({ id: 'a2', speakerClusterId: 'cl-2', serviceParticipantId: 'part-2' })
      ],
      participants: [
        makeParticipant({ displayLabel: 'Alex', personId: 'p1' }),
        makeParticipant({ id: 'part-2', displayLabel: 'Alex', personId: 'p2' })
      ]
    })
    expect(segmentSpeakerLabel(display, 'line')).toBe('Alex · Speaker 1 → Alex · Speaker 2')
    expect(display.names.get('cl-1')).toBe('Alex')
  })

  it('prefers reviewed intervals without hiding the next speaker on that line', () => {
    const display = buildSpeakerDisplay({
      clusters: [makeCluster('cl-1', 'speaker_1'), makeCluster('cl-2', 'speaker_2')],
      turns: [
        makeTurn({ transcriptSegmentIds: ['line'], overlap: true }),
        makeTurn({ id: 'review', source: 'reviewer', transcriptSegmentIds: ['line'] }),
        makeTurn({
          id: 'next',
          speakerClusterId: 'cl-2',
          transcriptSegmentIds: ['line'],
          startServiceUs: 1000000,
          endServiceUs: 2000000
        })
      ],
      assignments: [makeAssignment({})],
      participants: [makeParticipant({})]
    })
    expect(segmentSpeakerLabel(display, 'line')).toEqual('Speaker A → Speaker 2')
  })

  it('keeps a legacy overlap listenable without exposing its assigned name or edit controls', () => {
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'speaker_1')]}
        turns={[makeTurn({ overlap: true })]}
        participants={[makeParticipant({})]}
        assignments={[makeAssignment({})]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={{ kind: 'turn', id: 't-1' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    expect(screen.getByTestId('speaker-turn-row-t-1')).toHaveTextContent('Multiple speakers')
    expect(screen.queryByText('Speaker A')).toBeNull()
    expect(screen.queryByTestId('speaker-cluster-chip-cl-1')).toBeNull()
    expect(screen.queryByTestId('speaker-assignment-bar')).toBeNull()
  })

  it('renders cluster chips with both a colour swatch and a text label', () => {
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown'), makeCluster('cl-2', 'speaker_b')]}
        turns={[makeTurn({})]}
        participants={[makeParticipant({})]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    const legend = screen.getByTestId('speaker-cluster-legend')
    const chip1 = within(legend).getByTestId('speaker-cluster-chip-cl-1')
    // Text label is visible for a11y, not just the colour swatch.
    expect(chip1).toHaveTextContent('unknown')
    const chip2 = within(legend).getByTestId('speaker-cluster-chip-cl-2')
    expect(chip2).toHaveTextContent('speaker_b')
  })

  it('formats numbered speaker clusters and guarded worship clusters cleanly (AI-08)', () => {
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'speaker_1'), makeCluster('cl-2', 'cluster_worship_song')]}
        turns={[
          makeTurn({ id: 't-1', speakerClusterId: 'cl-1' }),
          makeTurn({ id: 't-2', speakerClusterId: 'cl-2' })
        ]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={{ kind: 'cluster', id: 'cl-2' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    const legend = screen.getByTestId('speaker-cluster-legend')
    expect(within(legend).getByTestId('speaker-cluster-chip-cl-1')).toHaveTextContent('Speaker 1')
    expect(within(legend).getByTestId('speaker-cluster-chip-cl-2')).toHaveTextContent(
      'Worship / Song'
    )
    expect(screen.getByTestId('speaker-assignment-bar')).toHaveTextContent('Cluster Worship / Song')
  })

  it('renders empty audio strip when no playback URI is available', () => {
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[]}
        turns={[]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    expect(screen.getByTestId('speaker-audio-strip-empty')).toBeInTheDocument()
  })

  it('lets the reviewer accept a PENDING suggestion when a candidate participant is linked', () => {
    const person = makePerson({})
    const participant = makeParticipant({ id: 'part-linked', personId: person.id })
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown')]}
        turns={[]}
        participants={[participant]}
        assignments={[]}
        suggestions={[makeSuggestion({})]}
        persons={[person]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    const accept = screen.getByTestId('speaker-suggestion-accept-sug-1')
    fireEvent.click(accept)
    expect(NOOP_ACTIONS.onAcceptSuggestion).toHaveBeenCalledWith({
      suggestionId: 'sug-1',
      participantId: 'part-linked'
    })
  })

  it('never renders an accept action for a STALE suggestion', () => {
    const person = makePerson({})
    const participant = makeParticipant({ id: 'part-linked', personId: person.id })
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown')]}
        turns={[]}
        participants={[participant]}
        assignments={[]}
        suggestions={[
          makeSuggestion({
            id: 'sug-stale',
            status: 'STALE',
            resolvedAt: null,
            acceptedAssignmentId: null
          })
        ]}
        persons={[person]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    expect(screen.queryByTestId('speaker-suggestion-accept-sug-stale')).toBeNull()
    // Reject remains available for stale suggestions.
    expect(screen.getByTestId('speaker-suggestion-reject-sug-stale')).toBeInTheDocument()
  })

  it('hides editing controls entirely when actions prop is omitted (Archive read-only)', () => {
    const person = makePerson({})
    const participant = makeParticipant({ id: 'part-linked', personId: person.id })
    render(
      <ServiceReviewSpeakersPanel
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown')]}
        turns={[makeTurn({})]}
        participants={[participant]}
        assignments={[makeAssignment({ serviceParticipantId: 'part-linked' })]}
        suggestions={[makeSuggestion({})]}
        persons={[person]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    // No assign controls, no bulk-accept, no edit toolbar.
    expect(screen.queryByTestId('speaker-assign-participant-select')).toBeNull()
    expect(screen.queryByTestId('speaker-create-anonymous')).toBeNull()
    expect(screen.queryByTestId('speaker-edit-toolbar')).toBeNull()
    expect(screen.queryByTestId('speaker-bulk-accept-bar')).toBeNull()
    // But data-only render still works — clusters + turns + suggestion rows.
    expect(screen.getByTestId('speaker-cluster-legend')).toBeInTheDocument()
    expect(screen.getByTestId('speaker-turn-list')).toBeInTheDocument()
    expect(screen.getByTestId('speaker-suggestion-sug-1')).toBeInTheDocument()
  })

  it('bulk-accept sends only PENDING suggestions with linked participants', () => {
    const person = makePerson({})
    const participant = makeParticipant({ id: 'part-linked', personId: person.id })
    const suggestions = [
      makeSuggestion({ id: 'sug-1' }),
      makeSuggestion({ id: 'sug-orphan', suggestedPersonId: 'per-missing' })
    ]
    render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown')]}
        turns={[]}
        participants={[participant]}
        assignments={[]}
        suggestions={suggestions}
        persons={[person]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    // Only the one with a candidate has an enabled checkbox.
    const goodCheckbox = screen.getByTestId('speaker-suggestion-bulk-check-sug-1')
    fireEvent.click(goodCheckbox)
    const bar = screen.getByTestId('speaker-bulk-accept-bar')
    const accept = within(bar).getByTestId('speaker-bulk-accept')
    fireEvent.click(accept)
    expect(NOOP_ACTIONS.onBulkAcceptSuggestions).toHaveBeenCalledWith([
      { suggestionId: 'sug-1', participantId: 'part-linked' }
    ])
  })

  it('seeks SpeakerAudioStrip using recordingOriginUs and clamps negative offsets to 0', () => {
    const turn = makeTurn({ id: 't-origin', startServiceUs: 15_000_000, endServiceUs: 20_000_000 })
    const { rerender } = render(
      <ServiceReviewSpeakersPanel
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown')]}
        turns={[turn]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri="local-file:///recording.wav"
        recordingOriginUs={10_000_000}
        selection={{ kind: 'turn', id: 't-origin' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    const audio = screen.getByTestId('speaker-audio-element') as HTMLAudioElement
    expect(audio.currentTime).toBeCloseTo(5.0, 4)

    // Turn before recording origin clamps cleanly to 0
    const earlyTurn = makeTurn({
      id: 't-early',
      startServiceUs: 4_000_000,
      endServiceUs: 6_000_000
    })
    rerender(
      <ServiceReviewSpeakersPanel
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'unknown')]}
        turns={[earlyTurn]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri="local-file:///recording.wav"
        recordingOriginUs={10_000_000}
        selection={{ kind: 'turn', id: 't-early' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    expect(audio.currentTime).toBe(0)
  })

  it('formats current cluster label in SpeakerEditToolbar and serviceReviewStore selections', () => {
    const speakerCluster = makeCluster('cl-1', 'speaker_1')
    const worshipCluster = makeCluster('cl-2', 'cluster_worship_song')
    const turn1 = makeTurn({ id: 't-1', speakerClusterId: 'cl-1' })

    const { rerender } = render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[speakerCluster, worshipCluster]}
        turns={[turn1]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={{ kind: 'cluster', id: 'cl-2' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    fireEvent.click(screen.getByTestId('speaker-advanced-editor-toggle'))
    expect(screen.getByTestId('speaker-edit-toolbar')).toHaveTextContent(
      '(current: Worship / Song)'
    )

    rerender(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[speakerCluster, worshipCluster]}
        turns={[turn1]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={{ kind: 'cluster', id: 'cl-1' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )
    expect(screen.getByTestId('speaker-edit-toolbar')).toHaveTextContent('(current: Speaker 1)')
  })

  it('hides low-level editing tools by default, renders friendly empty state, and reveals editor on Advanced toggle (AI-10)', () => {
    const onOpenSettings = jest.fn()
    const { rerender } = render(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={null}
        diarizationSummary={null}
        clusters={[]}
        turns={[]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={null}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
        onOpenSettings={onOpenSettings}
      />
    )

    expect(screen.getByTestId('speaker-panel-empty-state')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('speaker-empty-open-settings'))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)

    rerender(
      <ServiceReviewSpeakersPanel
        actions={NOOP_ACTIONS}
        diarizationRun={makeRun()}
        diarizationSummary={makeSummary()}
        clusters={[makeCluster('cl-1', 'speaker_1')]}
        turns={[makeTurn({ id: 't-1', speakerClusterId: 'cl-1' })]}
        participants={[]}
        assignments={[]}
        suggestions={[]}
        persons={[]}
        playbackUri={null}
        selection={{ kind: 'turn', id: 't-1' }}
        busy={false}
        error={null}
        stalePreview={null}
        canUndo={false}
      />
    )

    expect(screen.queryByTestId('speaker-edit-toolbar')).toBeNull()
    expect(screen.queryByText(/Multi-select/i)).toBeNull()
    expect(screen.getByTestId('speaker-cluster-legend')).toBeInTheDocument()
    expect(screen.getByTestId('speaker-turn-list')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('speaker-advanced-editor-toggle'))
    expect(screen.getByTestId('speaker-edit-toolbar')).toBeInTheDocument()
    expect(screen.getByText(/Multi-select/i)).toBeInTheDocument()
  })

  it('dispatches app.open_settings via operatorCommandBus when Open Settings is clicked and supports global advancedMode toggle', () => {
    const openSettingsHandler = jest.fn()
    const unregister = operatorCommandBus.registerHandlers({
      'app.open_settings': openSettingsHandler
    })
    const prevAdvancedMode = useSettingsStore.getState().advancedMode
    useSettingsStore.setState({ advancedMode: true })

    try {
      render(
        <ServiceReviewSpeakersPanel
          actions={NOOP_ACTIONS}
          diarizationRun={null}
          diarizationSummary={null}
          clusters={[makeCluster('cl-1', 'speaker_1')]}
          turns={[makeTurn({ id: 't-1', speakerClusterId: 'cl-1' })]}
          participants={[]}
          assignments={[]}
          suggestions={[]}
          persons={[]}
          playbackUri={null}
          selection={{ kind: 'turn', id: 't-1' }}
          busy={false}
          error={null}
          stalePreview={null}
          canUndo={false}
        />
      )

      // Open Settings routes through operatorCommandBus when onOpenSettings prop is omitted.
      fireEvent.click(screen.getByTestId('speaker-empty-open-settings'))
      expect(openSettingsHandler).toHaveBeenCalledTimes(1)

      // Global advancedMode opens the editor initially, and clicking Hide still collapses it.
      expect(screen.getByTestId('speaker-edit-toolbar')).toBeInTheDocument()
      fireEvent.click(screen.getByTestId('speaker-advanced-editor-toggle'))
      expect(screen.queryByTestId('speaker-edit-toolbar')).toBeNull()
    } finally {
      unregister()
      useSettingsStore.setState({ advancedMode: prevAdvancedMode })
    }
  })
})

it('keeps the legacy picker open when linking fails and retries the turn override', async () => {
  const link = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  render(
    <ServiceReviewSpeakersPanel
      actions={{ ...NOOP_ACTIONS, onLinkParticipantToPerson: link }}
      diarizationRun={makeRun()}
      diarizationSummary={makeSummary()}
      clusters={[makeCluster('cl-1', 'speaker_1')]}
      turns={[makeTurn({})]}
      participants={[makeParticipant({}), makeParticipant({ id: 'turn-part' })]}
      assignments={[
        makeAssignment({}),
        makeAssignment({
          id: 'override',
          scope: 'TURN',
          speakerClusterId: null,
          speakerTurnId: 't-1',
          serviceParticipantId: 'turn-part'
        })
      ]}
      suggestions={[]}
      persons={[makePerson({ role: 'host' })]}
      playbackUri={null}
      selection={{ kind: 'turn', id: 't-1' }}
      busy={false}
      error={null}
      stalePreview={null}
      canUndo={false}
    />
  )
  fireEvent.click(screen.getByTestId('speaker-open-person-picker'))
  fireEvent.click(screen.getByTestId('speaker-person-picker-select-per-1'))
  expect(await screen.findByRole('alert')).toHaveTextContent(/try again/)
  expect(link).toHaveBeenCalledWith('turn-part', 'per-1')
  fireEvent.click(screen.getByTestId('speaker-person-picker-select-per-1'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
