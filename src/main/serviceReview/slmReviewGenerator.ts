import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq } from 'drizzle-orm'
import { getDb, getSqlite } from '../../db/db'
import {
  bibleTranslations,
  bibleVerses,
  serviceEvents,
  serviceNoteVersions,
  serviceRuns
} from '../../db/schema'
import {
  listExistingSeriesNames,
  getArchivedServiceSummary
} from '../../db/repositories/serviceArchiveRepository'
import { getSessionForRun, listSegments } from '../../db/repositories/transcriptRepository'
import { parseReference } from '../../shared/scriptureReference'
import { createReviewClock } from '../../shared/serviceReview/dualClock'
import { buildLiveLogItems } from '../../shared/serviceReview/liveLog'
import { reviewMarkersForExport } from '../../shared/serviceReview/reviewExports'
import {
  chunkTranscriptForSlm,
  formatSlmStudyGuideMarkdown,
  formatSlmSummaryMarkdown,
  formatSlmYouTubeChapters,
  parseSlmReviewResponse,
  SLM_REVIEW_SECTION_ID,
  SLM_REVIEW_SOURCE_KEY,
  type HydratedScriptureRef,
  type SlmServiceReviewOutput
} from '../../shared/serviceReview/slmReview'
import {
  NOTES_CONFIG_VERSION,
  NOTES_FEATURE_ID,
  NOTES_TASK_ID,
  type ServiceNoteDocument
} from '../../shared/serviceUnderstanding/notes'
import type { ServiceEvent } from '../../shared/serviceEvents'
import { bookResolver } from '../knowledgeGraph/graphIngestion'
import {
  getStructuredGenerationEngine,
  getStructuredGenerationModelManager
} from '../structuredGeneration/driver'
import { getStructuredGenerationModelManifest } from '../structuredGeneration/modelManifest'
import { createStructuredGenerationRuntime } from '../structuredGeneration/runtime/createRuntime'
import { getAppSettings } from '../store'

export const SLM_REQUIRED_MESSAGE =
  'A connected local AI model is required to generate service summaries, tags, study guides, and AI YouTube chapters. Open Settings → AI & Intelligence to install and activate a model.'

export interface SlmGeneratedReviewBundle {
  modelId: string
  review: SlmServiceReviewOutput
  summaryMarkdown: string
  studyGuideMarkdown: string
  chaptersText: string | null
  chaptersError: string | null
  noteVersionId: string
}

function hydrateScriptures(
  references: readonly string[],
  preferredTranslationId?: string | null
): HydratedScriptureRef[] {
  const db = getDb()
  const translations = db.select().from(bibleTranslations).all()
  if (translations.length === 0) {
    return references.map((reference) => ({ reference, translation: null, text: null }))
  }
  const activeTranslation =
    (preferredTranslationId
      ? translations.find((t) => t.id === preferredTranslationId)
      : undefined) ?? translations[0]!
  const resolveBook = bookResolver(getSqlite())
  const out: HydratedScriptureRef[] = []
  const seen = new Set<string>()
  for (const rawRef of references) {
    const cleanRef = rawRef.replace(/\s+/gu, ' ').trim()
    if (!cleanRef) continue
    const key = cleanRef.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const segments = parseReference(cleanRef, resolveBook)
    if (!segments || segments.length === 0) {
      out.push({ reference: cleanRef, translation: activeTranslation.id, text: null })
      continue
    }
    const verseTexts: string[] = []
    for (const seg of segments) {
      if (seg.start == null) continue
      const end = seg.end ?? seg.start
      for (let v = seg.start; v <= Math.min(end, seg.start + 50); v++) {
        const row = db
          .select({ text: bibleVerses.text })
          .from(bibleVerses)
          .where(
            and(
              eq(bibleVerses.translationId, activeTranslation.id),
              eq(bibleVerses.bookNumber, seg.bookNumber),
              eq(bibleVerses.chapter, seg.chapter),
              eq(bibleVerses.verse, v)
            )
          )
          .get()
        if (row?.text?.trim()) {
          verseTexts.push(`${v} ${row.text.trim()}`)
        }
      }
    }
    out.push({
      reference: cleanRef,
      translation: activeTranslation.id,
      text: verseTexts.length ? verseTexts.join(' ') : null
    })
  }
  return out
}

