import { useElementWidth } from '../../hooks/useElementWidth'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Funnel } from '@phosphor-icons/react'
import type { SettingsSectionId } from '../settings/settingsSearch'
import { useArchiveStore } from '../../stores/archiveStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button, SearchInput, SegmentedControl, useToast } from '../ui'
import { ArchiveServiceList } from './ArchiveServiceList'
import { ArchiveConfirmDialog } from './ArchiveConfirmDialog'
import { ServiceHeaderBar } from './ServiceHeaderBar'
import { ServiceAudioPlayer } from './ServiceAudioPlayer'
import { useDetectSpeakers } from './useDetectSpeakers'
import { SpeakerDetectionPrompt } from '../serviceReview/SpeakerDetectionPrompt'
import { SyncedTranscriptPane } from './SyncedTranscriptPane'
import { ServiceInspectorPane } from './ServiceInspectorPane'
import { useArchiveDetailData } from './useArchiveDetailData'
import { archiveServiceTitle, formatArchiveDate } from './labels'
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
import { appendHotwordCorrection } from '../../../../shared/serviceReview/wordCorrection'
import { copyPlainText } from '../../studio'
import type { ServiceEvent } from '../../../../shared/serviceEvents'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'
import type { TranscriptSegment } from '../../../../shared/serviceTranscript'
import type { SpeakerTurn } from '../../../../shared/speakerDiarization'
import type { TranscribeRecordingProgress } from '../../../../shared/serviceRecording'
import { speakerClusterColour } from '../serviceReview/speakerClusterColour'

export interface ArchiveWorkspaceProps {
  /** Legacy optional prop retained for API compatibility. */
  reviewTools?: React.ReactNode
  onClose?: () => void
  onOpenSettings?: (section: SettingsSectionId) => void
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain'): void {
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
  const searchHits = useArchiveStore((s) => s.searchHits)
  const pendingConfirmation = useArchiveStore((s) => s.pendingConfirmation)
  const actionNotice = useArchiveStore((s) => s.actionNotice)

  const refreshBrowse = useArchiveStore((s) => s.refreshBrowse)
  const selectService = useArchiveStore((s) => s.selectService)
  const setSearchText = useArchiveStore((s) => s.setSearchText)
  const runSearch = useArchiveStore((s) => s.runSearch)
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

  const [seekSeconds, setSeekSeconds] = useState<number | null>(null)
  const [seekRequestId, setSeekRequestId] = useState(0)
  const [activeTimeSec, setActiveTimeSec] = useState(0)
  const [jumpSegmentId, setJumpSegmentId] = useState<string | null>(null)
  const [jumpRequestId, setJumpRequestId] = useState(0)

  const [slmConnected, setSlmConnected] = useState(false)
  const [summaryText, setSummaryText] = useState('')
  const [summarySectionId, setSummarySectionId] = useState<string | null>(null)
  const [summaryBusy, setSummaryBusy] = useState(false)
  const [transcribingRunId, setTranscribingRunId] = useState<string | null>(null)
  const transcribing = Boolean(selectedServiceRunId && transcribingRunId === selectedServiceRunId)
  const [transcribeProgress, setTranscribeProgress] = useState<TranscribeRecordingProgress | null>(
    null
  )

  const [clusterNames, setClusterNames] = useState<Map<string, string>>(new Map())
  const [serviceEvents, setServiceEvents] = useState<ServiceEvent[]>([])
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [prevRunId, setPrevRunId] = useState(selectedServiceRunId)
  if (prevRunId !== selectedServiceRunId) {
    setPrevRunId(selectedServiceRunId)
    setSeekSeconds(null)
    setActiveTimeSec(0)
    setJumpSegmentId(null)
    setSummaryText('')
    setSummarySectionId(null)
    setServiceEvents([])
    setClusterNames(new Map())
    setTranscribeProgress(null)
  }

