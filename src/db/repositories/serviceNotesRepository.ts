import { randomUUID } from 'crypto'
import { and, asc, desc, eq, ne } from 'drizzle-orm'
import { getDb } from '../db'
import {
  serviceNoteConflicts,
  serviceNoteOverrides,
  serviceNoteVersions,
  serviceRuns
} from '../schema'
import {
  buildNoteEvidencePacks,
  draftServiceNotes,
  exportNotesJson,
  exportNotesMarkdown,
  mergeNotesPolicy,
  matchPriorSection,
  regenerateNoteSections,
  reapplyNoteOverrides,
  validateNoteDocument,
  NOTES_CONFIG_VERSION,
  NOTES_FEATURE_ID,
  NOTES_TASK_ID,
  type BuildNotesResult,
  type NoteConflict,
  type NoteConflictKind,
  type NoteOverride,
  type NoteOverrideKind,
  type NoteVersion,
  type NoteVersionStatus,
  type NoteVersionSummary,
  type ServiceNoteDocument
} from '../../shared/serviceUnderstanding/notes'
import * as serviceFactsRepository from './serviceFactsRepository'
import * as serviceTimelineRepository from './serviceTimelineRepository'
import * as topicDetectionRepository from './topicDetectionRepository'
import * as transcriptRepository from './transcriptRepository'

export interface BuildNotesOptions {
  recordAnalysisRun?: boolean
  signal?: AbortSignal
}

export interface AppendNoteOverrideRepoInput {
  kind: NoteOverrideKind
  targetSectionId?: string | null
  targetClaimId?: string | null
  payload?: Record<string, unknown>
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Service notes cancelled')
    err.name = 'AbortError'
    throw err
  }
}

function tipTranscriptSegments<T extends { id: string; supersedesSegmentId: string | null }>(
  segments: readonly T[]
): T[] {
  const superseded = new Set<string>()
  for (const segment of segments) {
    if (segment.supersedesSegmentId) superseded.add(segment.supersedesSegmentId)
  }
  return segments.filter((segment) => !superseded.has(segment.id))
}

function mapVersion(row: typeof serviceNoteVersions.$inferSelect): NoteVersion {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    version: row.version,
    status: row.status as NoteVersionStatus,
    featureId: NOTES_FEATURE_ID,
    taskId: NOTES_TASK_ID,
    configVersion: row.configVersion,
    analysisRunId: row.analysisRunId ?? null,
    document: JSON.parse(row.documentJson) as ServiceNoteDocument,
    sourceHashes: JSON.parse(row.sourceHashesJson) as Record<string, string>,
    createdAt: row.createdAt
  }
}

function mapOverride(row: typeof serviceNoteOverrides.$inferSelect): NoteOverride {
  return {
    id: row.id,
    noteVersionId: row.noteVersionId,
    kind: row.kind as NoteOverrideKind,
    targetSectionId: row.targetSectionId ?? null,
    targetClaimId: row.targetClaimId ?? null,
    payload: JSON.parse(row.payloadJson) as Record<string, unknown>,
    createdAt: row.createdAt
  }
}

function mapConflict(row: typeof serviceNoteConflicts.$inferSelect): NoteConflict {
  return {
    id: row.id,
    overrideId: row.overrideId,
    kind: row.kind as NoteConflictKind,
    detail: row.detail,
    createdAt: row.createdAt
  }
}

function nextVersionNumber(serviceRunId: string): number {
  const db = getDb()
  const row = db
    .select({ maxVersion: serviceNoteVersions.version })
    .from(serviceNoteVersions)
    .where(eq(serviceNoteVersions.serviceRunId, serviceRunId))
    .orderBy(desc(serviceNoteVersions.version))
    .get()
  return (row?.maxVersion ?? 0) + 1
}

function listOverridesForRun(serviceRunId: string): NoteOverride[] {
  const db = getDb()
  return db
    .select()
    .from(serviceNoteOverrides)
    .where(eq(serviceNoteOverrides.serviceRunId, serviceRunId))
    .orderBy(asc(serviceNoteOverrides.createdAt))
    .all()
    .map(mapOverride)
}

function getNonSupersededVersion(serviceRunId: string): NoteVersion | null {
  const db = getDb()
  const row = db
    .select()
    .from(serviceNoteVersions)
    .where(
      and(
        eq(serviceNoteVersions.serviceRunId, serviceRunId),
        ne(serviceNoteVersions.status, 'SUPERSEDED')
      )
    )
    .orderBy(desc(serviceNoteVersions.version))
    .get()
  return row ? mapVersion(row) : null
}