function loadServiceEventsForRun(serviceRunId: string): ServiceEvent[] {
  const rows = getDb()
    .select()
    .from(serviceEvents)
    .where(eq(serviceEvents.serviceRunId, serviceRunId))
    .orderBy(asc(serviceEvents.sequence))
    .all()
  return rows.map((r) => ({
    id: r.id,
    serviceRunId: r.serviceRunId,
    sequence: r.sequence,
    eventType: r.eventType as ServiceEvent['eventType'],
    dataLevel: r.dataLevel as ServiceEvent['dataLevel'],
    source: r.source as ServiceEvent['source'],
    observedAt: r.observedAt,
    confidence: r.confidence ?? null,
    parentEventId: r.parentEventId ?? null,
    startMs: r.startMs,
    endMs: r.endMs ?? null,
    payload: JSON.parse(r.payloadJson) as ServiceEvent['payload'],
    supersedesEventId: r.supersedesEventId ?? null,
    createdAt: r.createdAt
  }))
}

interface LoadedSlmSession {
  modelId: string
  generate: (
    promptSystem: string,
    promptUser: string,
    maxOutputTokens: number,
    taskId?: 'note-chunk-draft' | 'note-sermon-consolidate'
  ) => Promise<string>
}

async function openActiveSlmSession(): Promise<LoadedSlmSession> {
  const manager = await getStructuredGenerationModelManager()
  const activeModelId = manager.getActiveModelId()
  if (!activeModelId || activeModelId === 'deterministic-parser') {
    throw new Error(SLM_REQUIRED_MESSAGE)
  }
  const manifest = getStructuredGenerationModelManifest(activeModelId)
  if (!manifest) {
    throw new Error(SLM_REQUIRED_MESSAGE)
  }
  const modelPath = manager.getModelPath(activeModelId)
  const engine = await getStructuredGenerationEngine()
  const host = engine.getHost()
  const runtime = createStructuredGenerationRuntime(manifest, modelPath ? { modelPath } : undefined)
  await host.ensureLoaded(activeModelId, runtime.id, runtime, modelPath)
  return {
    modelId: activeModelId,
    generate: (
      promptSystem: string,
      promptUser: string,
      maxOutputTokens: number,
      taskId: 'note-chunk-draft' | 'note-sermon-consolidate' = 'note-sermon-consolidate'
    ) =>
      host.generate({
        runId: randomUUID(),
        taskId,
        input: null,
        prompt: { system: promptSystem, user: promptUser },
        timeoutMs: 300_000,
        maxOutputTokens
      })
  }
}

function buildFinalPrompt(params: {
  title: string
  existingSeries: readonly string[]
  displayedSongs: readonly string[]
  displayedScriptures: readonly string[]
  notesText: string
}): { system: string; user: string } {
  const system = [
    'You are a careful church service review assistant.',
    'Respond with ONLY a valid JSON object matching this exact schema (no markdown commentary):',
    '{',
    '  "mainTheme": "1-3 concise sentences capturing the central message",',
    '  "keyPoints": ["3-6 key points grounded in the transcript"],',
    '  "coreScriptures": ["deduplicated scripture references cited"],',
    '  "nextSteps": ["real congregational directives, reading plans, or upcoming events; empty array if none"],',
    '  "suggestedTags": ["2-6 short topic tags"],',
    '  "suggestedSeries": { "name": "series name", "reason": "brief reason from transcript" } | null,',
    '  "discussionQuestions": ["3-5 passage-specific small-group questions"],',
    '  "topicalChapters": [{ "timestamp": "MM:SS", "title": "concise chapter title" }]',
    '}',
    'Rules:',
    '- Ground everything strictly in the provided transcript and events; never invent facts.',
    '- For nextSteps, ignore casual phrases like "let us" or "let\'s turn to" — only include real takeaways or announcements.',
    '- For suggestedSeries: if the message clearly belongs to one of the existing series, return that exact name. If the transcript announces or clearly begins a NEW series not in the existing list, propose a concise new series name and explain why in reason. Otherwise return null.',
    '- For topicalChapters: start at 00:00 and include >= 3 spaced topical transitions (>= 10 seconds apart).'
  ].join('\n')

  const user = [
    `Service title: ${params.title}`,
    `Existing series: ${params.existingSeries.length ? params.existingSeries.join(', ') : '(none)'}`,
    `Displayed songs: ${params.displayedSongs.length ? params.displayedSongs.join(', ') : '(none)'}`,
    `Displayed scriptures: ${params.displayedScriptures.length ? params.displayedScriptures.join(', ') : '(none)'}`,
    '',
    'Transcript / condensed notes:',
    params.notesText
  ].join('\n')

  return { system, user }
}

