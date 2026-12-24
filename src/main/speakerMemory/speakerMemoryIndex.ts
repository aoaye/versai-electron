import { parseCanonicalVerseId } from '../../shared/retrieval/canonicalRef'
import { and, desc, eq } from 'drizzle-orm'
import { getDb } from '../../db/db'
import {
  diarizationRuns,
  persons,
  serviceFactOccurrences,
  serviceFactVersions,
  serviceParticipants,
  serviceRuns,
  serviceTimelineSegments,
  serviceTimelineVersions,
  speakerAssignments,
  speakerClusters,
  speakerTurns
} from '../../db/schema'
import type { FactOccurrencePayload } from '../../shared/serviceUnderstanding/facts/types'
import { loadRunClusterCentroids } from '../speakerDiarization/clusterCentroidStore'

export interface HabitualScriptureEntry {
  readonly canonicalVerseId: string
  readonly spanEndVerseId: string
  readonly referenceLabel: string
  readonly phaseKey: string | null
  readonly priorServiceCount: number
  readonly lastUsedAtMs: number
}

export interface SpeakerMemoryProfile {
  readonly speakerKey: string
  readonly speakerLabel: string
  readonly centroids: readonly Float32Array[]
  readonly scriptures: readonly HabitualScriptureEntry[]
}

export interface SpeakerMemoryIndex {
  readonly profiles: ReadonlyMap<string, SpeakerMemoryProfile>
  readonly minPriorServices: number
}

export interface BuildSpeakerMemoryIndexOptions {
  readonly centroidsDir?: string
  readonly minPriorServices?: number
  readonly resolveCanonicalIds?: (label: string) => string[]
}

function normalizePhaseKey(phase: string | null | undefined): string | null {
  if (!phase) return null
  const trimmed = phase.trim().toLowerCase()
  return trimmed.length > 0 ? trimmed : null
}

function formatClusterFallbackLabel(label: string): string {
  const m = /^speaker_(\d+)$/.exec(label)
  if (m) return `Speaker ${m[1]}`
  return 'Recurring Speaker'
}

interface MutableHabitualAgg {
  canonicalVerseId: string
  spanEndVerseId: string
  referenceLabel: string
  phaseKey: string | null
  serviceRunIds: Set<string>
  lastUsedAtMs: number
}

/**
 * Builds an in-memory local index of recurring speakers (voiceprint centroids
 * + optional reviewed Person names) and the scriptures they have displayed
 * across `>= minPriorServices` completed services.
 */
