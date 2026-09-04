/**
 * Service Review workspace state (VRS-226 / VRS-278).
 * Loads domain IPC for a completed/interrupted run; never mutates Preview/Live.
 * Speaker layer (VRS-278) is additive: turns, clusters, assignments,
 * suggestions, and person directory are loaded via one identity round-trip.
 */

import { create } from 'zustand'
import type { ServiceRun } from '../../../shared/serviceEvents'
import type { ServiceTimelineSegment } from '../../../shared/serviceUnderstanding/timeline/types'
import type { AlignmentPair } from '../../../shared/serviceUnderstanding/planActual/types'
import type { TopicOccurrence } from '../../../shared/serviceUnderstanding/topic/types'
import type { FactOccurrence } from '../../../shared/serviceUnderstanding/facts/types'
import type { NoteVersion, NoteSection } from '../../../shared/serviceUnderstanding/notes/types'
import type { TranscriptSegment, TranscriptSession } from '../../../shared/serviceTranscript'
import type { TranscriptRetentionMode } from '../../../shared/serviceTranscript'
import {
  previewDownstreamStale,
  previewSpeakerDownstreamStale,
  type AnalysisDomain,
  type DownstreamStalePreview,
  type SpeakerStalePreview
} from '../../../shared/serviceUnderstanding/review/previewDownstreamStale'
import type {
  DiarizationRun,
  DiarizationRunSummary,
  SpeakerCluster,
  SpeakerTurn
} from '../../../shared/speakerDiarization'
import type {
  Person,
  ServiceParticipant,
  SpeakerAssignment,
  SpeakerSuggestion,
  SuggestionRejectReason
} from '../../../shared/speakerIdentity'

const BOUNDED_PAGE = 200

export type ReviewSelectionSource =
  | 'timeline'
  | 'alignment'
  | 'topic'
  | 'fact'
  | 'note'
  | 'transcript'
  | 'speaker_turn'
  | 'speaker_cluster'

/** Selection metadata for the Speakers panel (used by `speakerSelection`). */
export interface SpeakerSelection {
  kind: 'turn' | 'cluster'
  id: string
}

/**
 * Local undo stack entry for the speaker layer. Undo replays a superseded
 * assignment forward via `correctAssignment` — mirrors the repository's
 * append-only history so citations from older versions still resolve.
 */
export interface SpeakerUndoEntry {
  action: 'assign_cluster' | 'assign_turn' | 'accept_suggestion' | 'correct_assignment'
  assignmentId: string
  /** Reason surfaced to the stale preview. */
  staleReason:
    | 'assignment_added'
    | 'assignment_corrected'
    | 'suggestion_accepted'
    | 'turn_reassigned'
}

export interface ReviewSelection {
  source: ReviewSelectionSource
  id: string
  label: string
  evidenceIds: string[]
  provenance: Record<string, string>
  startServiceUs?: number | null
  endServiceUs?: number | null
}

export interface ServiceReviewRunMeta {
  id: string
  title: string
  status: ServiceRun['status']
  startedAt: Date
  endedAt: Date | null
}

export interface ServiceReviewState {
  selectedRunId: string | null
  /** Last ended/interrupted run retained for Review entry after openRun clears. */
  lastReviewableRun: ServiceReviewRunMeta | null
  loading: boolean
  busy: boolean
  cancelling: boolean
  lastError: string | null
  retentionMode: TranscriptRetentionMode
  timelineSegments: ServiceTimelineSegment[]
  alignmentPairs: AlignmentPair[]
  topicOccurrences: TopicOccurrence[]
  factOccurrences: FactOccurrence[]
  noteCurrent: NoteVersion | null
  noteAccepted: NoteVersion | null
  transcriptSession: TranscriptSession | null
  transcriptSegments: TranscriptSegment[]
  selection: ReviewSelection | null
  stalePreview: DownstreamStalePreview | null
  pendingRerunScope: AnalysisDomain | null

  /* -------- Speaker layer (VRS-278) -------- */
  diarizationRun: DiarizationRun | null
  diarizationSummary: DiarizationRunSummary | null
  speakerClusters: SpeakerCluster[]
  speakerTurns: SpeakerTurn[]
  participants: ServiceParticipant[]
  assignments: SpeakerAssignment[]
  suggestions: SpeakerSuggestion[]
  persons: Person[]
  speakerPlaybackUri: string | null
  speakerSelection: SpeakerSelection | null
  speakerUndoStack: SpeakerUndoEntry[]
  speakerBusy: boolean
  speakerError: string | null
  speakerStalePreview: SpeakerStalePreview | null

