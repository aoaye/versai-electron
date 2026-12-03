import React, { useCallback, useMemo, useState } from 'react'
import type {
  DiarizationRun,
  DiarizationRunSummary,
  SpeakerCluster,
  SpeakerTurn
} from '../../../../shared/speakerDiarization'
import type {
  Person,
  ServiceParticipant,
  SpeakerAssignment,
  SpeakerSuggestion,
  SuggestionRejectReason
} from '../../../../shared/speakerIdentity'
import {
  resolveClusterAssignment,
  resolveTurnEffectiveAssignment
} from '../../../../shared/speakerIdentity/currentAssignments'
import type { SpeakerStalePreview } from '../../../../shared/serviceUnderstanding/review/previewDownstreamStale'
import { operatorCommandBus } from '../../commands/operatorCommandBus'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button } from '../ui'
import { SpeakerAssignmentBar } from './SpeakerAssignmentBar'
import { SpeakerAudioStrip } from './SpeakerAudioStrip'
import { SpeakerBulkAcceptBar } from './SpeakerBulkAcceptBar'
import { SpeakerClusterLegend } from './SpeakerClusterLegend'
import { SpeakerEditToolbar } from './SpeakerEditToolbar'
import { SpeakerStaleWarning } from './SpeakerStaleWarning'
import { SpeakerSuggestionRow } from './SpeakerSuggestionRow'
import { SpeakerTurnList } from './SpeakerTurnList'
import { PersonPickerDialog } from './PersonPickerDialog'

export interface SpeakerReviewActions {
  onSelectSpeaker: (selection: { kind: 'turn' | 'cluster'; id: string } | null) => void
  onAssignCluster: (input: { clusterId: string; participantId: string }) => Promise<boolean>
  onAssignTurn: (input: { turnId: string; participantId: string }) => Promise<boolean>
  onAcceptSuggestion: (input: { suggestionId: string; participantId: string }) => Promise<boolean>
  onRejectSuggestion: (suggestionId: string, reason: SuggestionRejectReason) => Promise<boolean>
  onBulkAcceptSuggestions: (
    entries: Array<{ suggestionId: string; participantId: string }>
  ) => Promise<boolean>
  onSplitTurn: (input: { turnId: string; boundaryServiceUs: number }) => Promise<boolean>
  onMergeTurns: (turnIds: string[]) => Promise<boolean>
  onRelabelCluster: (clusterId: string, label: string) => Promise<boolean>
  onCorrectBoundary: (input: {
    turnId: string
    startServiceUs?: number
    endServiceUs?: number
  }) => Promise<boolean>
  onCreateParticipant: (input: {
    kind: 'ANONYMOUS' | 'PERSON_LINKED'
    displayLabel: string
    personId?: string | null
  }) => Promise<ServiceParticipant | null>
  onCreatePerson: (input: { displayName: string }) => Promise<Person | null>
  onLinkParticipantToPerson: (participantId: string, personId: string | null) => Promise<boolean>
  onUndo: () => Promise<boolean>
  onClearStalePreview: () => void
  onClearError: () => void
}

export interface ServiceReviewSpeakersPanelProps {
  /** Read-only mode when `actions` is omitted (Archive detail). */
  actions?: SpeakerReviewActions
  diarizationRun: DiarizationRun | null
  diarizationSummary: DiarizationRunSummary | null
  clusters: SpeakerCluster[]
  turns: SpeakerTurn[]
  participants: ServiceParticipant[]
  assignments: SpeakerAssignment[]
  suggestions: SpeakerSuggestion[]
  persons: Person[]
  playbackUri: string | null
  recordingOriginUs?: number | null
  recordingSampleRate?: number | null
  clockMappingSegments?: import('../../../../shared/serviceClockMapping').ClockMappingSegment[]
  selection: { kind: 'turn' | 'cluster'; id: string } | null
  busy: boolean
  error: string | null
  stalePreview: SpeakerStalePreview | null
  canUndo: boolean
  /** When true, hides bulk-accept + edit tools even if `actions` present (e.g. STALE-only view). */
  hideEditing?: boolean
  /** Optional handler to navigate directly to Settings from the empty state. */
  onOpenSettings?: () => void
}