export function buildSpeakerMemoryIndex(
  options: BuildSpeakerMemoryIndexOptions = {}
): SpeakerMemoryIndex {
  const minPriorServices = options.minPriorServices ?? 2
  const db = getDb()

  const endedRuns = db
    .select({ id: serviceRuns.id, endedAt: serviceRuns.endedAt, startedAt: serviceRuns.startedAt })
    .from(serviceRuns)
    .where(eq(serviceRuns.status, 'ENDED'))
    .all()

  const activePersons = new Map<string, string>()
  for (const p of db.select().from(persons).all()) {
    if (p.status === 'ACTIVE') {
      activePersons.set(p.id, p.displayName)
    }
  }

  const centroidsBySpeaker = new Map<string, Float32Array[]>()
  const labelBySpeaker = new Map<string, string>()
  const scriptureAggBySpeaker = new Map<string, Map<string, MutableHabitualAgg>>()

  for (const run of endedRuns) {
    const diarRun = db
      .select()
      .from(diarizationRuns)
      .where(
        and(
          eq(diarizationRuns.serviceRunId, run.id),
          eq(diarizationRuns.versionStatus, 'CURRENT'),
          eq(diarizationRuns.status, 'COMPLETE')
        )
      )
      .orderBy(desc(diarizationRuns.version))
      .get()
    if (!diarRun) continue

    const centroidFile = loadRunClusterCentroids(diarRun.id, options.centroidsDir)
    if (!centroidFile || centroidFile.clusters.length === 0) continue

    const clusters = db
      .select()
      .from(speakerClusters)
      .where(eq(speakerClusters.diarizationRunId, diarRun.id))
      .all()
    const clusterByLabel = new Map(clusters.map((c) => [c.label, c]))
    const clusterById = new Map(clusters.map((c) => [c.id, c]))

    // Resolve non-superseded cluster-level assignments -> Person.
    const allAssignments = db
      .select()
      .from(speakerAssignments)
      .where(eq(speakerAssignments.diarizationRunId, diarRun.id))
      .all()
    const supersededIds = new Set(
      allAssignments
        .map((a) => a.supersedesAssignmentId)
        .filter((id): id is string => typeof id === 'string')
    )
    const participantRows = db
      .select()
      .from(serviceParticipants)
      .where(eq(serviceParticipants.serviceRunId, run.id))
      .all()
    const participantById = new Map(participantRows.map((p) => [p.id, p]))

    const personByClusterId = new Map<string, { personId: string; displayName: string }>()
    for (const a of allAssignments) {
      if (supersededIds.has(a.id) || a.scope !== 'CLUSTER' || !a.speakerClusterId) continue
      const part = participantById.get(a.serviceParticipantId)
      // Service Review links are display metadata, even on pre-425 recordings
      // with old centroid files. Never turn a directory choice into recognition.
      if (!part?.personId || part.reviewOnly) continue
      const displayName = activePersons.get(part.personId)
      if (!displayName) continue
      personByClusterId.set(a.speakerClusterId, { personId: part.personId, displayName })
    }

    const speakerKeyByClusterId = new Map<string, string>()
    const speakerKeysInRun = new Set<string>()
    for (const cEntry of centroidFile.clusters) {
      if (cEntry.vector.length === 0 || cEntry.clusterLabel === 'cluster_worship_song') continue
      const dbCluster = clusterByLabel.get(cEntry.clusterLabel)
      const assignedPerson = dbCluster ? personByClusterId.get(dbCluster.id) : undefined
      const speakerKey = assignedPerson
        ? `person:${assignedPerson.personId}`
        : `cluster:${cEntry.clusterLabel}`
      const speakerLabel =
        assignedPerson?.displayName ?? formatClusterFallbackLabel(cEntry.clusterLabel)

      const vec = Float32Array.from(cEntry.vector)
      const existingVecs = centroidsBySpeaker.get(speakerKey) ?? []
      existingVecs.push(vec)
      centroidsBySpeaker.set(speakerKey, existingVecs)
      if (assignedPerson || !labelBySpeaker.has(speakerKey)) {
        labelBySpeaker.set(speakerKey, speakerLabel)
      }
      if (dbCluster) {
        speakerKeyByClusterId.set(dbCluster.id, speakerKey)
      }
      speakerKeysInRun.add(speakerKey)
    }

    if (speakerKeysInRun.size === 0) continue

    const factVersion = db
      .select()
      .from(serviceFactVersions)
      .where(eq(serviceFactVersions.serviceRunId, run.id))
      .orderBy(desc(serviceFactVersions.version))
      .get()
    if (!factVersion) continue

    const displayedScriptures = db
      .select()
      .from(serviceFactOccurrences)
      .where(
        and(
          eq(serviceFactOccurrences.versionId, factVersion.id),
          eq(serviceFactOccurrences.kind, 'DISPLAYED_SCRIPTURE')
        )
      )
      .all()
      .filter((o) => o.status !== 'DISMISSED')
    if (displayedScriptures.length === 0) continue

    const timelineVersion = db
      .select()
      .from(serviceTimelineVersions)
      .where(eq(serviceTimelineVersions.serviceRunId, run.id))
      .orderBy(desc(serviceTimelineVersions.version))
      .get()
    const timelineSegs = timelineVersion
      ? db
          .select()
          .from(serviceTimelineSegments)
          .where(eq(serviceTimelineSegments.timelineVersionId, timelineVersion.id))
          .all()
      : []

    const turns = db
      .select()
      .from(speakerTurns)
      .where(eq(speakerTurns.diarizationRunId, diarRun.id))
      .all()
      .filter((t) => !t.stale)

    const usedAtMs = (run.endedAt ?? run.startedAt).getTime()

    for (const occ of displayedScriptures) {
      let payload: FactOccurrencePayload
      try {
        payload = JSON.parse(occ.payloadJson) as FactOccurrencePayload
      } catch {
        continue
      }
      const rawLabel = payload.label?.trim()
      if (!rawLabel) continue
      let canonicalIds = payload.canonicalIds ?? []
      if (canonicalIds.length === 0 && options.resolveCanonicalIds) {
        canonicalIds = options.resolveCanonicalIds(rawLabel)
      }
      // Memory cards carry just two endpoints. Do not invent intervening verses.
      // Across chapters the index lacks translation-specific chapter lengths.
      if (!Array.isArray(canonicalIds) || !canonicalIds.length) continue
      const first = parseCanonicalVerseId(String(canonicalIds[0]).replaceAll(':', '.'))
      if (
        !first ||
        !canonicalIds.every((id, i) => {
          if (typeof id !== 'string') return false
          const part = parseCanonicalVerseId(id.replaceAll(':', '.'))
          return (
            part?.bookId === first.bookId &&
            part.chapter === first.chapter &&
            part.verse === first.verse + i
          )
        })
      )
        continue
      const canonicalVerseId = canonicalIds[0]
      if (!canonicalVerseId) continue
      const spanEndVerseId = canonicalIds[canonicalIds.length - 1] ?? canonicalVerseId

      const matchingSeg = timelineSegs.find(
        (seg) =>
          seg.startServiceUs <= occ.startServiceUs &&
          (seg.endServiceUs == null || occ.startServiceUs <= seg.endServiceUs)
      )
      const phaseKey = normalizePhaseKey(matchingSeg?.phase)

      // Identify speakers active around this scripture display.
      const matchedSpeakers = new Set<string>()
      let groupSpeech = false
      for (const turn of turns) {
        if (turn.startServiceUs == null || turn.endServiceUs == null) {
          continue
        }
        const overlapsWindow =
          turn.startServiceUs <= occ.endServiceUs + 5_000_000 &&
          turn.endServiceUs >= occ.startServiceUs - 15_000_000
        if (!overlapsWindow) continue
        if (turn.overlap) {
          groupSpeech = true
          continue
        }
        if (!turn.speakerClusterId) continue
        const key = speakerKeyByClusterId.get(turn.speakerClusterId)
        if (key) matchedSpeakers.add(key)
        else {
          const fallbackCluster = clusterById.get(turn.speakerClusterId)
          if (fallbackCluster && fallbackCluster.label !== 'cluster_worship_song') {
            const k = `cluster:${fallbackCluster.label}`
            if (speakerKeysInRun.has(k)) matchedSpeakers.add(k)
          }
        }
      }
      if (!groupSpeech && matchedSpeakers.size === 0 && speakerKeysInRun.size === 1) {
        for (const k of speakerKeysInRun) matchedSpeakers.add(k)
      }

      for (const speakerKey of matchedSpeakers) {
        const aggMap =
          scriptureAggBySpeaker.get(speakerKey) ?? new Map<string, MutableHabitualAgg>()
        scriptureAggBySpeaker.set(speakerKey, aggMap)
        const aggKey = `${phaseKey ?? '*'}::${canonicalVerseId}..${spanEndVerseId}`
        const existing = aggMap.get(aggKey)
        if (existing) {
          existing.serviceRunIds.add(run.id)
          existing.lastUsedAtMs = Math.max(existing.lastUsedAtMs, usedAtMs)
        } else {
          aggMap.set(aggKey, {
            canonicalVerseId,
            spanEndVerseId,
            referenceLabel: rawLabel,
            phaseKey,
            serviceRunIds: new Set([run.id]),
            lastUsedAtMs: usedAtMs
          })
        }
      }
    }
  }

  const profiles = new Map<string, SpeakerMemoryProfile>()
  for (const [speakerKey, aggMap] of scriptureAggBySpeaker.entries()) {
    const centroids = centroidsBySpeaker.get(speakerKey)
    if (!centroids || centroids.length === 0) continue

    const habitual: HabitualScriptureEntry[] = []
    for (const agg of aggMap.values()) {
      if (agg.serviceRunIds.size < minPriorServices) continue
      habitual.push({
        canonicalVerseId: agg.canonicalVerseId,
        spanEndVerseId: agg.spanEndVerseId,
        referenceLabel: agg.referenceLabel,
        phaseKey: agg.phaseKey,
        priorServiceCount: agg.serviceRunIds.size,
        lastUsedAtMs: agg.lastUsedAtMs
      })
    }
    if (habitual.length === 0) continue

    profiles.set(speakerKey, {
      speakerKey,
      speakerLabel: labelBySpeaker.get(speakerKey) ?? 'Recurring Speaker',
      centroids,
      scriptures: habitual
    })
  }

  return { profiles, minPriorServices }
}

/**
 * Ranks a recurring speaker's habitual scriptures, prioritizing exact
 * service-phase matches before general habitual passages.
 */
export function rankMemoryScriptures(input: {
  index: SpeakerMemoryIndex
  speakerKey: string
  currentPhase?: string | null
  maxResults?: number
}): HabitualScriptureEntry[] {
  const profile = input.index.profiles.get(input.speakerKey)
  if (!profile) return []
  const normalizedPhase = normalizePhaseKey(input.currentPhase)
  const sorted = [...profile.scriptures].sort((a, b) => {
    const aPhaseMatch = normalizedPhase !== null && a.phaseKey === normalizedPhase ? 1 : 0
    const bPhaseMatch = normalizedPhase !== null && b.phaseKey === normalizedPhase ? 1 : 0
    if (aPhaseMatch !== bPhaseMatch) return bPhaseMatch - aPhaseMatch
    if (a.priorServiceCount !== b.priorServiceCount) {
      return b.priorServiceCount - a.priorServiceCount
    }
    return b.lastUsedAtMs - a.lastUsedAtMs
  })
  return sorted.slice(0, input.maxResults ?? 3)
}