async function startNotesAnalysisRun(
  serviceRunId: string,
  sourceHashes: Record<string, string>,
  regenerate = false
): Promise<string> {
  const analysis = await transcriptRepository.startAnalysisRun({
    serviceRunId,
    featureId: NOTES_FEATURE_ID,
    taskId: NOTES_TASK_ID,
    configVersion: NOTES_CONFIG_VERSION,
    schemaVersion: '1',
    sourceHashes: {
      ...sourceHashes,
      ...(regenerate ? { regenerate: 'true' } : {})
    }
  })
  return analysis.id
}

async function loadNotesInputs(serviceRunId: string): Promise<{
  timeline: Array<{
    id: string
    kind: string
    phase: string | null
    startServiceUs: number
    endServiceUs: number | null
  }>
  tipSegments: Awaited<ReturnType<typeof transcriptRepository.listSegments>>
  topics: Array<{
    id: string
    taxonomyId: string
    startServiceUs: number
    endServiceUs: number
  }>
  facts: Array<{
    id: string
    kind: string
    status: string
    startServiceUs: number
    endServiceUs: number
    payload: {
      label: string
      resourceId?: string | null
      quoteText?: string | null
    }
  }>
}> {
  const timeline = await serviceTimelineRepository.getCurrentTimeline(serviceRunId)
  const timelineSegments = (timeline?.segments ?? []).map((s) => ({
    id: s.id,
    kind: s.kind,
    phase: s.phase,
    startServiceUs: s.startServiceUs,
    endServiceUs: s.endServiceUs
  }))

  const session = await transcriptRepository.getSessionForRun(serviceRunId)
  let transcriptSegments =
    session != null ? await transcriptRepository.listSegments(session.id) : []
  transcriptSegments = tipTranscriptSegments(transcriptSegments)

  const topics = await topicDetectionRepository.getCurrentTopicDetection(serviceRunId)
  const facts = await serviceFactsRepository.getCurrentFactExtraction(serviceRunId)

  return {
    timeline: timelineSegments,
    tipSegments: transcriptSegments,
    topics: (topics?.occurrences ?? []).map((t) => ({
      id: t.id,
      taxonomyId: t.taxonomyId,
      startServiceUs: t.startServiceUs,
      endServiceUs: t.endServiceUs
    })),
    facts: (facts?.occurrences ?? []).map((f) => ({
      id: f.id,
      kind: f.kind,
      status: f.status,
      startServiceUs: f.startServiceUs,
      endServiceUs: f.endServiceUs,
      payload: {
        label: f.payload.label,
        resourceId: f.payload.resourceId,
        quoteText: f.payload.quoteText
      }
    }))
  }
}

function persistNoteVersion(input: {
  serviceRunId: string
  version: number
  status: NoteVersionStatus
  analysisRunId: string | null
  document: ServiceNoteDocument
  sourceHashes: Record<string, string>
  conflicts: Array<{ overrideId: string; kind: NoteConflictKind; detail: string }>
}): NoteVersion {
  const db = getDb()
  const versionId = randomUUID()
  const now = new Date()

  db.transaction((tx) => {
    tx.update(serviceNoteVersions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(serviceNoteVersions.serviceRunId, input.serviceRunId),
          ne(serviceNoteVersions.status, 'SUPERSEDED')
        )
      )
      .run()

    tx.insert(serviceNoteVersions)
      .values({
        id: versionId,
        serviceRunId: input.serviceRunId,
        version: input.version,
        status: input.status,
        featureId: NOTES_FEATURE_ID,
        taskId: NOTES_TASK_ID,
        configVersion: input.document.configVersion,
        analysisRunId: input.analysisRunId,
        documentJson: JSON.stringify(input.document),
        sourceHashesJson: JSON.stringify(input.sourceHashes),
        createdAt: now
      })
      .run()

    for (const conflict of input.conflicts) {
      tx.insert(serviceNoteConflicts)
        .values({
          id: randomUUID(),
          noteVersionId: versionId,
          overrideId: conflict.overrideId,
          kind: conflict.kind,
          detail: conflict.detail,
          createdAt: now
        })
        .run()
    }
  })

  const row = db
    .select()
    .from(serviceNoteVersions)
    .where(eq(serviceNoteVersions.id, versionId))
    .get()
  if (!row) throw new Error('Failed to persist service note version')
  return mapVersion(row)
}

