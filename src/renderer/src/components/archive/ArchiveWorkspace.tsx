import { canExportReview } from '../../../../shared/serviceArchive/types'
import type { ReviewClusterIdentityInput } from '../../../../shared/speakerIdentity'
import { useElementWidth } from '../../hooks/useElementWidth'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Funnel } from '@phosphor-icons/react'
import { operatorCommandBus } from '../../commands/operatorCommandBus'
import type { SettingsSectionId } from '../settings/settingsSearch'
import { useArchiveStore } from '../../stores/archiveStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button, SearchInput, SegmentedControl, useToast } from '../ui'
import { useArchiveMatchJump } from './useArchiveMatchJump'
import { useArchiveSidebarSearch } from './useArchiveSidebarSearch'
import { ArchiveServiceList } from './ArchiveServiceList'
import { ArchiveConfirmDialog } from './ArchiveConfirmDialog'
import { createReviewClock } from '../../../../shared/serviceReview/dualClock'
import { formatMarkersCsv, formatMarkersEdl } from '../../../../shared/serviceReview/nleMarkers'
import { ManagePeopleDialog } from '../serviceReview/ManagePeopleDialog'
import { reviewMarkersForExport } from '../../../../shared/serviceReview/reviewExports'
import { ServiceHeaderBar, type ReviewExport } from './ServiceHeaderBar'
import { ServiceAudioPlayer } from './ServiceAudioPlayer'
import { useDetectSpeakers } from './useDetectSpeakers'
import { SpeakerDetectionPrompt } from '../serviceReview/SpeakerDetectionPrompt'
import { SyncedTranscriptPane } from './SyncedTranscriptPane'
import { ServiceInspectorPane } from './ServiceInspectorPane'
import { LearnedPatternsDrawer } from './LearnedPatternsDrawer'
import { useArchiveDetailData } from './useArchiveDetailData'
import { ARCHIVE_SOURCE_KEY_LABEL, archiveServiceTitle, formatArchiveDate } from './labels'
import { resolveAudioSeekSeconds } from '../../../../shared/serviceClockMapping'
import {
  buildLiveLogItems,
  collapseConsecutiveVerses
} from '../../../../shared/serviceReview/liveLog'
import {
  formatRawTranscriptJson,
  formatRawTranscriptMarkdown,
  formatServiceRecap,
  formatSongReportCsv
} from '../../../../shared/serviceReview/recapAndExports'
import {
  isSlmOrManualNoteVersion,
  normalizeServiceTags,
  SLM_REVIEW_SECTION_ID,
  type SlmServiceReviewOutput
} from '../../../../shared/serviceReview/slmReview'
import { appendHotwordCorrection } from '../../../../shared/serviceReview/wordCorrection'
import { copyPlainText } from '../../studio'
import type { ServiceEvent } from '../../../../shared/serviceEvents'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'
import type { TranscriptSegment } from '../../../../shared/serviceTranscript'
import type { TranscribeRecordingProgress } from '../../../../shared/serviceRecording'
import {
  isIndividualVoice,
  buildSpeakerDisplay,
  segmentSpeakerLabel
} from '../serviceReview/speakerDisplay'

export interface ArchiveWorkspaceProps {
  /** Legacy optional prop retained for API compatibility. */
  reviewTools?: React.ReactNode
  onClose?: () => void
  onOpenSettings?: (section: SettingsSectionId) => void
}