/**
 * Generates an SLM-powered Service Summary, Next Steps/Takeaways, Study Guide,
 * topical YouTube Chapters, service tags, and series match/creation suggestion.
 * Strictly fails when no non-deterministic local SLM is connected.
 */
export async function generateSlmServiceReview(
  serviceRunId: string,
  options?: { highlights?: string[] }
): Promise<SlmGeneratedReviewBundle> {
  const manager = await getStructuredGenerationModelManager()
  const activeModelId = manager.getActiveModelId()
  if (!activeModelId || activeModelId === 'deterministic-parser') {
    throw new Error(SLM_REQUIRED_MESSAGE)
  }

  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) {
    throw new Error('Service run not found.')
  }

  const session = await getSessionForRun(serviceRunId)
  if (!session) {
    throw new Error('No transcript is available for this service yet.')
  }
  const allSegments = await listSegments(session.id)
  const superseded = new Set(allSegments.map((s) => s.supersedesSegmentId).filter(Boolean))
  const tipSegments = allSegments.filter((s) => !superseded.has(s.id) && s.text.trim())
  if (tipSegments.length === 0) {
    throw new Error('No transcript text is available for this service yet.')
  }

  const events = loadServiceEventsForRun(serviceRunId)
  const liveLogItems = buildLiveLogItems({ events })
  const displayedSongs = Array.from(
    new Set(
      liveLogItems
        .filter((item) => item.status === 'displayed' && item.contentType === 'songs')
        .map((item) => item.title)
    )
  )
  const displayedScriptures = Array.from(
    new Set(
      liveLogItems
        .filter((item) => item.status === 'displayed' && item.contentType === 'scriptures')
        .map((item) => item.title)
    )
  )
  const existingSeries = listExistingSeriesNames()

  const sessionSlm = await openActiveSlmSession()
  const chunks = chunkTranscriptForSlm(tipSegments, 9000)
  let condensedNotes: string
  if (chunks.length <= 1) {
    condensedNotes = chunks[0]?.text ?? ''
  } else {
    const summaries: string[] = []
    for (const chunk of chunks) {
      const rawText = await sessionSlm.generate(
        'Summarize this timestamped church service transcript excerpt faithfully as a JSON object {"bullets": ["..."]} with 4-6 concise bullet points preserving scripture references, key teaching points, announcements/next steps, and any mention of a sermon series.',
        `Chunk ${chunk.index + 1}/${chunks.length}:\n${chunk.text}`,
        320,
        'note-chunk-draft'
      )
      let formatted = rawText.trim()
      try {
        const parsed = JSON.parse(formatted) as { bullets?: unknown }
        if (Array.isArray(parsed.bullets)) {
          const lines = parsed.bullets
            .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
            .map((b) => `- ${b.trim()}`)
          if (lines.length > 0) formatted = lines.join('\n')
        }
      } catch {
        // Keep rawText if model returned plain bullets
      }
      summaries.push(`--- Part ${chunk.index + 1} ---\n${formatted}`)
    }
    condensedNotes = summaries.join('\n\n')
  }
  // Keep final prompt safely inside the 4096-token context window to avoid context-shift thrashing.
  if (condensedNotes.length > 9000) {
    condensedNotes = condensedNotes.slice(0, 9000)
  }

  const prompt = buildFinalPrompt({
    title: run.title,
    existingSeries,
    displayedSongs,
    displayedScriptures,
    notesText: condensedNotes
  })
  const rawText = await sessionSlm.generate(prompt.system, prompt.user, 1024)
  const modelId = sessionSlm.modelId
  const review = parseSlmReviewResponse(rawText, existingSeries)
  const summaryMarkdown = formatSlmSummaryMarkdown(review)

  // Hydrate scriptures for Study Guide using active Bible translation (only saved metadata).
  const appSettings = getAppSettings() as {
    primaryTranslation?: string | null
    bibleTranslation?: string | null
  }
  const preferredTranslation =
    appSettings.primaryTranslation ?? appSettings.bibleTranslation ?? null
  const scriptureRefs = Array.from(new Set([...review.coreScriptures, ...displayedScriptures]))
  const hydratedScriptures = hydrateScriptures(scriptureRefs, preferredTranslation)
  const summary = getArchivedServiceSummary(serviceRunId)?.summary
  const startedAt = summary?.startedAt ?? run.startedAt?.toISOString() ?? null
  const dateLabel = startedAt
    ? new Date(startedAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    : ''
  const studyGuideMarkdown = formatSlmStudyGuideMarkdown({
    title: run.title,
    dateLabel,
    series: run.series ?? null,
    tags: summary?.tags ?? [],
    review,
    scriptures: hydratedScriptures,
    highlights: options?.highlights
  })

  // Build topical YouTube chapters using trimmed relative review clock.
  const trimStartMs = run.trimStartMs ?? 0
  const trimEndMs = run.trimEndMs ?? null
  const reviewClock = createReviewClock({
    startedAt,
    trimStartMs,
    trimEndMs
  })
  const markers = reviewMarkersForExport(events, liveLogItems, [], {}, trimEndMs)
  const serviceEndMs =
    trimEndMs ??
    events.find((e) => e.eventType === 'SERVICE_ENDED')?.startMs ??
    Math.round(endUsOf(tipSegments) / 1000)
  let chaptersText: string | null = null
  let chaptersError: string | null = null
  try {
    chaptersText = formatSlmYouTubeChapters({
      markers,
      topicalChapters: review.topicalChapters,
      clock: reviewClock,
      endMs: serviceEndMs != null ? serviceEndMs - trimStartMs : null
    })
  } catch (err) {
    chaptersError = err instanceof Error ? err.message : 'Could not build YouTube chapters.'
  }

  // Persist into service_note_versions marked with sourceHashes.slmModelId so it passes the strict gate.
  const latestVersion = db
    .select({ maxVersion: serviceNoteVersions.version })
    .from(serviceNoteVersions)
    .where(eq(serviceNoteVersions.serviceRunId, serviceRunId))
    .orderBy(desc(serviceNoteVersions.version))
    .get()
  const nextVersion = (latestVersion?.maxVersion ?? 0) + 1
  const now = new Date()
  const endUs = endUsOf(tipSegments)
  const noteVersionId = randomUUID()
  const sourceHashes: Record<string, string> = {
    [SLM_REVIEW_SOURCE_KEY]: modelId,
    slmReviewJson: JSON.stringify(review),
    slmStudyGuideMarkdown: studyGuideMarkdown,
    ...(chaptersText ? { slmChaptersText: chaptersText } : {}),
    ...(chaptersError ? { slmChaptersError: chaptersError } : {})
  }
  const document: ServiceNoteDocument = {
    id: noteVersionId,
    serviceRunId,
    status: 'DRAFT',
    configVersion: NOTES_CONFIG_VERSION,
    sections: [
      {
        id: SLM_REVIEW_SECTION_ID,
        level: 'SERVICE',
        title: 'Service Summary & Takeaways',
        startServiceUs: 0,
        endServiceUs: endUs,
        childSectionIds: [],
        blocks: [
          {
            kind: 'manual_locked',
            manual: {
              id: `slm-${randomUUID()}`,
              text: summaryMarkdown
            }
          }
        ]
      }
    ],
    provenance: {
      featureId: NOTES_FEATURE_ID,
      taskId: NOTES_TASK_ID,
      configVersion: NOTES_CONFIG_VERSION,
      sourceHashes
    }
  }
  db.insert(serviceNoteVersions)
    .values({
      id: noteVersionId,
      serviceRunId,
      version: nextVersion,
      status: 'DRAFT',
      featureId: NOTES_FEATURE_ID,
      taskId: NOTES_TASK_ID,
      configVersion: NOTES_CONFIG_VERSION,
      analysisRunId: null,
      documentJson: JSON.stringify(document),
      sourceHashesJson: JSON.stringify(sourceHashes),
      createdAt: now
    })
    .run()

  return {
    modelId,
    review,
    summaryMarkdown,
    studyGuideMarkdown,
    chaptersText,
    chaptersError,
    noteVersionId
  }
}

function endUsOf(
  segments: ReadonlyArray<{ endServiceUs?: number | null; startServiceUs?: number | null }>
): number {
  return Math.max(...segments.map((s) => s.endServiceUs ?? s.startServiceUs ?? 0), 0)
}