  const { data: detailData, reload: reloadDetail } = useArchiveDetailData(selectedServiceRunId)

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
      bundle.turns.filter((t) => !t.stale && t.speakerClusterId).map((t) => t.speakerClusterId)
    )
    return bundle.clusters.filter(
      (c) => assigned.has(c.id) && c.label !== 'cluster_worship_song' && c.label !== 'unknown'
    ).length
  }, [detailData?.speakerBundle])

  // Initial load + SLM status check + unmount cleanup for search debounce
  useEffect(() => {
    let active = true
    void refreshBrowse()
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
    return () => {
      active = false
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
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
    void window.api?.serviceEvents
      ?.list?.(selectedServiceRunId)
      .then((res) => {
        if (!active) return
        setServiceEvents(res?.success && Array.isArray(res.data) ? res.data : [])
      })
      .catch(() => {
        if (active) setServiceEvents([])
      })
    void window.api?.serviceNotes
      ?.getCurrent?.(selectedServiceRunId)
      .then((res) => {
        if (!active) return
        if (!res?.success || !res.data?.document?.sections) {
          setSummaryText('')
          setSummarySectionId(null)
          return
        }
        const sections = res.data.document.sections
        setSummarySectionId(sections[0]?.id ?? null)
        setSummaryText(extractNoteSummaryText(sections))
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
  }, [selectedServiceRunId])

  const effectiveClusterNames = useMemo(
    () => (detailData?.speakerBundle ? clusterNames : new Map<string, string>()),
    [detailData?.speakerBundle, clusterNames]
  )
  useEffect(() => {
    let active = true
    const api = window.api?.speakerIdentity
    if (
      !selectedServiceRunId ||
      !detailData?.speakerBundle ||
      !api?.listParticipants ||
      !api?.listAssignments
    ) {
      return () => {
        active = false
      }
    }
    void Promise.all([
      api.listParticipants(selectedServiceRunId),
      api.listAssignments(selectedServiceRunId)
    ])
      .then(([pRes, aRes]) => {
        if (!active) return
        if (!pRes?.success || !aRes?.success) {
          setClusterNames(new Map())
          return
        }
        const names = new Map<string, string>()
        const byId = new Map<string, string>()
        for (const p of pRes.data ?? []) byId.set(p.id, p.displayLabel)
        for (const a of aRes.data ?? []) {
          if (a.scope === 'CLUSTER' && a.speakerClusterId && a.serviceParticipantId) {
            const label = byId.get(a.serviceParticipantId)
            if (label) names.set(a.speakerClusterId, label)
          }
        }
        setClusterNames(names)
      })
      .catch(() => {
        if (active) setClusterNames(new Map())
      })
    return () => {
      active = false
    }
  }, [selectedServiceRunId, detailData?.speakerBundle])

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

  // Instant local filtering + debounced FTS search without blanking list
  const handleQueryChange = useCallback(
    (value: string) => {
      setLocalQuery(value)
      setSearchText(value)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      if (!value.trim()) {
        clearSearch()
        return
      }
      searchTimerRef.current = setTimeout(() => {
        void runSearch()
      }, 250)
    },
    [setSearchText, clearSearch, runSearch]
  )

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
        map.set(hit.serviceRunId, hit.snippet)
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
      return titleMatch || seriesMatch || typeMatch || hitIds.has(s.serviceRunId)
    })
  }, [services, localQuery, searchHits, filterSeries, filterType, filterDateFrom])

  const activeSummary: ArchivedServiceSummary | null = useMemo(
    () => services.find((s) => s.serviceRunId === selectedServiceRunId) ?? null,
    [services, selectedServiceRunId]
  )

  const visiblePane = activeSummary ? pane : 'services'
  const showList = compact ? visiblePane === 'services' : !leftCollapsed || !activeSummary
  const showInspector = compact ? visiblePane === 'inspector' : !rightCollapsed
  const segments: TranscriptSegment[] = useMemo(() => {
    const raw = detailData?.transcriptSegments ?? []
    const superseded = new Set(raw.map((s) => s.supersedesSegmentId).filter(Boolean))
    return raw.filter((s) => !superseded.has(s.id))
  }, [detailData?.transcriptSegments])

  const highlightedIds = useMemo(
    () => (selectedServiceRunId ? (reviewMarkers?.[selectedServiceRunId] ?? []) : []),
    [reviewMarkers, selectedServiceRunId]
  )

  const highlightedSegments = useMemo(() => {
    const set = new Set(highlightedIds)
    return segments.filter((s) => set.has(s.id))
  }, [segments, highlightedIds])

  const markerNotes = useMemo(
    () => (selectedServiceRunId ? (reviewMarkerNotes?.[selectedServiceRunId] ?? {}) : {}),
    [reviewMarkerNotes, selectedServiceRunId]
  )

  const turnsBySegmentId = useMemo(() => {
    const map = new Map<string, SpeakerTurn>()
    for (const turn of detailData?.speakerBundle?.turns ?? []) {
      if (turn.stale) continue
      for (const segId of turn.transcriptSegmentIds) {
        map.set(segId, turn)
      }
    }
    return map
  }, [detailData?.speakerBundle?.turns])

  const clusters = useMemo(
    () => detailData?.speakerBundle?.clusters ?? [],
    [detailData?.speakerBundle?.clusters]
  )

  const speakerSegments = useMemo(() => {
    if (clusters.length <= 1) return undefined
    const turns = (detailData?.speakerBundle?.turns ?? []).filter((t) => !t.stale)
    if (turns.length === 0) return undefined
    const maxUs = Math.max(...turns.map((t) => t.endServiceUs ?? t.startServiceUs ?? 0), 1)
    const idxByCluster = new Map<string, number>()
    clusters.forEach((c, i) => idxByCluster.set(c.id, i))
    return turns
      .filter((t) => t.speakerClusterId)
      .map((t) => {
        const startUs = t.startServiceUs ?? 0
        const endUs = t.endServiceUs ?? startUs
        return {
          startRatio: Math.max(0, Math.min(1, startUs / maxUs)),
          endRatio: Math.max(0, Math.min(1, endUs / maxUs)),
          color: speakerClusterColour(idxByCluster.get(t.speakerClusterId!) ?? 0)
        }
      })
  }, [clusters, detailData?.speakerBundle?.turns])

  const liveLogItems = useMemo(
    () =>
      buildLiveLogItems({
        events: serviceEvents,
        factOccurrences: detailData?.factOccurrences ?? [],
        alignmentPairs: detailData?.alignmentPairs ?? []
      }),
    [serviceEvents, detailData?.factOccurrences, detailData?.alignmentPairs]
  )

  const hasSongs = useMemo(
    () => liveLogItems.some((i) => i.status === 'displayed' && i.contentType === 'songs'),
    [liveLogItems]
  )

  const playbackUri = detailData?.speakerBundle?.playbackUri ?? null

  const seekToServiceUs = useCallback(
    (startServiceUs: number) => {
      if (!playbackUri) return
      const bundle = detailData?.speakerBundle
      const resolved = resolveAudioSeekSeconds({
        targetServiceUs: startServiceUs,
        serviceTimeOriginUs: bundle?.recordingOriginUs,
        sampleRate: bundle?.recordingSampleRate,
        clockMappingSegments: bundle?.clockMappingSegments
      })
      setSeekSeconds(resolved ?? Math.max(0, startServiceUs / 1_000_000))
      setSeekRequestId((n) => n + 1)
    },
    [playbackUri, detailData?.speakerBundle]
  )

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
    async (patch: { title?: string; series?: string | null; serviceType?: string | null }) => {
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

  const handleRenameCluster = useCallback(
    async (clusterId: string, name: string) => {
      const api = window.api?.speakerIdentity
      const diarizationRunId = detailData?.speakerBundle?.diarizationRun?.id
      if (
        !selectedServiceRunId ||
        !diarizationRunId ||
        !api?.createParticipant ||
        !api?.appendAssignment
      ) {
        toast('Speaker naming unavailable', 'warning')
        return
      }
      const pRes = await api.createParticipant({
        serviceRunId: selectedServiceRunId,
        kind: 'ANONYMOUS',
        displayLabel: name
      })
      if (!pRes?.success || !pRes.data) {
        toast('Could not save speaker name', 'warning')
        return
      }
      const assignRes = await api.appendAssignment({
        serviceRunId: selectedServiceRunId,
        diarizationRunId,
        serviceParticipantId: pRes.data.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId
      })
      if (!assignRes?.success) {
        toast('Could not assign speaker name', 'warning')
        return
      }
      setClusterNames((prev) => {
        const next = new Map(prev)
        next.set(clusterId, name)
        return next
      })
      toast(`Renamed speaker to ${name}`, 'success')
    },
    [selectedServiceRunId, detailData?.speakerBundle?.diarizationRun?.id, toast]
  )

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

  const handleCopyRecap = useCallback(async () => {
    if (!activeSummary) return
    const recap = formatServiceRecap({
      title: archiveServiceTitle(activeSummary),
      dateLabel: formatArchiveDate(activeSummary.startedAt),
      series: activeSummary.series,
      serviceType: activeSummary.serviceType,
      summaryText: summaryText || null,
      liveLog: collapseConsecutiveVerses(liveLogItems),
      highlightedQuotes: highlightedSegments.map((s) => s.text)
    })
    try {
      await copyPlainText(recap)
      toast('Recap copied to clipboard', 'success')
    } catch {
      toast('Could not copy recap', 'warning')
    }
  }, [activeSummary, summaryText, liveLogItems, highlightedSegments, toast])

  const speakerLabelForSegment = useCallback(
    (segmentId: string): string | null => {
      const turn = turnsBySegmentId.get(segmentId)
      if (!turn?.speakerClusterId) return null
      return effectiveClusterNames.get(turn.speakerClusterId) ?? null
    },
    [turnsBySegmentId, effectiveClusterNames]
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
      await window.api?.serviceNotes?.regenerateSection?.(selectedServiceRunId, [])
      const res = await window.api?.serviceNotes?.getCurrent?.(selectedServiceRunId)
      if (res?.success && res.data?.document?.sections) {
        setSummaryText(extractNoteSummaryText(res.data.document.sections))
      }
    } finally {
      setSummaryBusy(false)
    }
  }, [selectedServiceRunId, slmConnected])

  return (
    <div
      ref={workspaceRef}
      className={`flex ${compact ? 'flex-col' : ''} h-full min-h-0 w-full overflow-hidden bg-background-primary text-text-primary`}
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
      {/* Zone 1: Collapsible Left Sidebar — Past Services */}
      {showList && (
        <aside
          className={`flex min-h-0 ${compact ? 'w-full flex-1' : 'h-full w-64 shrink-0 border-r'} flex-col border-border-subtle bg-background-elevated/30`}
          data-testid="archive-sidebar"
        >
          <div className="flex shrink-0 flex-col gap-2 border-b border-border-subtle p-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Past Services
              </span>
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

          <ArchiveServiceList
            services={filteredServices}
            loading={servicesLoading}
            error={servicesError}
            selectedServiceRunId={selectedServiceRunId}
            onSelect={(id) => {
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
              slmConnected={slmConnected}
              hasSongs={hasSongs}
              hasTranscript={segments.length > 0}
              onToggleLeft={() => setLeftCollapsed((v) => !v)}
              onToggleRight={() => setRightCollapsed((v) => !v)}
              onUpdateMetadata={handleUpdateMetadata}
              onCopyRecap={() => void handleCopyRecap()}
              onExportSongReportCsv={() =>
                downloadTextFile('song-report.csv', formatSongReportCsv(serviceEvents), 'text/csv')
              }
              onExportTranscriptMd={() =>
                downloadTextFile(
                  'transcript.md',
                  formatRawTranscriptMarkdown({
                    title: archiveServiceTitle(activeSummary),
                    dateLabel: formatArchiveDate(activeSummary.startedAt),
                    segments,
                    speakerLabelForSegment
                  }),
                  'text/markdown'
                )
              }
              onExportTranscriptJson={() =>
                downloadTextFile(
                  'transcript.json',
                  formatRawTranscriptJson({
                    serviceRunId: activeSummary.serviceRunId,
                    title: archiveServiceTitle(activeSummary),
                    dateLabel: formatArchiveDate(activeSummary.startedAt),
                    segments,
                    speakerLabelForSegment
                  }),
                  'application/json'
                )
              }
              onOpenAiSettings={() => onOpenSettings?.('ai')}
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
                    : 'flex min-h-0 min-w-0 flex-1 flex-col bg-background-primary'
                }
              >
                {playbackUri && detectedSpeakerCount !== null && (
                  <p role="status" className="shrink-0 px-md py-xs text-xs text-text-secondary">
                    {detectedSpeakerCount === 0
                      ? 'No speakers identified.'
                      : detectedSpeakerCount === 1
                        ? '1 speaker detected'
                        : detectedSpeakerCount + ' speakers detected'}
                  </p>
                )}
                {playbackUri && !detectedSpeakerCount && (
                  <SpeakerDetectionPrompt
                    hasRecording
                    manual={speakerRun?.profileId === 'manual_baseline'}
                    busy={Boolean(transcribingRunId || detectingRunId)}
                    detecting={detectingRunId === selectedServiceRunId}
                    onDetect={() => void detect()}
                  />
                )}
                <SyncedTranscriptPane
                  key={`transcript-${activeSummary.serviceRunId}`}
                  segments={segments}
                  hasAudio={Boolean(playbackUri)}
                  activeTimeSec={activeTimeSec}
                  highlightedIds={highlightedIds}
                  clusters={clusters}
                  turnsBySegmentId={turnsBySegmentId}
                  clusterDisplayNames={effectiveClusterNames}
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
                  onRenameCluster={handleRenameCluster}
                  onMergeClusters={handleMergeClusters}
                  onSplitSpeakerFromTurn={handleSplitSpeakerFromTurn}
                  jumpSegmentId={jumpSegmentId}
                  jumpRequestId={jumpRequestId}
                />
                <ServiceAudioPlayer
                  key={`audio-${activeSummary.serviceRunId}`}
                  hidden={compact && visiblePane !== 'transcript'}
                  playbackUri={playbackUri}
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
                  liveLogItems={liveLogItems}
                  hasAgenda={(detailData?.alignmentPairs?.length ?? 0) > 0}
                  slmConnected={slmConnected}
                  summaryText={summaryText}
                  summaryBusy={summaryBusy}
                  highlightedSegments={highlightedSegments}
                  markerNotes={markerNotes}
                  onJumpToMs={handleJumpToMs}
                  onSaveSummaryText={handleSaveSummaryText}
                  onRegenerateSummary={handleRegenerateSummary}
                  onOpenAiSettings={() => onOpenSettings?.('ai')}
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
    </div>
  )
}