function buildDocumentFromInputs(
  serviceRunId: string,
  inputs: Awaited<ReturnType<typeof loadNotesInputs>>,
  overrides: readonly NoteOverride[]
): { document: ServiceNoteDocument; allowlisted: string[]; sourceHashes: Record<string, string> } {
  const policy = mergeNotesPolicy()
  const packs = buildNoteEvidencePacks({
    timeline: inputs.timeline,
    topics: inputs.topics,
    facts: inputs.facts,
    tipSegments: inputs.tipSegments.map((s) => ({
      id: s.id,
      text: s.text,
      startServiceUs: s.startServiceUs,
      endServiceUs: s.endServiceUs
    })),
    policy
  })

  let document = draftServiceNotes({
    serviceRunId,
    packs,
    facts: inputs.facts,
    policy
  })

  document = reapplyNoteOverrides(document, overrides)

  const allowlisted = [...new Set(packs.flatMap((p) => p.allowlistedEvidenceIds))]
  const validation = validateNoteDocument({
    document,
    allowlistedEvidenceIds: allowlisted,
    facts: inputs.facts
  })
  if (!validation.ok) {
    const err = new Error(`Note validation failed: ${validation.errors.join('; ')}`)
    err.name = 'ValidationError'
    throw err
  }

  return {
    document,
    allowlisted,
    sourceHashes: {
      ...document.provenance.sourceHashes,
      allowlistedCount: String(allowlisted.length)
    }
  }
}