/**
 * Speakers panel shell. Composes cluster legend, turn list, assignment bar,
 * suggestions, edit toolbar, audio strip, and stale-warning modal — all
 * driven by props so it renders identically for Service Review (with actions)
 * and Archive detail (read-only, actions omitted).
 */
export function ServiceReviewSpeakersPanel({
  actions,
  diarizationRun,
  diarizationSummary,
  clusters,
  turns,
  participants,
  assignments,
  suggestions,
  persons,
  playbackUri,
  recordingOriginUs,
  recordingSampleRate,
  clockMappingSegments,
  selection,
  busy,
  error,
  stalePreview,
  canUndo,
  hideEditing = false,
  onOpenSettings
}: ServiceReviewSpeakersPanelProps): React.ReactElement {
  const [personPickerOpen, setPersonPickerOpen] = useState(false)
  const [multiSelectedTurnIds, setMultiSelectedTurnIds] = useState<string[]>([])
  const [bulkSelections, setBulkSelections] = useState<Record<string, boolean>>({})
  const [advancedEditorOverride, setAdvancedEditorOverride] = useState<boolean | null>(null)
  const advancedMode = useSettingsStore((s) => Boolean(s.advancedMode))
  const editable = !hideEditing && !!actions
  const showAdvancedEditor = advancedEditorOverride ?? advancedMode

  const clustersById = useMemo(() => new Map(clusters.map((c) => [c.id, c])), [clusters])
  const turnsById = useMemo(() => new Map(turns.map((t) => [t.id, t])), [turns])
  const participantsById = useMemo(
    () => new Map(participants.map((p) => [p.id, p])),
    [participants]
  )
  const personsById = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons])

  const selectedTurn = selection?.kind === 'turn' ? (turnsById.get(selection.id) ?? null) : null
  const selectedCluster =
    selection?.kind === 'cluster'
      ? (clustersById.get(selection.id) ?? null)
      : selectedTurn?.speakerClusterId
        ? (clustersById.get(selectedTurn.speakerClusterId) ?? null)
        : null

  const pendingSuggestions = useMemo(
    () => suggestions.filter((s) => s.status === 'PENDING'),
    [suggestions]
  )
  const staleSuggestions = useMemo(
    () => suggestions.filter((s) => s.status === 'STALE'),
    [suggestions]
  )

  const bulkSelectedIds = useMemo(
    () =>
      Object.entries(bulkSelections)
        .filter(([, v]) => v)
        .map(([k]) => k),
    [bulkSelections]
  )

  const findCandidateParticipant = useCallback(
    (suggestion: SpeakerSuggestion): ServiceParticipant | null => {
      return participants.find((p) => p.personId === suggestion.suggestedPersonId) ?? null
    },
    [participants]
  )

  const handleSelectTurn = useCallback(
    (turn: SpeakerTurn) => {
      actions?.onSelectSpeaker({ kind: 'turn', id: turn.id })
    },
    [actions]
  )

  const handleSelectCluster = useCallback(
    (clusterId: string) => {
      actions?.onSelectSpeaker({ kind: 'cluster', id: clusterId })
    },
    [actions]
  )

  const handleAssignParticipant = useCallback(
    (participantId: string) => {
      if (!actions) return
      if (selection?.kind === 'turn') {
        void actions.onAssignTurn({ turnId: selection.id, participantId })
      } else if (selection?.kind === 'cluster') {
        void actions.onAssignCluster({ clusterId: selection.id, participantId })
      }
    },
    [actions, selection]
  )

  const handleBulkAccept = useCallback(() => {
    if (!actions) return
    const entries: Array<{ suggestionId: string; participantId: string }> = []
    for (const id of bulkSelectedIds) {
      const suggestion = pendingSuggestions.find((s) => s.id === id)
      if (!suggestion) continue
      const participant = findCandidateParticipant(suggestion)
      if (!participant) continue
      entries.push({ suggestionId: id, participantId: participant.id })
    }
    if (entries.length === 0) return
    void actions.onBulkAcceptSuggestions(entries).then((ok) => {
      if (ok) setBulkSelections({})
    })
  }, [actions, bulkSelectedIds, findCandidateParticipant, pendingSuggestions])

  const handleToggleBulk = useCallback((suggestionId: string, checked: boolean) => {
    setBulkSelections((prev) => ({ ...prev, [suggestionId]: checked }))
  }, [])

  const handleMultiSelectTurn = useCallback((turn: SpeakerTurn) => {
    setMultiSelectedTurnIds((prev) =>
      prev.includes(turn.id) ? prev.filter((id) => id !== turn.id) : [...prev, turn.id]
    )
  }, [])

  const primarySelectedTurnId = selectedTurn?.id ?? null
  const activeMultiSelection = useMemo(() => {
    if (!primarySelectedTurnId) return multiSelectedTurnIds
    if (multiSelectedTurnIds.includes(primarySelectedTurnId)) return multiSelectedTurnIds
    return [primarySelectedTurnId, ...multiSelectedTurnIds]
  }, [multiSelectedTurnIds, primarySelectedTurnId])

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-border-subtle"
      aria-label="Speakers panel"
      data-testid="service-review-speakers-panel"
    >
      <header className="shrink-0 border-b border-border-subtle px-xs py-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2xs">
          <div className="min-w-0 flex-1">
            <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
              Speakers
            </h3>
            <p className="text-[9px] text-text-muted">
              {diarizationRun
                ? showAdvancedEditor
                  ? `${diarizationSummary?.clusterCount ?? clusters.length} clusters · ${diarizationSummary?.turnCount ?? turns.length} turns · v${diarizationRun.version} · ${diarizationRun.profileId}`
                  : `${diarizationSummary?.clusterCount ?? clusters.length} ${(diarizationSummary?.clusterCount ?? clusters.length) === 1 ? 'speaker' : 'speakers'} · ${diarizationSummary?.turnCount ?? turns.length} speaking ${(diarizationSummary?.turnCount ?? turns.length) === 1 ? 'segment' : 'segments'}`
                : 'No speaker breakdown recorded for this service.'}
            </p>
          </div>
          {editable && actions ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-5 border border-border-subtle px-xs text-[9px] text-text-secondary"
              aria-expanded={showAdvancedEditor}
              data-testid="speaker-advanced-editor-toggle"
              onClick={() => setAdvancedEditorOverride(!showAdvancedEditor)}
            >
              {showAdvancedEditor ? 'Hide Advanced Speaker Editor' : 'Advanced Speaker Editor'}
            </Button>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="max-w-xs truncate text-[9px] text-action-danger"
              data-testid="speaker-panel-error"
            >
              {error}
              {actions ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={actions.onClearError}
                  className="ml-2xs h-4 px-[3px] text-[9px] underline"
                  aria-label="Dismiss speaker error"
                >
                  dismiss
                </Button>
              ) : null}
            </p>
          ) : null}
        </div>
      </header>

      {!diarizationRun || (clusters.length === 0 && turns.length === 0) ? (
        <div
          className="m-xs rounded-md border border-border-subtle bg-background-secondary/40 p-xs text-[10px] text-text-secondary"
          data-testid="speaker-panel-empty-state"
        >
          <p className="font-medium text-text-primary">No speaker breakdown available</p>
          <p className="mt-2xs text-text-muted">
            Speaker detection groups spoken moments by speaker (such as Pastor or Worship Leader)
            when a local service recording is saved. You can enable recording and speaker detection
            in Settings.
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2xs h-6 border border-border-subtle px-xs text-[9px] text-text-primary"
            data-testid="speaker-empty-open-settings"
            onClick={() => {
              if (onOpenSettings) {
                onOpenSettings()
              } else {
                void operatorCommandBus.dispatch({
                  commandId: 'app.open_settings',
                  source: 'ui'
                })
              }
            }}
          >
            Open Settings
          </Button>
        </div>
      ) : null}

      <SpeakerClusterLegend
        clusters={clusters}
        assignments={assignments}
        participants={participants}
        selectedClusterId={selection?.kind === 'cluster' ? selection.id : null}
        onSelectCluster={actions ? handleSelectCluster : undefined}
      />

      <SpeakerAssignmentBar
        cluster={selectedCluster}
        turn={selectedTurn}
        participants={participants}
        persons={persons}
        assignments={assignments}
        busy={busy}
        canUndo={canUndo}
        onAssignParticipant={editable ? handleAssignParticipant : undefined}
        onCreateAnonymousParticipant={
          editable && actions
            ? async (label) =>
                actions.onCreateParticipant({ kind: 'ANONYMOUS', displayLabel: label })
            : undefined
        }
        onOpenPersonPicker={editable ? () => setPersonPickerOpen(true) : undefined}
        onUndo={editable && actions ? () => void actions.onUndo() : undefined}
      />

      <SpeakerTurnList
        turns={turns}
        clusters={clusters}
        assignments={assignments}
        participants={participants}
        selectedTurnId={selection?.kind === 'turn' ? selection.id : null}
        onSelectTurn={actions ? handleSelectTurn : () => undefined}
      />

      {pendingSuggestions.length + staleSuggestions.length > 0 ? (
        <section
          className="shrink-0 space-y-2xs border-b border-border-subtle px-xs py-2xs"
          aria-label="Speaker suggestions"
          data-testid="speaker-suggestions"
        >
          <h4 className="text-[10px] font-semibold text-text-secondary">Suggestions</h4>
          {editable ? (
            <SpeakerBulkAcceptBar
              selectedCount={bulkSelectedIds.length}
              busy={busy}
              onAccept={handleBulkAccept}
              onClear={() => setBulkSelections({})}
            />
          ) : null}
          <div className="max-h-40 space-y-[2px] overflow-auto">
            {pendingSuggestions.map((suggestion) => {
              const person = personsById.get(suggestion.suggestedPersonId) ?? null
              const candidateParticipant = findCandidateParticipant(suggestion)
              return (
                <SpeakerSuggestionRow
                  key={suggestion.id}
                  suggestion={suggestion}
                  person={person}
                  candidateParticipant={candidateParticipant}
                  busy={busy}
                  selected={!!bulkSelections[suggestion.id]}
                  onToggleSelect={editable ? handleToggleBulk : undefined}
                  onAccept={
                    editable && actions && candidateParticipant
                      ? () =>
                          void actions.onAcceptSuggestion({
                            suggestionId: suggestion.id,
                            participantId: candidateParticipant.id
                          })
                      : undefined
                  }
                  onReject={
                    editable && actions
                      ? (reason) => void actions.onRejectSuggestion(suggestion.id, reason)
                      : undefined
                  }
                />
              )
            })}
            {staleSuggestions.map((suggestion) => (
              <SpeakerSuggestionRow
                key={suggestion.id}
                suggestion={suggestion}
                person={personsById.get(suggestion.suggestedPersonId) ?? null}
                candidateParticipant={findCandidateParticipant(suggestion)}
                busy={busy}
                onReject={
                  editable && actions
                    ? (reason) => void actions.onRejectSuggestion(suggestion.id, reason)
                    : undefined
                }
              />
            ))}
          </div>
        </section>
      ) : null}

      {editable && actions && showAdvancedEditor ? (
        <div className="shrink-0 space-y-2xs border-b border-border-subtle px-xs py-2xs">
          <div className="flex flex-wrap items-center gap-2xs text-[9px] text-text-muted">
            <span className="uppercase tracking-wide">Multi-select</span>
            <span className="text-text-primary">
              {activeMultiSelection.length} turn{activeMultiSelection.length === 1 ? '' : 's'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMultiSelectedTurnIds([])}
              disabled={multiSelectedTurnIds.length === 0}
              className="h-4 px-[3px] text-[9px] underline disabled:opacity-40"
              aria-label="Clear multi-turn selection"
            >
              clear
            </Button>
            {selectedTurn ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleMultiSelectTurn(selectedTurn)}
                className="h-4 px-[3px] text-[9px] underline"
                aria-label={
                  multiSelectedTurnIds.includes(selectedTurn.id)
                    ? 'Remove selected turn from multi-select'
                    : 'Add selected turn to multi-select'
                }
              >
                {multiSelectedTurnIds.includes(selectedTurn.id) ? 'unpin' : 'pin selected'}
              </Button>
            ) : null}
          </div>
          <SpeakerEditToolbar
            selectedTurnIds={activeMultiSelection}
            turnsById={turnsById}
            clustersById={clustersById}
            selectedClusterId={selectedCluster?.id ?? null}
            busy={busy}
            onSplit={async (turnId, boundaryUs) => {
              await actions.onSplitTurn({ turnId, boundaryServiceUs: boundaryUs })
            }}
            onMerge={async (ids) => {
              await actions.onMergeTurns(ids)
              setMultiSelectedTurnIds([])
            }}
            onRelabel={async (clusterId, label) => {
              await actions.onRelabelCluster(clusterId, label)
            }}
            onCorrectBoundary={async (turnId, patch) => {
              await actions.onCorrectBoundary({ turnId, ...patch })
            }}
          />
        </div>
      ) : null}

      <div className="shrink-0 px-xs py-2xs">
        <SpeakerAudioStrip
          playbackUri={playbackUri}
          selectedTurn={selectedTurn}
          recordingOriginUs={recordingOriginUs}
          recordingSampleRate={recordingSampleRate}
          clockMappingSegments={clockMappingSegments}
        />
      </div>

      {editable && actions ? (
        <>
          <PersonPickerDialog
            isOpen={personPickerOpen}
            persons={persons}
            busy={busy}
            onClose={() => setPersonPickerOpen(false)}
            onCreatePerson={actions.onCreatePerson}
            onSelectPerson={async (personId) => {
              // Turn selection uses turn-effective assignment (TURN override wins
              // over CLUSTER). Cluster selection stays cluster-scoped.
              if (selectedTurn) {
                const effective = resolveTurnEffectiveAssignment(assignments, selectedTurn)
                const participant = effective
                  ? (participantsById.get(effective.serviceParticipantId) ?? null)
                  : null
                if (participant) {
                  await actions.onLinkParticipantToPerson(participant.id, personId)
                } else {
                  const created = await actions.onCreateParticipant({
                    kind: 'PERSON_LINKED',
                    displayLabel: personsById.get(personId)?.displayName ?? 'Person',
                    personId
                  })
                  if (created) {
                    await actions.onAssignTurn({
                      turnId: selectedTurn.id,
                      participantId: created.id
                    })
                  }
                }
                return
              }

              const clusterId = selectedCluster?.id ?? null
              if (!clusterId) return
              const effective = resolveClusterAssignment(assignments, clusterId)
              const participant = effective
                ? (participantsById.get(effective.serviceParticipantId) ?? null)
                : null
              if (participant) {
                await actions.onLinkParticipantToPerson(participant.id, personId)
              } else {
                const created = await actions.onCreateParticipant({
                  kind: 'PERSON_LINKED',
                  displayLabel: personsById.get(personId)?.displayName ?? 'Person',
                  personId
                })
                if (created) {
                  await actions.onAssignCluster({
                    clusterId,
                    participantId: created.id
                  })
                }
              }
            }}
          />

          <SpeakerStaleWarning preview={stalePreview} onDismiss={actions.onClearStalePreview} />
        </>
      ) : null}
    </section>
  )
}