  rememberReviewableRun: (run: ServiceRun | null) => void
  clearReviewableRun: (runId?: string | null) => void
  setSelectedRunId: (runId: string | null) => void
  setRetentionMode: (mode: TranscriptRetentionMode) => void
  selectClaim: (selection: ReviewSelection | null) => void
  clearSelection: () => void
  loadRun: (runId: string) => Promise<void>
  previewRerun: (scope: AnalysisDomain) => DownstreamStalePreview
  clearStalePreview: () => void
  executeRerun: (
    scope: AnalysisDomain,
    options?: { explicitNoteRegen?: boolean }
  ) => Promise<boolean>
  cancelBusy: () => Promise<void>
  confirmFact: (occurrenceId: string) => Promise<boolean>
  dismissFact: (occurrenceId: string) => Promise<boolean>
  acceptNotes: () => Promise<boolean>
  exportNotesMarkdown: () => Promise<string | null>
  exportNotesJson: () => Promise<string | null>
  deleteTranscriptAndDerived: () => Promise<boolean>

  /* -------- Speaker actions (VRS-278) -------- */
  loadSpeakerLayer: (runId: string) => Promise<void>
  selectSpeaker: (selection: SpeakerSelection | null) => void
  assignCluster: (input: {
    clusterId: string
    participantId: string
    reviewerNoteExcerpt?: string | null
  }) => Promise<boolean>
  assignTurn: (input: {
    turnId: string
    participantId: string
    reviewerNoteExcerpt?: string | null
  }) => Promise<boolean>
  acceptSpeakerSuggestion: (input: {
    suggestionId: string
    participantId: string
  }) => Promise<boolean>
  rejectSpeakerSuggestion: (
    suggestionId: string,
    reason: SuggestionRejectReason
  ) => Promise<boolean>
  bulkAcceptSpeakerSuggestions: (
    entries: Array<{ suggestionId: string; participantId: string }>
  ) => Promise<boolean>
  splitSpeakerTurn: (input: { turnId: string; boundaryServiceUs: number }) => Promise<boolean>
  mergeSpeakerTurns: (turnIds: string[]) => Promise<boolean>
  relabelSpeakerCluster: (clusterId: string, label: string) => Promise<boolean>
  correctSpeakerBoundary: (input: {
    turnId: string
    startServiceUs?: number
    endServiceUs?: number
  }) => Promise<boolean>
  createParticipant: (input: {
    kind: 'ANONYMOUS' | 'PERSON_LINKED'
    displayLabel: string
    personId?: string | null
  }) => Promise<ServiceParticipant | null>
  createSpeakerPerson: (input: { displayName: string }) => Promise<Person | null>
  linkParticipantToPerson: (participantId: string, personId: string | null) => Promise<boolean>
  undoSpeakerEdit: () => Promise<boolean>
  clearSpeakerStalePreview: () => void
  clearSpeakerError: () => void
}

function reviveRunMeta(run: ServiceRun): ServiceReviewRunMeta {
  return {
    id: run.id,
    title: run.title,
    status: run.status,
    startedAt: new Date(run.startedAt),
    endedAt: run.endedAt ? new Date(run.endedAt) : null
  }
}

function hasManualLocked(sections: NoteSection[] | undefined): boolean {
  if (!sections) return false
  return sections.some((s) => s.blocks.some((b) => b.kind === 'manual_locked'))
}

async function listAllBounded<T>(
  fetchPage: (afterSequence?: number) => Promise<T[]>,
  getCursor: (item: T, loadedCount: number) => number | undefined
): Promise<T[]> {
  const out: T[] = []
  let after: number | undefined
  for (let guard = 0; guard < 50; guard += 1) {
    const page = await fetchPage(after)
    if (page.length === 0) break
    out.push(...page)
    if (page.length < BOUNDED_PAGE) break
    const cursor = getCursor(page[page.length - 1]!, out.length)
    if (cursor === undefined) break
    after = cursor
  }
  return out
}