export async function buildAndPersistNotes(
  serviceRunId: string,
  options: BuildNotesOptions = {}
): Promise<BuildNotesResult> {
  throwIfAborted(options.signal)

  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const inputs = await loadNotesInputs(serviceRunId)
  throwIfAborted(options.signal)

  const overrides = listOverridesForRun(serviceRunId)
  let analysisRunId: string | null = null

  try {
    const built = buildDocumentFromInputs(serviceRunId, inputs, overrides)
    throwIfAborted(options.signal)

    if (options.recordAnalysisRun) {
      analysisRunId = await startNotesAnalysisRun(serviceRunId, built.sourceHashes)
    }

    throwIfAborted(options.signal)

    const version = persistNoteVersion({
      serviceRunId,
      version: nextVersionNumber(serviceRunId),
      status: 'DRAFT',
      analysisRunId,
      document: built.document,
      sourceHashes: built.sourceHashes,
      conflicts: []
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    return { version, conflicts: [] }
  } catch (err) {
    if (analysisRunId) {
      const status = err instanceof Error && err.name === 'AbortError' ? 'CANCELLED' : 'FAILED'
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, status, String(err))
        .catch(() => undefined)
    }
    // Failure / abort / validation: do not write a note version.
    throw err
  }
}

export async function getCurrentNotes(serviceRunId: string): Promise<NoteVersion | null> {
  return getNonSupersededVersion(serviceRunId)
}

export async function getAcceptedNotes(serviceRunId: string): Promise<NoteVersion | null> {
  const db = getDb()
  const row = db
    .select()
    .from(serviceNoteVersions)
    .where(
      and(
        eq(serviceNoteVersions.serviceRunId, serviceRunId),
        eq(serviceNoteVersions.status, 'ACCEPTED')
      )
    )
    .orderBy(desc(serviceNoteVersions.version))
    .get()
  return row ? mapVersion(row) : null
}

export async function listNoteOverrides(serviceRunId: string): Promise<NoteOverride[]> {
  return listOverridesForRun(serviceRunId)
}

export async function listNoteConflicts(noteVersionId: string): Promise<NoteConflict[]> {
  const db = getDb()
  return db
    .select()
    .from(serviceNoteConflicts)
    .where(eq(serviceNoteConflicts.noteVersionId, noteVersionId))
    .orderBy(asc(serviceNoteConflicts.createdAt))
    .all()
    .map(mapConflict)
}

export async function getNoteSummary(serviceRunId: string): Promise<NoteVersionSummary | null> {
  const current = getNonSupersededVersion(serviceRunId)
  if (!current) return null
  const claimCount = current.document.sections.reduce(
    (n, s) => n + s.blocks.filter((b) => b.kind === 'claim').length,
    0
  )
  const overrideCount = listOverridesForRun(serviceRunId).length
  const conflictCount = (await listNoteConflicts(current.id)).length
  return {
    noteVersionId: current.id,
    serviceRunId,
    version: current.version,
    status: current.status,
    sectionCount: current.document.sections.length,
    claimCount,
    overrideCount,
    conflictCount
  }
}

function loadVersionByNumber(serviceRunId: string, versionNumber: number): NoteVersion | null {
  const db = getDb()
  const row = db
    .select()
    .from(serviceNoteVersions)
    .where(
      and(
        eq(serviceNoteVersions.serviceRunId, serviceRunId),
        eq(serviceNoteVersions.version, versionNumber)
      )
    )
    .get()
  return row ? mapVersion(row) : null
}

/**
 * Restore one section from a prior immutable version onto the current DRAFT document.
 * Matches by section id / packId / overlapping window / level (same as regenerator).
 */
function applyRevertSection(
  current: NoteVersion,
  targetSectionId: string,
  fromVersionNumber: number
): ServiceNoteDocument {
  const source = loadVersionByNumber(current.serviceRunId, fromVersionNumber)
  if (!source) throw new Error(`Note version ${fromVersionNumber} not found`)

  const currentSection = current.document.sections.find((s) => s.id === targetSectionId)
  if (!currentSection) throw new Error('Target section not found in current notes')

  const sourceSection =
    source.document.sections.find((s) => s.id === targetSectionId) ??
    matchPriorSection(source.document.sections, currentSection, new Set())
  if (!sourceSection) throw new Error('Target section not found in source version')

  return {
    ...current.document,
    status: 'DRAFT',
    sections: current.document.sections.map((section) =>
      section.id === targetSectionId ? structuredClone(sourceSection) : section
    )
  }
}

export async function appendNoteOverride(
  serviceRunId: string,
  input: AppendNoteOverrideRepoInput
): Promise<NoteOverride> {
  const current = getNonSupersededVersion(serviceRunId)
  if (!current) throw new Error('No current note version to override')

  const db = getDb()
  const id = randomUUID()
  const now = new Date()
  const payload = input.payload ?? {}
  db.insert(serviceNoteOverrides)
    .values({
      id,
      serviceRunId,
      noteVersionId: current.id,
      kind: input.kind,
      targetSectionId: input.targetSectionId ?? null,
      targetClaimId: input.targetClaimId ?? null,
      payloadJson: JSON.stringify(payload),
      createdAt: now
    })
    .run()

  // Apply mutable review ops onto the current DRAFT document in-place when still DRAFT.
  if (current.status === 'DRAFT' && input.kind !== 'accept') {
    let nextDoc: ServiceNoteDocument
    if (input.kind === 'revert_section') {
      if (!input.targetSectionId) {
        throw new Error('revert_section requires targetSectionId')
      }
      const fromVersion =
        typeof payload.fromVersion === 'number' && Number.isInteger(payload.fromVersion)
          ? payload.fromVersion
          : current.version - 1
      if (fromVersion < 1) {
        throw new Error('No prior version to revert section from')
      }
      nextDoc = applyRevertSection(current, input.targetSectionId, fromVersion)
    } else {
      const override: NoteOverride = {
        id,
        noteVersionId: current.id,
        kind: input.kind,
        targetSectionId: input.targetSectionId ?? null,
        targetClaimId: input.targetClaimId ?? null,
        payload,
        createdAt: now
      }
      nextDoc = reapplyNoteOverrides(current.document, [override])
    }
    db.update(serviceNoteVersions)
      .set({ documentJson: JSON.stringify(nextDoc) })
      .where(eq(serviceNoteVersions.id, current.id))
      .run()
  }

  const row = db.select().from(serviceNoteOverrides).where(eq(serviceNoteOverrides.id, id)).get()
  if (!row) throw new Error('Failed to persist note override')
  return mapOverride(row)
}

export async function acceptNotes(serviceRunId: string): Promise<NoteVersion> {
  const current = getNonSupersededVersion(serviceRunId)
  if (!current) throw new Error('No current note version to accept')
  if (current.status === 'ACCEPTED') return current

  const db = getDb()
  const acceptedDoc: ServiceNoteDocument = {
    ...current.document,
    status: 'ACCEPTED'
  }
  const overrideId = randomUUID()
  const now = new Date()
  db.transaction((tx) => {
    tx.update(serviceNoteVersions)
      .set({
        status: 'ACCEPTED',
        documentJson: JSON.stringify(acceptedDoc)
      })
      .where(eq(serviceNoteVersions.id, current.id))
      .run()
    tx.insert(serviceNoteOverrides)
      .values({
        id: overrideId,
        serviceRunId,
        noteVersionId: current.id,
        kind: 'accept',
        targetSectionId: null,
        targetClaimId: null,
        payloadJson: '{}',
        createdAt: now
      })
      .run()
  })

  const accepted = getNonSupersededVersion(serviceRunId)
  if (!accepted) throw new Error('Failed to accept notes')
  return accepted
}

export async function regenerateSection(
  serviceRunId: string,
  sectionIds: string[],
  options: BuildNotesOptions = {}
): Promise<BuildNotesResult> {
  throwIfAborted(options.signal)
  const prior = getNonSupersededVersion(serviceRunId)
  if (!prior) throw new Error('No current note version to regenerate')

  const inputs = await loadNotesInputs(serviceRunId)
  throwIfAborted(options.signal)

  const policy = mergeNotesPolicy()
  const packs = buildNoteEvidencePacks({
    timeline: inputs.timeline,
    topics: inputs.topics,
    facts: inputs.facts,
    tipSegments: inputs.tipSegments.map((s) => ({
      id: s.id,
      text: s.text,
      startServiceUs: s.startServiceUs,
      endServiceUs: s.endServiceUs
    })),
    policy
  })

  const overrides = listOverridesForRun(serviceRunId)
  const { document } = regenerateNoteSections({
    priorDocument: prior.document,
    sectionIds,
    packs,
    facts: inputs.facts,
    policy,
    overrides
  })

  const allowlisted = [...new Set(packs.flatMap((p) => p.allowlistedEvidenceIds))]
  const validation = validateNoteDocument({
    document,
    allowlistedEvidenceIds: allowlisted,
    facts: inputs.facts
  })
  if (!validation.ok) {
    const err = new Error(`Note validation failed: ${validation.errors.join('; ')}`)
    err.name = 'ValidationError'
    throw err
  }

  throwIfAborted(options.signal)

  let analysisRunId: string | null = null
  try {
    if (options.recordAnalysisRun) {
      analysisRunId = await startNotesAnalysisRun(
        serviceRunId,
        document.provenance.sourceHashes,
        true
      )
    }
    throwIfAborted(options.signal)

    const version = persistNoteVersion({
      serviceRunId,
      version: nextVersionNumber(serviceRunId),
      status: 'DRAFT',
      analysisRunId,
      document,
      sourceHashes: document.provenance.sourceHashes,
      conflicts: []
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }
    return { version, conflicts: [] }
  } catch (err) {
    if (analysisRunId) {
      const status = err instanceof Error && err.name === 'AbortError' ? 'CANCELLED' : 'FAILED'
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, status, String(err))
        .catch(() => undefined)
    }
    throw err
  }
}

export async function revertToVersion(
  serviceRunId: string,
  versionNumber: number
): Promise<NoteVersion> {
  const db = getDb()
  const row = db
    .select()
    .from(serviceNoteVersions)
    .where(
      and(
        eq(serviceNoteVersions.serviceRunId, serviceRunId),
        eq(serviceNoteVersions.version, versionNumber)
      )
    )
    .get()
  if (!row) throw new Error('Note version not found')

  const prior = mapVersion(row)
  const restoredDoc: ServiceNoteDocument = {
    ...prior.document,
    status: 'DRAFT'
  }

  return persistNoteVersion({
    serviceRunId,
    version: nextVersionNumber(serviceRunId),
    status: 'DRAFT',
    analysisRunId: null,
    document: restoredDoc,
    sourceHashes: {
      ...prior.sourceHashes,
      revertedFromVersion: String(versionNumber)
    },
    conflicts: []
  })
}

export async function exportMarkdown(serviceRunId: string): Promise<string> {
  const current = getNonSupersededVersion(serviceRunId)
  if (!current) throw new Error('No notes to export')
  return exportNotesMarkdown(current.document)
}

export async function exportJson(serviceRunId: string): Promise<string> {
  const current = getNonSupersededVersion(serviceRunId)
  if (!current) throw new Error('No notes to export')
  return exportNotesJson(current.document)
}