function downloadFile(filename: string, content: BlobPart, mime = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function extractNoteSummaryText(
  sections: readonly import('../../../../shared/serviceUnderstanding/notes/types').NoteSection[]
): string {
  const lines: string[] = []
  for (const section of sections) {
    if (section.title) lines.push(section.title)
    for (const block of section.blocks ?? []) {
      if (block.kind === 'claim' && block.claim.text) lines.push(`• ${block.claim.text}`)
      else if (block.kind === 'manual_locked' && block.manual.text) lines.push(block.manual.text)
      else if (block.kind === 'exact_quote' && block.exactQuote.quoteText)
        lines.push(`> ${block.exactQuote.quoteText}`)
    }
  }
  return lines.join('\n')
}

/**
 * Unified 3-zone Service Review workspace (VRS-423).
 * Left: collapsible Past Services sidebar.
 * Center: selected service header + synced transcript + pinned custom audio player.
 * Right: collapsible inspector (Live Log, Summary, Markers).
 *
 * Strictly inspection-only: never imports or mutates Live/Preview stores.
 */
export function ArchiveWorkspace({ onOpenSettings }: ArchiveWorkspaceProps): React.ReactElement {
  const { toast } = useToast()

  const services = useArchiveStore((s) => s.services)
  const servicesLoading = useArchiveStore((s) => s.servicesLoading)
  const servicesError = useArchiveStore((s) => s.servicesError)
  const selectedServiceRunId = useArchiveStore((s) => s.selectedServiceRunId)
  const pendingConfirmation = useArchiveStore((s) => s.pendingConfirmation)
  const actionNotice = useArchiveStore((s) => s.actionNotice)

  const [managePeople, setManagePeople] = useState(false)
  const refreshBrowse = useArchiveStore((s) => s.refreshBrowse)
  const selectService = useArchiveStore((s) => s.selectService)
  const setSearchText = useArchiveStore((s) => s.setSearchText)
  const clearSearch = useArchiveStore((s) => s.clearSearch)
  const openConfirmation = useArchiveStore((s) => s.openConfirmation)
  const closeConfirmation = useArchiveStore((s) => s.closeConfirmation)
  const confirmPending = useArchiveStore((s) => s.confirmPending)
  const setActionNotice = useArchiveStore((s) => s.setActionNotice)

  const reviewMarkers = useSettingsStore((s) => s.reviewMarkers)
  const reviewMarkerNotes = useSettingsStore((s) => s.reviewMarkerNotes)
  const customHotwords = useSettingsStore((s) => s.customHotwords)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const workspaceRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(workspaceRef)
  // Reserve room for two rails and readable transcript lines in the dock.
  const compact = width > 0 && width < 1080
  const [pane, setPane] = useState<'services' | 'transcript' | 'inspector'>('services')
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  const [localQuery, setLocalQuery] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [filterSeries, setFilterSeries] = useState('')
  const [filterType, setFilterType] = useState('')
  const [filterDateFrom, setFilterDateFrom] = useState('')

  const [trimPreview, setTrimPreview] = useState(false)
  const playerRef = useRef<HTMLAudioElement | null>(null)
  const [seekSeconds, setSeekSeconds] = useState<number | null>(null)
  const [seekRequestId, setSeekRequestId] = useState(0)
  const [activeTimeSec, setActiveTimeSec] = useState(0)
  const [jumpSegmentId, setJumpSegmentId] = useState<string | null>(null)
  const [jumpRequestId, setJumpRequestId] = useState(0)

  const [slmConnected, setSlmConnected] = useState(false)
  const [summaryText, setSummaryText] = useState('')
  const [summarySectionId, setSummarySectionId] = useState<string | null>(null)
  const [summaryBusy, setSummaryBusy] = useState(false)
  const [slmReview, setSlmReview] = useState<SlmServiceReviewOutput | null>(null)
  const [slmStudyGuide, setSlmStudyGuide] = useState<string | null>(null)
  const [slmChaptersText, setSlmChaptersText] = useState<string | null>(null)
  const [slmChaptersError, setSlmChaptersError] = useState<string | null>(null)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [showLearnedPatterns, setShowLearnedPatterns] = useState(false)
  const [transcribingRunId, setTranscribingRunId] = useState<string | null>(null)
  const transcribing = Boolean(selectedServiceRunId && transcribingRunId === selectedServiceRunId)
  const [transcribeProgress, setTranscribeProgress] = useState<TranscribeRecordingProgress | null>(
    null
  )

  const [eventsReady, setEventsReady] = useState(false)
  const [serviceEvents, setServiceEvents] = useState<ServiceEvent[]>([])
  const {
    matches,
    searchHits,
    status: contextStatus,
    invalidate
  } = useArchiveSidebarSearch(localQuery, filterSeries, filterType, filterDateFrom)
  const [prevRunId, setPrevRunId] = useState(selectedServiceRunId)
  if (prevRunId !== selectedServiceRunId) {
    setPrevRunId(selectedServiceRunId)
    setSeekSeconds(null)
    setActiveTimeSec(0)
    setTrimPreview(false)
    setJumpSegmentId(null)
    setSummaryText('')
    setSummarySectionId(null)
    setSlmReview(null)
    setSlmStudyGuide(null)
    setSlmChaptersText(null)
    setSlmChaptersError(null)
    setShowSuggestions(false)
    setServiceEvents([])
    setEventsReady(false)
    setTranscribeProgress(null)
  }

  const {
    data: detailData,
    error: detailError,
    reload
  } = useArchiveDetailData(selectedServiceRunId)
  const reloadDetail = useCallback(() => {
    invalidate()
    reload()
  }, [invalidate, reload])

  const speakerRun = detailData?.speakerBundle?.diarizationRun
  const { detect, pending: detectingRunId } = useDetectSpeakers(
    selectedServiceRunId,
    speakerRun?.status === 'RUNNING',
    reloadDetail
  )
  const detectedSpeakerCount = useMemo(() => {
    const bundle = detailData?.speakerBundle
    if (
      !bundle ||
      bundle.diarizationRun?.status !== 'COMPLETE' ||
      bundle.diarizationRun.profileId !== 'real_model_shipped'
    )
      return null
    const assigned = new Set(
      bundle.turns
        .filter((t) => !t.stale && !t.overlap && t.speakerClusterId)
        .map((t) => t.speakerClusterId)
    )
    return bundle.clusters.filter((c) => assigned.has(c.id) && isIndividualVoice(c)).length
  }, [detailData?.speakerBundle])

  // Initial load + live SLM status check (re-syncs on focus and model install completion).
  useEffect(() => {
    let active = true
    const refreshSlmStatus = (): void => {
      void window.api?.structuredGeneration
        ?.listModels?.()
        .then((res) => {
          if (!active) return
          if (!res?.success || !res.data) {
            setSlmConnected(false)
            return
          }
          const activeId = res.data.activeModelId
          setSlmConnected(Boolean(activeId && activeId !== 'deterministic-parser'))
        })
        .catch(() => {
          if (active) setSlmConnected(false)
        })
    }
    void refreshBrowse()
    refreshSlmStatus()
    window.addEventListener('focus', refreshSlmStatus)
    const unsubscribeProgress = window.api?.structuredGeneration?.onInstallProgress?.((payload) => {
      if (
        payload?.phase === 'installed' ||
        payload?.phase === 'active' ||
        payload?.phase === 'error'
      ) {
        refreshSlmStatus()
      }
    })
    return () => {
      active = false
      window.removeEventListener('focus', refreshSlmStatus)
      unsubscribeProgress?.()
    }
  }, [refreshBrowse])

  // Auto-select most recent service on open
  useEffect(() => {
    if (!selectedServiceRunId && services.length > 0 && !servicesLoading) {
      void selectService(services[0]!.serviceRunId)
    }
  }, [selectedServiceRunId, services, servicesLoading, selectService])

  // Forward store notices as toasts
  useEffect(() => {
    if (!actionNotice) return
    toast(actionNotice.message, actionNotice.tone === 'info' ? 'info' : actionNotice.tone)
    setActionNotice(null)
  }, [actionNotice, toast, setActionNotice])

  // Load current summary text & service events when selected run changes
  useEffect(() => {
    let active = true
    if (!selectedServiceRunId) {
      return () => {
        active = false
      }
    }
    const runId = selectedServiceRunId
    void (async () => {
      const rows: ServiceEvent[] = []
      let afterSequence = 0
      while (active) {
        const result = await window.api.serviceEvents.list(runId, { afterSequence, limit: 1000 })
        if (!active) return
        if (!result?.success || !Array.isArray(result.data)) throw new Error()
        rows.push(...result.data)
        if (result.data.length < 1000) break
        const next = rows[rows.length - 1].sequence
        if (!(next > afterSequence)) throw new Error()
        afterSequence = next
      }
      if (active) {
        setServiceEvents(rows)
        setEventsReady(true)
      }
    })().catch(() => {
      if (active)
        toast('Could not load the complete service log. Reopen this service to retry.', 'warning')
    })
    void window.api?.serviceNotes
      ?.getCurrent?.(selectedServiceRunId)
      .then((res) => {
        if (!active) return
        if (!res?.success || !res.data?.document?.sections || !isSlmOrManualNoteVersion(res.data)) {
          setSummaryText('')
          setSummarySectionId(null)
          setSlmReview(null)
          setSlmStudyGuide(null)
          setSlmChaptersText(null)
          setSlmChaptersError(null)
          setShowSuggestions(false)
          return
        }
        const sections = res.data.document.sections
        setSummarySectionId(sections[0]?.id ?? null)
        setSummaryText(extractNoteSummaryText(sections))
        const rawReview = res.data.sourceHashes?.slmReviewJson
        if (rawReview) {
          try {
            const parsed = JSON.parse(rawReview) as SlmServiceReviewOutput
            setSlmReview(parsed)
            setShowSuggestions(Boolean(parsed.suggestedSeries || parsed.suggestedTags?.length))
          } catch {
            setSlmReview(null)
          }
        } else {
          setSlmReview(null)
        }
        setSlmStudyGuide(res.data.sourceHashes?.slmStudyGuideMarkdown ?? null)
        setSlmChaptersText(res.data.sourceHashes?.slmChaptersText ?? null)
        setSlmChaptersError(res.data.sourceHashes?.slmChaptersError ?? null)
      })
      .catch(() => {
        if (active) {
          setSummaryText('')
          setSummarySectionId(null)
        }
      })
    return () => {
      active = false
    }
  }, [selectedServiceRunId, toast])

  const speakers = useMemo(
    () => buildSpeakerDisplay(detailData?.speakerBundle),
    [detailData?.speakerBundle]
  )

  // Subscribe to offline transcription progress
  useEffect(() => {
    const unsub = window.api?.recording?.onTranscribeProgress?.((prog) => {
      const finished = prog.phase === 'done' || prog.phase === 'error' || prog.phase === 'cancelled'
      if (finished) setTranscribingRunId((prev) => (prev === prog.serviceRunId ? null : prev))
      else setTranscribingRunId(prog.serviceRunId)
      if (prog.serviceRunId !== selectedServiceRunId) return
      setTranscribeProgress(prog)
      if (finished) {
        if (prog.phase === 'done') {
          toast(prog.message || 'Transcript saved', 'success')
          reloadDetail()
          void refreshBrowse()
        } else if (prog.phase === 'error') {
          toast(prog.message || 'Transcription failed', 'warning')
        }
      }
    })
    return () => {
      unsub?.()
    }
  }, [selectedServiceRunId, reloadDetail, refreshBrowse, toast])

  const handleQueryChange = (value: string): void => {
    setLocalQuery(value)
    if (value.trim()) setSearchText(value)
    else clearSearch()
  }

  const uniqueSeries = useMemo(() => {
    const set = new Set<string>()
    for (const s of services) {
      if (s.series?.trim()) set.add(s.series.trim())
    }
    return [...set].sort()
  }, [services])

  const uniqueTypes = useMemo(() => {
    const set = new Set<string>()
    for (const s of services) {
      if (s.serviceType?.trim()) set.add(s.serviceType.trim())
    }
    return [...set].sort()
  }, [services])

  const snippetsByRunId = useMemo(() => {
    const map = new Map<string, string>()
    if (!localQuery.trim()) return map
    for (const hit of searchHits) {
      if (!map.has(hit.serviceRunId) && hit.snippet) {
        // Notes and derived records include export headers, IDs and provenance hashes.
        const readable = hit.sourceKey === 'transcript' || hit.sourceKey === 'plans'
        map.set(hit.serviceRunId, readable ? hit.snippet : ARCHIVE_SOURCE_KEY_LABEL[hit.sourceKey])
      }
    }
    return map
  }, [searchHits, localQuery])

  const filteredServices = useMemo(() => {
    const q = localQuery.trim().toLowerCase()
    const hitIds = new Set(searchHits.map((h) => h.serviceRunId))
    return services.filter((s) => {
      if (filterSeries && (s.series ?? '') !== filterSeries) return false
      if (filterType && (s.serviceType ?? '') !== filterType) return false
      if (filterDateFrom && s.startedAt) {
        if (s.startedAt.slice(0, 10) < filterDateFrom) return false
      }
      if (!q) return true
      const titleMatch = archiveServiceTitle(s).toLowerCase().includes(q)
      const seriesMatch = (s.series ?? '').toLowerCase().includes(q)
      const typeMatch = (s.serviceType ?? '').toLowerCase().includes(q)
      return (
        titleMatch ||
        seriesMatch ||
        typeMatch ||
        hitIds.has(s.serviceRunId) ||
        matches.has(s.serviceRunId)
      )
    })
  }, [services, localQuery, searchHits, matches, filterSeries, filterType, filterDateFrom])

  const activeSummary: ArchivedServiceSummary | null = useMemo(
    () => services.find((s) => s.serviceRunId === selectedServiceRunId) ?? null,
    [services, selectedServiceRunId]
  )

  const trimStartMs = activeSummary?.trimStartMs ?? null
  const trimEndMs = activeSummary?.trimEndMs ?? null
  const reviewClock = useMemo(
    () =>
      createReviewClock({
        startedAt: activeSummary?.startedAt ?? null,
        trimStartMs,
        trimEndMs,
        recordingOriginUs: detailData?.speakerBundle?.recordingOriginUs,
        recordingSampleRate: detailData?.speakerBundle?.recordingSampleRate,
        clockMappingSegments: detailData?.speakerBundle?.clockMappingSegments
      }),
    [activeSummary?.startedAt, trimStartMs, trimEndMs, detailData?.speakerBundle]
  )
  const saveTrim = async (trim: {
    startMs: number | null
    endMs: number | null
  }): Promise<boolean> => {
    if (!selectedServiceRunId) return false
    const response = await window.api.serviceArchive.updateMetadata?.({
      serviceRunId: selectedServiceRunId,
      trim
    })
    if (!response?.success || !response.data?.updated) return false
    useArchiveStore.setState((state) => ({
      services: state.services.map((row) =>
        row.serviceRunId === selectedServiceRunId
          ? { ...row, trimStartMs: trim.startMs, trimEndMs: trim.endMs }
          : row
      )
    }))
    return true
  }
  const visiblePane = activeSummary ? pane : 'services'
  const showList = compact ? visiblePane === 'services' : !leftCollapsed || !activeSummary
  const showInspector = compact ? visiblePane === 'inspector' : !rightCollapsed
  const segments: TranscriptSegment[] = useMemo(() => {
    const raw = detailData?.transcriptSegments ?? []
    const superseded = new Set(raw.map((s) => s.supersedesSegmentId).filter(Boolean))
    return raw.filter((s) => !superseded.has(s.id))
  }, [detailData?.transcriptSegments])

  const visibleSegments = useMemo(
    () =>
      trimStartMs == null && trimEndMs == null
        ? segments
        : segments.filter(
            (seg) => seg.startServiceUs != null && reviewClock.resolve(seg.startServiceUs).inWindow
          ),
    [segments, reviewClock, trimStartMs, trimEndMs]
  )
  const highlightedIds = useMemo(
    () => (selectedServiceRunId ? (reviewMarkers?.[selectedServiceRunId] ?? []) : []),
    [reviewMarkers, selectedServiceRunId]
  )

  const highlightedSegments = useMemo(() => {
    const set = new Set(highlightedIds)
    return visibleSegments.filter((s) => set.has(s.id))
  }, [visibleSegments, highlightedIds])

  const markerNotes = useMemo(
    () => (selectedServiceRunId ? (reviewMarkerNotes?.[selectedServiceRunId] ?? {}) : {}),
    [reviewMarkerNotes, selectedServiceRunId]
  )

  const speakerSegments = useMemo(() => {
    if (speakers.clusters.length <= 1 && !speakers.hasGroup) return undefined
    const bundle = detailData?.speakerBundle
    const toSeconds = (targetServiceUs: number | null): number | null =>
      resolveAudioSeekSeconds({
        targetServiceUs,
        serviceTimeOriginUs: bundle?.recordingOriginUs,
        sampleRate: bundle?.recordingSampleRate,
        clockMappingSegments: bundle?.clockMappingSegments
      })
    const individuals = new Map(speakers.clusters.filter(isIndividualVoice).map((c) => [c.id, c]))
    return speakers.turns.flatMap(({ turn, label, color, named }) => {
      const voice = turn.speakerClusterId ? individuals.get(turn.speakerClusterId) : undefined
      // An operator split creates a new cluster but retains the original turn source.
      const automaticVoiceId =
        voice &&
        !named &&
        turn.notes == null &&
        !turn.overlap &&
        turn.source === 'auto' &&
        new Date(voice.createdAt).getTime() === new Date(turn.createdAt).getTime()
          ? voice.id
          : undefined
      if (!turn.overlap && !turn.speakerClusterId) return []
      const startSeconds = toSeconds(turn.startServiceUs)
      const endSeconds = toSeconds(turn.endServiceUs)
      return startSeconds != null && endSeconds != null && endSeconds > startSeconds
        ? [{ startSeconds, endSeconds, label, color, automaticVoiceId }]
        : []
    })
  }, [speakers, detailData?.speakerBundle])

  const fullLog = useMemo(
    () =>
      buildLiveLogItems({
        events: serviceEvents,
        factOccurrences: detailData?.factOccurrences ?? [],
        alignmentPairs: detailData?.alignmentPairs ?? []
      }),
    [serviceEvents, detailData?.factOccurrences, detailData?.alignmentPairs]
  )

  const liveLogItems = useMemo(
    () =>
      fullLog.filter(
        (item) => item.startMs == null || reviewClock.resolve(item.startMs * 1000).inWindow
      ),
    [fullLog, reviewClock]
  )
  const hasSongs = useMemo(
    () => fullLog.some((i) => i.status === 'displayed' && i.contentType === 'songs'),
    [fullLog]
  )

  const playbackUri = detailData?.speakerBundle?.playbackUri ?? null

  const seekToServiceUs = useCallback(
    (startServiceUs: number) => {
      if (!playbackUri) return
      setSeekSeconds(reviewClock.toSeconds(startServiceUs))
      setSeekRequestId((n) => n + 1)
    },
    [playbackUri, reviewClock]
  )

  const requestJump = useArchiveMatchJump({
    matches,
    detailReady: Boolean(detailData || detailError),
    trimPreview,
    playerRef,
    reviewClock,
    seekToServiceUs
  })

  const playVoiceExample = (startSeconds: number, endSeconds: number): (() => void) => {
    const player = playerRef.current
    if (!player) {
      toast('This recording is unavailable.', 'warning')
      return () => undefined
    }
    if (trimStartMs != null)
      startSeconds = Math.max(startSeconds, reviewClock.toSeconds(trimStartMs * 1000))
    if (trimEndMs != null)
      endSeconds = Math.min(endSeconds, reviewClock.toSeconds(trimEndMs * 1000))
    if (startSeconds >= endSeconds) {
      toast('This example is outside the selected range.', 'warning')
      return () => undefined
    }
    let stopped = false
    const pauseAtEnd = (): void => {
      if (player.currentTime >= endSeconds) stop()
    }
    function stop(): void {
      if (stopped) return
      stopped = true
      player?.removeEventListener('timeupdate', pauseAtEnd)
      player?.pause()
    }
    const failed = (): void => {
      if (!stopped) toast('Could not play this example. Check the recording.', 'warning')
      stop()
    }
    try {
      player.currentTime = startSeconds
      player.addEventListener('timeupdate', pauseAtEnd)
      void player.play().catch(failed)
    } catch {
      failed()
    }
    return stop
  }

  const handleSeekSegment = useCallback(
    (seg: TranscriptSegment) => {
      seekToServiceUs(seg.startServiceUs ?? 0)
    },
    [seekToServiceUs]
  )

  const handleJumpToMs = useCallback(
    (ms: number, segmentId?: string) => {
      if (!segmentId && !playbackUri) return
      setPane('transcript')
      seekToServiceUs(ms * 1000)
      if (segmentId) {
        setJumpSegmentId(segmentId)
        setJumpRequestId((n) => n + 1)
      }
    },
    [seekToServiceUs, playbackUri]
  )

  const handleUpdateMetadata = useCallback(
    async (patch: {
      title?: string
      series?: string | null
      serviceType?: string | null
      tags?: string[]
    }) => {
      if (!selectedServiceRunId) return
      const api = window.api?.serviceArchive
      if (api?.updateMetadata) {
        const res = await api.updateMetadata({ serviceRunId: selectedServiceRunId, ...patch })
        if (!res?.success) {
          toast('Could not update service metadata', 'warning')
          return
        }
      } else if (patch.title && api?.rename) {
        const res = await api.rename(selectedServiceRunId, patch.title)
        if (!res?.success) {
          toast('Could not rename service', 'warning')
          return
        }
      }
      await refreshBrowse()
      reloadDetail()
      toast('Saved', 'success')
    },
    [selectedServiceRunId, refreshBrowse, reloadDetail, toast]
  )

  const handleToggleHighlight = useCallback(
    (segmentId: string) => {
      if (!selectedServiceRunId) return
      const state = useSettingsStore.getState()
      const currentMarkers = state.reviewMarkers ?? {}
      const prev = currentMarkers[selectedServiceRunId] ?? []
      const next = prev.includes(segmentId)
        ? prev.filter((id) => id !== segmentId)
        : [...prev, segmentId]
      void state.updateSettings({
        reviewMarkers: {
          ...currentMarkers,
          [selectedServiceRunId]: next
        }
      })
    },
    [selectedServiceRunId]
  )

  const handleUpdateMarkerNote = useCallback(
    (segmentId: string, note: string) => {
      if (!selectedServiceRunId) return
      const state = useSettingsStore.getState()
      const currentNotes = state.reviewMarkerNotes ?? {}
      const runNotes = { ...(currentNotes[selectedServiceRunId] ?? {}) }
      runNotes[segmentId] = note
      void state.updateSettings({
        reviewMarkerNotes: {
          ...currentNotes,
          [selectedServiceRunId]: runNotes
        }
      })
    },
    [selectedServiceRunId]
  )

  const handleUpdateSegmentText = useCallback(
    async (segmentId: string, text: string): Promise<boolean> => {
      const res = await window.api?.serviceTranscript?.updateSegmentText?.({ segmentId, text })
      if (!res?.success) {
        toast('Could not save transcript edit', 'warning')
        return false
      }
      reloadDetail()
      return true
    },
    [reloadDetail, toast]
  )

  const handleReplaceWordInService = useCallback(
    async (wrongWord: string, correctWord: string): Promise<boolean> => {
      const sessionId = detailData?.transcriptSession?.id
      if (!sessionId) {
        toast('No transcript session available', 'warning')
        return false
      }
      const res = await window.api?.serviceTranscript?.replaceTextInSession?.({
        sessionId,
        find: wrongWord,
        replace: correctWord,
        wholeWord: true
      })
      if (!res?.success) {
        toast('Could not replace word across service', 'warning')
        return false
      }
      reloadDetail()
      return true
    },
    [detailData?.transcriptSession?.id, reloadDetail, toast]
  )

  const handleRememberHotword = useCallback(
    async (wrongWord: string, correctWord: string) => {
      const nextRaw = appendHotwordCorrection(customHotwords ?? '', wrongWord, correctWord)
      await updateSettings({ customHotwords: nextRaw })
    },
    [customHotwords, updateSettings]
  )

  const handleReviewIdentity = async (
    clusterId: string,
    change: ReviewClusterIdentityInput['change']
  ): Promise<boolean> => {
    if (
      !speakerRun ||
      !selectedServiceRunId ||
      speakerRun.serviceRunId !== selectedServiceRunId ||
      useArchiveStore.getState().selectedServiceRunId !== selectedServiceRunId
    )
      return false
    const existing = speakers.identities.get(clusterId)
    try {
      const response = await window.api.speakerIdentity.reviewClusterIdentity({
        clusterId,
        change,
        serviceRunId: selectedServiceRunId,
        diarizationRunId: speakerRun.id,
        expectedAssignmentId: existing?.assignmentId ?? null,
        expectedPersonId: existing?.personId ?? null
      })
      if (!response?.success || !response.data) throw new Error()
      if (useArchiveStore.getState().selectedServiceRunId === selectedServiceRunId) {
        reloadDetail()
        toast(
          change.kind === 'name'
            ? 'Service name saved.'
            : change.kind === 'unlink'
              ? 'Person unlinked. Service name retained.'
              : 'Speaker linked to a person.',
          'success'
        )
      }
      return true
    } catch {
      if (useArchiveStore.getState().selectedServiceRunId === selectedServiceRunId) {
        toast(
          'Could not update this speaker. Check the latest service details and try again.',
          'warning'
        )
        reloadDetail()
      }
      return false
    }
  }

  const handleMergeClusters = useCallback(
    async (sourceClusterId: string, targetClusterId: string) => {
      const res = await window.api?.speakerDiarization?.mergeClusters?.({
        sourceClusterId,
        targetClusterId
      })
      if (!res?.success) {
        toast('Could not merge speakers', 'warning')
        return
      }
      reloadDetail()
      toast('Merged speakers', 'success')
    },
    [reloadDetail, toast]
  )

  const handleSplitSpeakerFromTurn = useCallback(
    async (turnId: string) => {
      const res = await window.api?.speakerDiarization?.splitClusterFromTurn?.({
        turnId,
        scope: 'same_cluster'
      })
      if (!res?.success) {
        toast('Could not split speaker', 'warning')
        return
      }
      reloadDetail()
      toast('Created new speaker from this point forward', 'success')
    },
    [reloadDetail, toast]
  )

  const exportReview = async (format: ReviewExport): Promise<void> => {
    if (!activeSummary || !canExportReview(activeSummary) || trimPreview) return
    if (!detailData || !eventsReady) {
      toast('Wait for the transcript and service log to load.', 'warning')
      return
    }
    const { serviceRunId, startedAt } = activeSummary
    try {
      const latest = await window.api.serviceArchive.getService(serviceRunId)
      if (useArchiveStore.getState().selectedServiceRunId !== serviceRunId) return
      const summary = latest.data?.summary
      if (
        !latest.success ||
        !canExportReview(summary) ||
        (summary?.trimStartMs ?? null) !== trimStartMs ||
        (summary?.trimEndMs ?? null) !== trimEndMs
      )
        throw new Error('This archive changed or cannot be exported. Refresh Service Review.')
      const title = archiveServiceTitle(activeSummary)
      const dateLabel = formatArchiveDate(startedAt)
      if (format === 'songs')
        return downloadFile('song-report.csv', formatSongReportCsv(serviceEvents), 'text/csv')
      if (format === 'raw-md')
        return downloadFile(
          'transcript.md',
          formatRawTranscriptMarkdown({ title, dateLabel, segments, speakerLabelForSegment }),
          'text/markdown'
        )
      if (format === 'raw-json')
        return downloadFile(
          'transcript.json',
          formatRawTranscriptJson({
            serviceRunId,
            title,
            dateLabel,
            segments,
            speakerLabelForSegment
          }),
          'application/json'
        )
      if (format === 'recap') {
        const trimmed = trimStartMs != null || trimEndMs != null
        const recap = formatServiceRecap({
          title,
          dateLabel,
          series: activeSummary.series,
          serviceType: activeSummary.serviceType,
          summaryText: trimmed ? null : summaryText,
          liveLog: collapseConsecutiveVerses(liveLogItems),
          highlightedQuotes: highlightedSegments
            .filter(
              (s) =>
                trimEndMs == null || (s.endServiceUs != null && s.endServiceUs <= trimEndMs * 1000)
            )
            .map((s) => s.text)
        })
        await copyPlainText(recap)
        toast(
          trimmed
            ? 'Range recap copied without the full service summary.'
            : 'Recap copied to clipboard',
          'success'
        )
        return
      }
      if (format === 'guide-pdf' || format === 'guide-md') {
        if (!slmConnected) {
          toast(
            'A connected local AI model is required for Study Guides. Open Settings → AI & Intelligence.',
            'warning'
          )
          return
        }
        if (!slmStudyGuide) {
          toast('Generate the service summary first to create the Study Guide.', 'warning')
          return
        }
        const text = slmStudyGuide
        if (format === 'guide-md') return downloadFile('study-guide.md', text, 'text/markdown')
        const result = await window.api.serviceArchive.printGuide({ serviceRunId, text })
        if (!result.success || !result.data?.pdf?.length)
          throw new Error(result.error?.message || 'Could not create the PDF.')
        if (useArchiveStore.getState().selectedServiceRunId === serviceRunId)
          downloadFile('study-guide.pdf', new Uint8Array(result.data.pdf), 'application/pdf')
        return
      }
      const markers = reviewMarkersForExport(
        serviceEvents,
        liveLogItems,
        highlightedSegments,
        markerNotes,
        trimEndMs
      )
      if (format === 'chapters') {
        if (!slmConnected) {
          toast(
            'A connected local AI model is required for AI YouTube Chapters. Open Settings → AI & Intelligence.',
            'warning'
          )
          return
        }
        if (slmChaptersText) {
          return downloadFile('chapters.txt', slmChaptersText)
        }
        if (slmChaptersError) {
          toast(slmChaptersError, 'warning')
          return
        }
        toast('Generate the service summary first to create YouTube Chapters.', 'warning')
        return
      }
      if (format === 'markers-csv')
        return downloadFile(
          'editor-markers.csv',
          formatMarkersCsv(markers, reviewClock),
          'text/csv'
        )
      downloadFile('editor-markers.edl', formatMarkersEdl(markers, reviewClock))
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not prepare export.', 'warning')
    }
  }

  const speakerLabelForSegment = useCallback(
    (segmentId: string) => segmentSpeakerLabel(speakers, segmentId),
    [speakers]
  )

  const handleTranscribeRecording = useCallback(async () => {
    if (!selectedServiceRunId) return
    const targetRunId = selectedServiceRunId
    setTranscribingRunId(targetRunId)
    setTranscribeProgress(null)
    try {
      const res = await window.api?.recording?.transcribe?.(targetRunId)
      if (!res?.success) {
        setTranscribingRunId((prev) => (prev === targetRunId ? null : prev))
        toast(res?.error?.message ?? 'Could not start transcription', 'warning')
      }
    } catch {
      setTranscribingRunId((prev) => (prev === targetRunId ? null : prev))
      toast('Could not start transcription', 'warning')
    }
  }, [selectedServiceRunId, toast])

  const handleSaveSummaryText = useCallback(
    async (text: string) => {
      setSummaryText(text)
      if (!selectedServiceRunId || !summarySectionId) return
      const res = await window.api?.serviceNotes?.appendOverride?.({
        serviceRunId: selectedServiceRunId,
        kind: 'lock_manual',
        targetSectionId: summarySectionId,
        payload: { text }
      })
      if (!res?.success) {
        toast('Could not save summary edits', 'warning')
      }
    },
    [selectedServiceRunId, summarySectionId, toast]
  )

  const handleRegenerateSummary = useCallback(async () => {
    if (!selectedServiceRunId || !slmConnected) return
    setSummaryBusy(true)
    try {
      const api = window.api?.serviceNotes
      if (!api?.generateSlmReview) {
        toast('Local AI summary generation is unavailable.', 'warning')
        return
      }
      const res = await api.generateSlmReview(selectedServiceRunId, {
        highlights: highlightedSegments.map((s) => s.text)
      })
      if (!res?.success || !res.data) {
        toast(
          res?.error?.message ?? 'Could not generate service review with the local AI model.',
          'warning'
        )
        return
      }
      setSummarySectionId(SLM_REVIEW_SECTION_ID)
      setSummaryText(res.data.summaryMarkdown)
      setSlmReview(res.data.review)
      setSlmStudyGuide(res.data.studyGuideMarkdown)
      setSlmChaptersText(res.data.chaptersText)
      setSlmChaptersError(res.data.chaptersError)
      setShowSuggestions(
        Boolean(res.data.review.suggestedSeries || res.data.review.suggestedTags.length)
      )
      if (res.data.chaptersError) {
        toast(`Summary generated. YouTube Chapters: ${res.data.chaptersError}`, 'warning')
      } else {
        toast('Summary, tags, study guide, and chapters generated', 'success')
      }
    } finally {
      setSummaryBusy(false)
    }
  }, [selectedServiceRunId, slmConnected, highlightedSegments, toast])

  return (
    <div
      ref={workspaceRef}
      className={`flex ${compact ? 'flex-col' : ''} h-full min-h-0 w-full overflow-hidden bg-background-primary text-text-primary`}
      onKeyDown={(event) => {
        // Escape dismisses local review UI. It must not also clear or resume Live.
        if (event.key === 'Escape') event.preventDefault()
      }}
      data-emergency-shortcuts-only
      data-testid="archive-workspace"
    >
      {compact && (
        <div className="flex shrink-0 justify-center border-b border-border-subtle p-xs">
          <SegmentedControl
            aria-label="Review pane"
            className="max-w-full flex-wrap"
            value={visiblePane}
            items={[
              { id: 'services', label: 'Past services' },
              { id: 'transcript', label: 'Transcript', disabled: !activeSummary },
              { id: 'inspector', label: 'Inspector', disabled: !activeSummary }
            ]}
            onChange={(next) => {
              if (next === 'services' || next === 'transcript' || next === 'inspector')
                setPane(next)
            }}
          />
        </div>
      )}
      {managePeople && (
        <ManagePeopleDialog
          onClose={() => setManagePeople(false)}
          onSaved={() => {
            setManagePeople(false)
            reloadDetail()
            toast('People updated. Allow time for indexing, then search again.', 'success')
          }}
        />
      )}
      {/* Zone 1: Collapsible Left Sidebar — Past Services */}
      {showList && (
        <aside
          className={`flex min-h-0 ${compact ? 'w-full flex-1' : 'h-full w-64 shrink-0 border-r'} flex-col border-border-subtle bg-background-elevated/30`}
          data-testid="archive-sidebar"
        >
          <div className="flex shrink-0 flex-col gap-2 border-b border-border-subtle p-sm">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Past Services
              </span>
              <Button
                size="xs"
                variant="ghost"
                aria-label="Manage people"
                onClick={() => setManagePeople(true)}
                className="h-6 px-1.5 text-[11px]"
              >
                People
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label="Filter services"
                data-testid="archive-filters-toggle"
                onClick={() => setShowFilters((v) => !v)}
                className="h-6 gap-1 px-1.5 text-[10px]"
              >
                <Funnel size={12} />
                <span>Filter</span>
              </Button>
            </div>
            <SearchInput
              value={localQuery}
              onChange={handleQueryChange}
              placeholder="Search services…"
              aria-label="Search past services"
              data-testid="archive-search-input"
            />
            {showFilters && (
              <div className="mt-2 flex flex-col gap-1.5 text-[10px]">
                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native date input */}
                <input
                  type="date"
                  value={filterDateFrom}
                  aria-label="Filter from date"
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="h-6 rounded border border-border-subtle bg-background-primary px-1.5 text-[10px] text-text-primary"
                />
                {uniqueSeries.length > 0 && (
                  // eslint-disable-next-line no-restricted-syntax -- vrs-103: compact sidebar filter select
                  <select
                    value={filterSeries}
                    aria-label="Filter by series"
                    onChange={(e) => setFilterSeries(e.target.value)}
                    className="h-6 rounded border border-border-subtle bg-background-primary px-1.5 text-[10px] text-text-primary"
                  >
                    <option value="">All series</option>
                    {uniqueSeries.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
                {uniqueTypes.length > 0 && (
                  // eslint-disable-next-line no-restricted-syntax -- vrs-103: compact sidebar filter select
                  <select
                    value={filterType}
                    aria-label="Filter by service type"
                    onChange={(e) => setFilterType(e.target.value)}
                    className="h-6 rounded border border-border-subtle bg-background-primary px-1.5 text-[10px] text-text-primary"
                  >
                    <option value="">All types</option>
                    {uniqueTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {contextStatus && filteredServices.length > 0 && (
            <p role="status" className="px-sm text-[11px] text-text-muted">
              {contextStatus}
            </p>
          )}
          <ArchiveServiceList
            matches={matches}
            searchStatus={contextStatus}
            filtered={Boolean(localQuery.trim() || filterSeries || filterType || filterDateFrom)}
            services={filteredServices}
            loading={servicesLoading}
            error={servicesError}
            selectedServiceRunId={selectedServiceRunId}
            onSelect={(id, match) => {
              requestJump(match)
              void selectService(id)
              setPane('transcript')
            }}
            snippetsByRunId={snippetsByRunId}
          />
        </aside>
      )}

      {/* Zones 2 & 3: Selected Service */}
      <div className={compact && showList ? 'hidden' : 'flex min-h-0 min-w-0 flex-1 flex-col'}>
        {!activeSummary ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-xl text-center">
            <p className="text-[13px] font-medium text-text-primary">
              Select a past service to review
            </p>
            <p className="text-[11px] text-text-muted">
              Finished services appear in the sidebar automatically.
            </p>
          </div>
        ) : (
          <>
            <ServiceHeaderBar
              compact={compact}
              summary={activeSummary}
              leftCollapsed={leftCollapsed}
              rightCollapsed={rightCollapsed}
              previewing={trimPreview}
              onReviewExport={(format) => void exportReview(format)}
              slmConnected={slmConnected}
              hasSongs={hasSongs}
              hasTranscript={segments.length > 0}
              onToggleLeft={() => setLeftCollapsed((v) => !v)}
              onToggleRight={() => setRightCollapsed((v) => !v)}
              onUpdateMetadata={handleUpdateMetadata}
              onRefresh={() => {
                void refreshBrowse()
                reloadDetail()
              }}
              onReindex={() =>
                openConfirmation({
                  kind: 'reindex',
                  serviceRunId: activeSummary.serviceRunId,
                  runLabel: archiveServiceTitle(activeSummary)
                })
              }
              onOpenLearnedPatterns={() => setShowLearnedPatterns(true)}
              onDelete={() =>
                openConfirmation({
                  kind: 'delete',
                  serviceRunId: activeSummary.serviceRunId,
                  runLabel: archiveServiceTitle(activeSummary)
                })
              }
            />

            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Zone 2: Center Column — Transcript + Pinned Custom Audio Player */}
              <main
                className={
                  compact && showInspector
                    ? 'hidden'
                    : 'flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-background-primary'
                }
              >
                <div
                  data-testid="review-material"
                  className={trimPreview ? 'hidden' : 'flex min-h-[12rem] flex-1 flex-col'}
                >
                  {playbackUri && detectedSpeakerCount !== null && (
                    <p role="status" className="shrink-0 px-md py-xs text-xs text-text-secondary">
                      {detectedSpeakerCount === 0
                        ? speakers.hasGroup
                          ? 'Multiple speakers detected together.'
                          : 'No speakers identified.'
                        : detectedSpeakerCount === 1
                          ? '1 speaker detected'
                          : detectedSpeakerCount + ' speakers detected'}
                      {detectedSpeakerCount > 0 &&
                        speakers.hasGroup &&
                        ' · Multiple speakers overlap'}
                    </p>
                  )}
                  {playbackUri && !detectedSpeakerCount && !speakers.hasGroup && (
                    <SpeakerDetectionPrompt
                      hasRecording
                      manual={speakerRun?.profileId === 'manual_baseline'}
                      busy={Boolean(transcribingRunId || detectingRunId)}
                      detecting={detectingRunId === selectedServiceRunId}
                      onDetect={() => void detect()}
                    />
                  )}
                  <SyncedTranscriptPane
                    key={`transcript-${activeSummary.serviceRunId}-${detailData?.transcriptSession?.id ?? ''}`}
                    cleanupSource={
                      detailData?.transcriptSession?.status === 'CLOSED' &&
                      detailData.transcriptSession.serviceRunId === activeSummary.serviceRunId &&
                      detailData.transcriptSession.retentionMode === 'SAVE_LOCAL'
                        ? detailData.transcriptSession
                        : undefined
                    }
                    refreshTranscript={reloadDetail}
                    clock={reviewClock}
                    rangeEmpty={segments.length > 0 && !visibleSegments.length}
                    segments={visibleSegments}
                    hasAudio={Boolean(playbackUri)}
                    activeTimeSec={
                      activeTimeSec > 0 ? reviewClock.toServiceUs(activeTimeSec) / 1000000 : 0
                    }
                    highlightedIds={highlightedIds}
                    speakers={speakers}
                    voiceSplit={
                      !trimPreview &&
                      playbackUri &&
                      speakerRun?.status === 'COMPLETE' &&
                      speakerRun.profileId === 'real_model_shipped' &&
                      speakerRun.versionStatus === 'CURRENT' &&
                      speakerRun.serviceRunId === selectedServiceRunId &&
                      !transcribingRunId &&
                      !detectingRunId &&
                      (!compact || visiblePane === 'transcript')
                        ? {
                            serviceRunId: speakerRun.serviceRunId,
                            diarizationRunId: speakerRun.id,
                            playExample: playVoiceExample,
                            refresh: () => {
                              if (
                                useArchiveStore.getState().selectedServiceRunId ===
                                speakerRun.serviceRunId
                              )
                                reloadDetail()
                            }
                          }
                        : undefined
                    }
                    detectingSpeakers={Boolean(detectingRunId)}
                    transcribing={transcribing}
                    transcribeMessage={transcribeProgress?.message ?? null}
                    onTranscribeRecording={() => void handleTranscribeRecording()}
                    onCancelTranscribe={() =>
                      void window.api?.recording?.cancelTranscribe?.(activeSummary.serviceRunId)
                    }
                    onSeekSegment={handleSeekSegment}
                    onToggleHighlight={handleToggleHighlight}
                    onUpdateSegmentText={handleUpdateSegmentText}
                    onReplaceWordInService={handleReplaceWordInService}
                    onRememberHotword={handleRememberHotword}
                    onReviewIdentity={
                      speakerRun?.status === 'COMPLETE' &&
                      speakerRun.versionStatus === 'CURRENT' &&
                      speakerRun.serviceRunId === selectedServiceRunId &&
                      !transcribingRunId &&
                      !detectingRunId
                        ? handleReviewIdentity
                        : undefined
                    }
                    onMergeClusters={handleMergeClusters}
                    onSplitSpeakerFromTurn={handleSplitSpeakerFromTurn}
                    jumpSegmentId={jumpSegmentId}
                    jumpRequestId={jumpRequestId}
                  />
                </div>
                <ServiceAudioPlayer
                  onPreviewChange={setTrimPreview}
                  key={`audio-${activeSummary.serviceRunId}`}
                  hidden={compact && visiblePane !== 'transcript'}
                  playbackUri={playbackUri}
                  playerRef={playerRef}
                  clock={reviewClock}
                  trimStartMs={trimStartMs}
                  trimEndMs={trimEndMs}
                  onTrim={activeSummary.runStatus === 'ENDED' ? saveTrim : undefined}
                  seekSeconds={seekSeconds}
                  seekRequestId={seekRequestId}
                  onTimeUpdate={setActiveTimeSec}
                  speakerSegments={speakerSegments}
                />
              </main>

              {/* Zone 3: Collapsible Right Inspector */}
              <div
                className={
                  !showInspector
                    ? 'hidden'
                    : compact
                      ? 'h-full w-full min-w-0'
                      : 'h-full w-80 shrink-0 lg:w-96'
                }
              >
                <ServiceInspectorPane
                  key={activeSummary.serviceRunId}
                  canSeekAudio={Boolean(playbackUri)}
                  clock={reviewClock}
                  liveLogItems={liveLogItems}
                  hasAgenda={(detailData?.alignmentPairs?.length ?? 0) > 0}
                  slmConnected={slmConnected}
                  summaryText={summaryText}
                  summaryBusy={summaryBusy}
                  suggestedTags={showSuggestions ? slmReview?.suggestedTags : undefined}
                  suggestedSeries={showSuggestions ? slmReview?.suggestedSeries : undefined}
                  existingTags={activeSummary.tags}
                  onApplySuggestedSeries={async (seriesName) => {
                    await handleUpdateMetadata({ series: seriesName })
                  }}
                  onApplySuggestedTags={async (tags) => {
                    const merged = normalizeServiceTags(
                      [...(activeSummary.tags ?? []), ...tags],
                      24
                    )
                    await handleUpdateMetadata({ tags: merged })
                  }}
                  onDismissSuggestions={() => setShowSuggestions(false)}
                  highlightedSegments={highlightedSegments}
                  markerNotes={markerNotes}
                  onJumpToMs={handleJumpToMs}
                  onSaveSummaryText={handleSaveSummaryText}
                  onRegenerateSummary={handleRegenerateSummary}
                  onOpenAiSettings={() => {
                    if (onOpenSettings) {
                      onOpenSettings('ai')
                    } else {
                      void operatorCommandBus.dispatch({
                        commandId: 'app.open_settings',
                        source: 'ui',
                        params: { row: 'local-ai-assistant' }
                      })
                    }
                  }}
                  onUpdateMarkerNote={handleUpdateMarkerNote}
                  onRemoveMarker={handleToggleHighlight}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {pendingConfirmation && (
        <ArchiveConfirmDialog
          pending={pendingConfirmation}
          onConfirm={() => void confirmPending()}
          onCancel={closeConfirmation}
        />
      )}

      <LearnedPatternsDrawer
        open={showLearnedPatterns}
        onClose={() => setShowLearnedPatterns(false)}
      />
    </div>
  )
}