function sequenceCursor<T extends { sequence?: number }>(item: T, loadedCount: number): number {
  return typeof item.sequence === 'number' ? item.sequence : loadedCount
}

export const useServiceReviewStore = create<ServiceReviewState>((set, get) => ({
  selectedRunId: null,
  lastReviewableRun: null,
  loading: false,
  busy: false,
  cancelling: false,
  lastError: null,
  retentionMode: 'OFF',
  timelineSegments: [],
  alignmentPairs: [],
  topicOccurrences: [],
  factOccurrences: [],
  noteCurrent: null,
  noteAccepted: null,
  transcriptSession: null,
  transcriptSegments: [],
  selection: null,
  stalePreview: null,
  pendingRerunScope: null,
  diarizationRun: null,
  diarizationSummary: null,
  speakerClusters: [],
  speakerTurns: [],
  participants: [],
  assignments: [],
  suggestions: [],
  persons: [],
  speakerPlaybackUri: null,
  speakerSelection: null,
  speakerUndoStack: [],
  speakerBusy: false,
  speakerError: null,
  speakerStalePreview: null,

  rememberReviewableRun: (run) => {
    if (!run) return
    if (run.status !== 'ENDED' && run.status !== 'INTERRUPTED') return
    set({ lastReviewableRun: reviveRunMeta(run), selectedRunId: run.id })
  },

  clearReviewableRun: (runId) => {
    const state = get()
    const matches =
      runId == null || state.lastReviewableRun?.id === runId || state.selectedRunId === runId
    if (!matches) return
    set({
      lastReviewableRun:
        runId == null || state.lastReviewableRun?.id === runId ? null : state.lastReviewableRun,
      selectedRunId: runId == null || state.selectedRunId === runId ? null : state.selectedRunId,
      timelineSegments: [],
      alignmentPairs: [],
      topicOccurrences: [],
      factOccurrences: [],
      noteCurrent: null,
      noteAccepted: null,
      transcriptSession: null,
      transcriptSegments: [],
      selection: null,
      stalePreview: null,
      pendingRerunScope: null,
      lastError: null,
      diarizationRun: null,
      diarizationSummary: null,
      speakerClusters: [],
      speakerTurns: [],
      participants: [],
      assignments: [],
      suggestions: [],
      persons: [],
      speakerPlaybackUri: null,
      speakerSelection: null,
      speakerUndoStack: [],
      speakerError: null,
      speakerStalePreview: null
    })
  },

  setSelectedRunId: (selectedRunId) => set({ selectedRunId }),

  setRetentionMode: (retentionMode) => set({ retentionMode }),

  selectClaim: (selection) => set({ selection }),

  clearSelection: () => set({ selection: null }),

  clearStalePreview: () => set({ stalePreview: null, pendingRerunScope: null }),

  previewRerun: (scope) => {
    const state = get()
    const preview = previewDownstreamStale(scope, {
      hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
      hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
    })
    set({ stalePreview: preview, pendingRerunScope: scope })
    return preview
  },

  loadRun: async (runId) => {
    set({
      loading: true,
      lastError: null,
      selectedRunId: runId,
      selection: null,
      // Reset speaker UI state when switching runs so undo cannot target
      // assignments from a previous service.
      speakerUndoStack: [],
      speakerSelection: null,
      speakerStalePreview: null,
      speakerError: null
    })
    try {
      const timelineApi = window.api?.serviceTimeline
      const alignmentApi = window.api?.servicePlanAlignment
      const topicApi = window.api?.serviceTopicDetection
      const factsApi = window.api?.serviceFacts
      const notesApi = window.api?.serviceNotes
      const transcriptApi = window.api?.serviceTranscript

      const [timelineRes, noteCurrentRes, noteAcceptedRes, transcriptSessionRes] =
        await Promise.all([
          timelineApi?.getCurrent(runId),
          notesApi?.getCurrent(runId),
          notesApi?.getAccepted(runId),
          transcriptApi?.getSessionForRun(runId)
        ])

      let timelineSegments: ServiceTimelineSegment[] = []
      if (timelineRes?.success && timelineRes.data) {
        timelineSegments = await listAllBounded(
          async (afterSequence) => {
            const res = await timelineApi!.listSegments(timelineRes.data!.id, {
              afterSequence,
              limit: BOUNDED_PAGE
            })
            return res.success && res.data ? res.data : []
          },
          (_item, loadedCount) => loadedCount
        )
      }

      let alignmentPairs: AlignmentPair[] = []
      const alignmentRes = await alignmentApi?.getCurrent(runId)
      if (alignmentRes?.success && alignmentRes.data) {
        alignmentPairs = await listAllBounded(async (afterSequence) => {
          const res = await alignmentApi!.listPairs(alignmentRes.data!.id, {
            afterSequence,
            limit: BOUNDED_PAGE
          })
          return res.success && res.data ? res.data : []
        }, sequenceCursor)
      }

      let topicOccurrences: TopicOccurrence[] = []
      const topicRes = await topicApi?.getCurrent(runId)
      if (topicRes?.success && topicRes.data) {
        topicOccurrences = await listAllBounded(async (afterSequence) => {
          const res = await topicApi!.listOccurrences(topicRes.data!.id, {
            afterSequence,
            limit: BOUNDED_PAGE
          })
          return res.success && res.data ? res.data : []
        }, sequenceCursor)
      }

      let factOccurrences: FactOccurrence[] = []
      const factsRes = await factsApi?.getCurrent(runId)
      if (factsRes?.success && factsRes.data) {
        factOccurrences = await listAllBounded(async (afterSequence) => {
          const res = await factsApi!.listOccurrences(factsRes.data!.id, {
            afterSequence,
            limit: BOUNDED_PAGE
          })
          return res.success && res.data ? res.data : []
        }, sequenceCursor)
      }

      const transcriptSession =
        transcriptSessionRes?.success && transcriptSessionRes.data
          ? transcriptSessionRes.data
          : null
      let transcriptSegments: TranscriptSegment[] = []
      if (transcriptSession) {
        transcriptSegments = await listAllBounded(async (afterSequence) => {
          const res = await transcriptApi!.listSegments(transcriptSession.id, {
            afterSequence,
            limit: BOUNDED_PAGE
          })
          return res.success && res.data ? res.data : []
        }, sequenceCursor)
      }

      set({
        loading: false,
        timelineSegments,
        alignmentPairs,
        topicOccurrences,
        factOccurrences,
        noteCurrent: noteCurrentRes?.success ? (noteCurrentRes.data ?? null) : null,
        noteAccepted: noteAcceptedRes?.success ? (noteAcceptedRes.data ?? null) : null,
        transcriptSession,
        transcriptSegments,
        lastError: null
      })

      // Speaker layer (VRS-278) — additive load; never overrides Review data on failure.
      await get().loadSpeakerLayer(runId)
    } catch (err) {
      set({
        loading: false,
        lastError: err instanceof Error ? err.message : 'Failed to load service review'
      })
    }
  },

  executeRerun: async (scope, options = {}) => {
    const runId = get().selectedRunId
    if (!runId) return false
    if (get().busy) return false
    const preview =
      get().stalePreview?.scope === scope ? get().stalePreview! : get().previewRerun(scope)

    if (preview.requireExplicitNoteRegen && !options.explicitNoteRegen && scope !== 'notes') {
      // Upstream only — notes preserved (AC: never silently replace accepted/manual).
    }
    if (scope === 'notes' && preview.requireExplicitNoteRegen && !options.explicitNoteRegen) {
      // Still allow explicit notes regen when caller passes the flag.
    }

    set({ busy: true, cancelling: false, lastError: null, pendingRerunScope: scope })
    try {
      let ok = false
      if (scope === 'timeline') {
        const res = await window.api.serviceTimeline.regenerate(runId)
        ok = Boolean(res.success)
        if (!ok) set({ lastError: res.error?.message ?? 'Timeline regenerate failed' })
      } else if (scope === 'planAlignment') {
        const res = await window.api.servicePlanAlignment.regenerate(runId)
        ok = Boolean(res.success)
        if (!ok) set({ lastError: res.error?.message ?? 'Plan alignment regenerate failed' })
      } else if (scope === 'topics') {
        const res = await window.api.serviceTopicDetection.regenerate(runId)
        ok = Boolean(res.success)
        if (!ok) set({ lastError: res.error?.message ?? 'Topic regenerate failed' })
      } else if (scope === 'facts') {
        const res = await window.api.serviceFacts.regenerate(runId)
        ok = Boolean(res.success)
        if (!ok) set({ lastError: res.error?.message ?? 'Facts regenerate failed' })
      } else if (scope === 'notes') {
        if (preview.requireExplicitNoteRegen && !options.explicitNoteRegen) {
          set({
            lastError:
              'Accepted or manual note content is preserved. Confirm explicit note regeneration to continue.'
          })
          return false
        }
        const sectionIds = get().noteCurrent?.document.sections.map((s) => s.id) ?? []
        const res = await window.api.serviceNotes.regenerateSection(runId, sectionIds)
        ok = Boolean(res.success)
        if (!ok) set({ lastError: res.error?.message ?? 'Notes regenerate failed' })
      }

      set({ stalePreview: null, pendingRerunScope: null })
      if (ok) await get().loadRun(runId)
      return ok
    } catch (err) {
      set({
        lastError: err instanceof Error ? err.message : 'Regenerate failed'
      })
      return false
    } finally {
      // busy lifecycle owned here — cancelBusy must not clear busy early
      set({ busy: false, cancelling: false })
    }
  },

  cancelBusy: async () => {
    const runId = get().selectedRunId
    if (!runId || !get().busy) return
    set({ cancelling: true })
    try {
      await Promise.allSettled([
        window.api.serviceTopicDetection.cancel(runId),
        window.api.serviceFacts.cancel(runId),
        window.api.serviceNotes.cancel(runId)
      ])
    } catch {
      // best-effort cancel
    }
    // Do not set busy:false — executeRerun's finally clears busy when in-flight work settles.
  },

  confirmFact: async (occurrenceId) => {
    const runId = get().selectedRunId
    if (!runId) return false
    const res = await window.api.serviceFacts.appendOverride({
      serviceRunId: runId,
      kind: 'confirm',
      targetOccurrenceIds: [occurrenceId]
    })
    if (!res.success) {
      set({ lastError: res.error?.message ?? 'Confirm failed' })
      return false
    }
    await get().loadRun(runId)
    return true
  },

  dismissFact: async (occurrenceId) => {
    const runId = get().selectedRunId
    if (!runId) return false
    const res = await window.api.serviceFacts.appendOverride({
      serviceRunId: runId,
      kind: 'dismiss',
      targetOccurrenceIds: [occurrenceId]
    })
    if (!res.success) {
      set({ lastError: res.error?.message ?? 'Dismiss failed' })
      return false
    }
    await get().loadRun(runId)
    return true
  },

  acceptNotes: async () => {
    const runId = get().selectedRunId
    if (!runId) return false
    const res = await window.api.serviceNotes.accept(runId)
    if (!res.success) {
      set({ lastError: res.error?.message ?? 'Accept notes failed' })
      return false
    }
    await get().loadRun(runId)
    return true
  },

  exportNotesMarkdown: async () => {
    const runId = get().selectedRunId
    if (!runId) return null
    if (!get().noteCurrent && !get().noteAccepted) {
      set({ lastError: 'No notes to export (transcript/derived data may have been deleted).' })
      return null
    }
    const res = await window.api.serviceNotes.exportMarkdown(runId)
    if (!res.success || typeof res.data !== 'string') {
      set({ lastError: res.error?.message ?? 'Export failed' })
      return null
    }
    return res.data
  },

  exportNotesJson: async () => {
    const runId = get().selectedRunId
    if (!runId) return null
    if (!get().noteCurrent && !get().noteAccepted) {
      set({ lastError: 'No notes to export (transcript/derived data may have been deleted).' })
      return null
    }
    const res = await window.api.serviceNotes.exportJson(runId)
    if (!res.success || typeof res.data !== 'string') {
      set({ lastError: res.error?.message ?? 'Export failed' })
      return null
    }
    return res.data
  },

  deleteTranscriptAndDerived: async () => {
    const runId = get().selectedRunId
    if (!runId) return false
    const res = await window.api.serviceTranscript.deleteForRun(runId)
    if (!res.success) {
      set({ lastError: res.error?.message ?? 'Delete failed' })
      return false
    }
    await get().loadRun(runId)
    return true
  },

  /* ---------------- Speaker layer (VRS-278) ---------------- */

  loadSpeakerLayer: async (runId: string) => {
    const identityApi = window.api?.speakerIdentity
    if (!identityApi) return
    try {
      const res = await identityApi.getReviewBundle(runId)
      // Ignore stale responses after the operator switched runs.
      if (get().selectedRunId !== runId) return
      if (!res.success || !res.data) {
        set({
          diarizationRun: null,
          diarizationSummary: null,
          speakerClusters: [],
          speakerTurns: [],
          participants: [],
          assignments: [],
          suggestions: [],
          persons: [],
          speakerPlaybackUri: null,
          speakerSelection: null,
          speakerUndoStack: [],
          speakerError: null
        })
        return
      }
      const bundle = res.data
      set({
        diarizationRun: bundle.diarizationRun,
        diarizationSummary: bundle.diarizationSummary,
        speakerClusters: bundle.clusters,
        speakerTurns: bundle.turns,
        participants: bundle.participants,
        assignments: bundle.assignments,
        suggestions: bundle.suggestions,
        persons: bundle.persons,
        speakerPlaybackUri: bundle.playbackUri,
        speakerUndoStack: [],
        speakerSelection: null,
        speakerError: null
      })
    } catch (err) {
      if (get().selectedRunId !== runId) return
      set({
        speakerError: err instanceof Error ? err.message : 'Failed to load speaker review bundle'
      })
    }
  },

  selectSpeaker: (selection) => {
    if (!selection) {
      set({ speakerSelection: null })
      return
    }
    const state = get()
    if (selection.kind === 'turn') {
      const turn = state.speakerTurns.find((t) => t.id === selection.id)
      if (!turn) {
        set({ speakerSelection: selection })
        return
      }
      const cluster = turn.speakerClusterId
        ? (state.speakerClusters.find((c) => c.id === turn.speakerClusterId) ?? null)
        : null
      const provenance: Record<string, string> = {
        source: turn.source,
        confidence: turn.confidence == null ? 'unknown' : String(turn.confidence)
      }
      if (turn.overlap) provenance.overlap = 'true'
      if (turn.stale) provenance.stale = 'true'
      if (cluster) provenance.clusterLabel = cluster.label
      set({
        speakerSelection: selection,
        selection: {
          source: 'speaker_turn',
          id: turn.id,
          label: cluster?.label ?? 'Speaker turn',
          evidenceIds: [...turn.transcriptSegmentIds],
          provenance,
          startServiceUs: turn.startServiceUs,
          endServiceUs: turn.endServiceUs
        }
      })
      return
    }

    const cluster = state.speakerClusters.find((c) => c.id === selection.id) ?? null
    const clusterTurns = state.speakerTurns.filter(
      (t) => t.speakerClusterId === selection.id && !t.stale
    )
    const evidenceIds = [...new Set(clusterTurns.flatMap((t) => t.transcriptSegmentIds))]
    set({
      speakerSelection: selection,
      selection: {
        source: 'speaker_cluster',
        id: selection.id,
        label: cluster?.label ?? 'Speaker cluster',
        evidenceIds,
        provenance: {
          anonymous: cluster?.anonymous ? 'true' : 'false',
          turnCount: String(clusterTurns.length)
        },
        startServiceUs: clusterTurns[0]?.startServiceUs ?? null,
        endServiceUs: clusterTurns[clusterTurns.length - 1]?.endServiceUs ?? null
      }
    })
  },

  assignCluster: async ({ clusterId, participantId, reviewerNoteExcerpt = null }) => {
    const runId = get().selectedRunId
    const run = get().diarizationRun
    if (!runId || !run) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.appendAssignment({
        serviceRunId: runId,
        diarizationRunId: run.id,
        serviceParticipantId: participantId,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        speakerTurnId: null,
        reviewerNoteExcerpt
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Assign cluster failed' })
        return false
      }
      const undo: SpeakerUndoEntry = {
        action: 'assign_cluster',
        assignmentId: res.data.id,
        staleReason: 'assignment_added'
      }
      set((state) => ({
        assignments: [...state.assignments, res.data!],
        speakerUndoStack: [...state.speakerUndoStack, undo],
        speakerStalePreview: previewSpeakerDownstreamStale('assignment_added', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  assignTurn: async ({ turnId, participantId, reviewerNoteExcerpt = null }) => {
    const runId = get().selectedRunId
    const run = get().diarizationRun
    if (!runId || !run) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.appendAssignment({
        serviceRunId: runId,
        diarizationRunId: run.id,
        serviceParticipantId: participantId,
        scope: 'TURN',
        speakerClusterId: null,
        speakerTurnId: turnId,
        reviewerNoteExcerpt
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Assign turn failed' })
        return false
      }
      const undo: SpeakerUndoEntry = {
        action: 'assign_turn',
        assignmentId: res.data.id,
        staleReason: 'assignment_added'
      }
      set((state) => ({
        assignments: [...state.assignments, res.data!],
        speakerUndoStack: [...state.speakerUndoStack, undo],
        speakerStalePreview: previewSpeakerDownstreamStale('assignment_added', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  acceptSpeakerSuggestion: async ({ suggestionId, participantId }) => {
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.acceptSuggestion({
        suggestionId,
        serviceParticipantId: participantId,
        reviewerNoteExcerpt: null
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Accept suggestion failed' })
        return false
      }
      const { suggestion, assignment } = res.data
      set((state) => ({
        assignments: [...state.assignments, assignment],
        suggestions: state.suggestions.map((s) => (s.id === suggestion.id ? suggestion : s)),
        speakerUndoStack: [
          ...state.speakerUndoStack,
          {
            action: 'accept_suggestion',
            assignmentId: assignment.id,
            staleReason: 'suggestion_accepted'
          }
        ],
        speakerStalePreview: previewSpeakerDownstreamStale('suggestion_accepted', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  rejectSpeakerSuggestion: async (suggestionId, reason) => {
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.rejectSuggestion(suggestionId, reason)
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Reject suggestion failed' })
        return false
      }
      const rejected = res.data
      set((state) => ({
        suggestions: state.suggestions.map((s) => (s.id === rejected.id ? rejected : s))
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  bulkAcceptSpeakerSuggestions: async (entries) => {
    if (entries.length === 0) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.bulkAcceptSuggestions({
        entries: entries.map((e) => ({
          suggestionId: e.suggestionId,
          serviceParticipantId: e.participantId,
          reviewerNoteExcerpt: null
        }))
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Bulk accept failed' })
        return false
      }
      const accepted = res.data
      set((state) => ({
        assignments: [...state.assignments, ...accepted.map((a) => a.assignment)],
        suggestions: state.suggestions.map((s) => {
          const match = accepted.find((a) => a.suggestion.id === s.id)
          return match ? match.suggestion : s
        }),
        speakerUndoStack: [
          ...state.speakerUndoStack,
          ...accepted.map((a) => ({
            action: 'accept_suggestion' as const,
            assignmentId: a.assignment.id,
            staleReason: 'suggestion_accepted' as const
          }))
        ],
        speakerStalePreview: previewSpeakerDownstreamStale('suggestion_accepted', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  splitSpeakerTurn: async ({ turnId, boundaryServiceUs }) => {
    const runId = get().selectedRunId
    if (!runId) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerDiarization.splitTurn({
        turnId,
        boundaryServiceUs
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Split turn failed' })
        return false
      }
      set((state) => ({
        speakerStalePreview: previewSpeakerDownstreamStale('turn_split', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      await get().loadSpeakerLayer(runId)
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  mergeSpeakerTurns: async (turnIds) => {
    const runId = get().selectedRunId
    if (!runId || turnIds.length < 2) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerDiarization.mergeTurns({ turnIds })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Merge turns failed' })
        return false
      }
      set((state) => ({
        speakerStalePreview: previewSpeakerDownstreamStale('turn_merged', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      await get().loadSpeakerLayer(runId)
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  relabelSpeakerCluster: async (clusterId, label) => {
    const runId = get().selectedRunId
    if (!runId) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerDiarization.relabelCluster({ clusterId, label })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Relabel cluster failed' })
        return false
      }
      const relabelled = res.data
      set((state) => ({
        speakerClusters: state.speakerClusters.map((c) =>
          c.id === relabelled.id ? relabelled : c
        ),
        speakerStalePreview: previewSpeakerDownstreamStale('cluster_relabelled', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  correctSpeakerBoundary: async (input) => {
    const runId = get().selectedRunId
    if (!runId) return false
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerDiarization.correctBoundary({
        turnId: input.turnId,
        startServiceUs: input.startServiceUs,
        endServiceUs: input.endServiceUs
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Boundary correction failed' })
        return false
      }
      set((state) => ({
        speakerStalePreview: previewSpeakerDownstreamStale('turn_boundary_corrected', {
          hasAcceptedNotes: Boolean(state.noteAccepted) || state.noteCurrent?.status === 'ACCEPTED',
          hasManualLockedBlocks: hasManualLocked(state.noteCurrent?.document.sections)
        })
      }))
      await get().loadSpeakerLayer(runId)
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  createParticipant: async (input) => {
    const runId = get().selectedRunId
    if (!runId) return null
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.createParticipant({
        serviceRunId: runId,
        kind: input.kind,
        personId: input.personId ?? null,
        displayLabel: input.displayLabel
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Create participant failed' })
        return null
      }
      const participant = res.data
      set((state) => ({ participants: [...state.participants, participant] }))
      return participant
    } finally {
      set({ speakerBusy: false })
    }
  },

  createSpeakerPerson: async (input) => {
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.createPerson({
        displayName: input.displayName
      })
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Create person failed' })
        return null
      }
      const person = res.data
      set((state) => ({ persons: [...state.persons, person] }))
      return person
    } finally {
      set({ speakerBusy: false })
    }
  },

  linkParticipantToPerson: async (participantId, personId) => {
    set({ speakerBusy: true, speakerError: null })
    try {
      const res = await window.api.speakerIdentity.linkParticipantToPerson(participantId, personId)
      if (!res.success || !res.data) {
        set({ speakerError: res.error?.message ?? 'Link participant failed' })
        return false
      }
      const updated = res.data
      set((state) => ({
        participants: state.participants.map((p) => (p.id === updated.id ? updated : p))
      }))
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  undoSpeakerEdit: async () => {
    const state = get()
    const last = state.speakerUndoStack[state.speakerUndoStack.length - 1]
    if (!last) return false
    // Prior assignment for this scope is the row immediately before the tip in
    // the assignments list — we walk the history for the same
    // cluster/turn/participant scope from the store copy.
    const target = state.assignments.find((a) => a.id === last.assignmentId)
    if (!target) return false
    // Find the immediate predecessor with the same scope+cluster/turn key.
    const predecessor = [...state.assignments]
      .filter((a) => a.id !== target.id)
      .filter((a) => {
        if (target.scope === 'CLUSTER') return a.speakerClusterId === target.speakerClusterId
        return a.speakerTurnId === target.speakerTurnId
      })
      .reverse()
      .find((a) => a.createdAt <= target.createdAt)

    set({ speakerBusy: true, speakerError: null })
    try {
      if (predecessor) {
        const res = await window.api.speakerIdentity.correctAssignment({
          supersedesAssignmentId: target.id,
          serviceParticipantId: predecessor.serviceParticipantId
        })
        if (!res.success || !res.data) {
          set({ speakerError: res.error?.message ?? 'Undo failed' })
          return false
        }
        set((prev) => ({
          assignments: [...prev.assignments, res.data!],
          speakerUndoStack: prev.speakerUndoStack.slice(0, -1),
          speakerStalePreview: previewSpeakerDownstreamStale('assignment_corrected', {
            hasAcceptedNotes: Boolean(prev.noteAccepted) || prev.noteCurrent?.status === 'ACCEPTED',
            hasManualLockedBlocks: hasManualLocked(prev.noteCurrent?.document.sections)
          })
        }))
      } else {
        // No prior assignment — pop the undo entry silently. Correction chain
        // has nothing to point at (would violate the FK), so we can't undo the
        // very first assignment through supersession; reviewer must edit
        // directly. Surface a friendly message.
        set((prev) => ({
          speakerError:
            'No prior assignment to revert to — edit the assignment directly to change it.',
          speakerUndoStack: prev.speakerUndoStack.slice(0, -1)
        }))
        return false
      }
      return true
    } finally {
      set({ speakerBusy: false })
    }
  },

  clearSpeakerStalePreview: () => set({ speakerStalePreview: null }),
  clearSpeakerError: () => set({ speakerError: null })
}))
