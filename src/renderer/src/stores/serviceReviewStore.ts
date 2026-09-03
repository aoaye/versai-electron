/**
 * Service Review workspace state (VRS-226).
 * Loads domain IPC for a completed/interrupted run; never mutates Preview/Live.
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
  type AnalysisDomain,
  type DownstreamStalePreview
} from '../../../shared/serviceUnderstanding/review/previewDownstreamStale'

const BOUNDED_PAGE = 200

export type ReviewSelectionSource =
  | 'timeline'
  | 'alignment'
  | 'topic'
  | 'fact'
  | 'note'
  | 'transcript'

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
      lastError: null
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
    set({ loading: true, lastError: null, selectedRunId: runId, selection: null })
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
  }
}))
