import { getDb, getSqlite } from '../../../src/db/db'
import { archiveService, finalizeArchive } from '../../../src/shared/serviceArchive'
import {
  listExistingSeriesNames,
  updateArchivedServiceMetadata,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import {
  serviceNoteVersions,
  serviceRuns,
  transcriptSegments,
  transcriptSessions
} from '../../../src/db/schema'
import {
  generateSlmServiceReview,
  SLM_REQUIRED_MESSAGE
} from '../../../src/main/serviceReview/slmReviewGenerator'
import {
  getStructuredGenerationEngine,
  getStructuredGenerationModelManager
} from '../../../src/main/structuredGeneration/driver'
import { getStructuredGenerationModelManifest } from '../../../src/main/structuredGeneration/modelManifest'
import { createStructuredGenerationRuntime } from '../../../src/main/structuredGeneration/runtime/createRuntime'
import {
  closeActiveTestDatabase,
  createTestDatabase,
  insertSampleKjvVerse
} from '../db/testDatabase'

jest.mock('../../../src/main/structuredGeneration/driver', () => ({
  getStructuredGenerationModelManager: jest.fn(),
  getStructuredGenerationEngine: jest.fn()
}))
jest.mock('../../../src/main/structuredGeneration/modelManifest', () => ({
  getStructuredGenerationModelManifest: jest.fn()
}))
jest.mock('../../../src/main/structuredGeneration/runtime/createRuntime', () => ({
  createStructuredGenerationRuntime: jest.fn()
}))
jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({ primaryTranslation: 'KJV' })
}))

const mockGetManager = getStructuredGenerationModelManager as jest.Mock
const mockGetEngine = getStructuredGenerationEngine as jest.Mock
const mockGetManifest = getStructuredGenerationModelManifest as jest.Mock
const mockCreateRuntime = createStructuredGenerationRuntime as jest.Mock

describe('slmReviewGenerator & serviceArchive tags/series (VRS-434)', () => {
  beforeEach(() => {
    createTestDatabase()
    jest.clearAllMocks()
  })

  afterEach(closeActiveTestDatabase)

  test('generateSlmServiceReview strictly rejects when no SLM is connected', async () => {
    mockGetManager.mockResolvedValue({ getActiveModelId: () => null })
    await expect(generateSlmServiceReview('run-1')).rejects.toThrow(SLM_REQUIRED_MESSAGE)

    mockGetManager.mockResolvedValue({ getActiveModelId: () => 'deterministic-parser' })
    await expect(generateSlmServiceReview('run-1')).rejects.toThrow(SLM_REQUIRED_MESSAGE)
  })

  test('generateSlmServiceReview hydrates scriptures, includes highlights, builds chapters, and persists SLM note version', async () => {
    const db = getDb()
    const now = new Date('2026-12-25T10:00:00Z')
    insertSampleKjvVerse(db)

    db.insert(serviceRuns)
      .values({
        id: 'run-slm',
        title: 'Christmas Sunday',
        startedAt: now,
        endedAt: new Date(now.getTime() + 600_000),
        startSource: 'MANUAL',
        status: 'ENDED',
        createdAt: now,
        series: 'Advent'
      })
      .run()
    upsertArchivedService(
      finalizeArchive(
        archiveService({
          serviceRunId: 'run-slm',
          retentionMode: 'SAVE_LOCAL',
          visibility: { mayExport: true }
        })
      )
    )
    db.insert(transcriptSessions)
      .values({
        id: 'sess-1',
        serviceRunId: 'run-slm',
        providerId: 'mock',
        modelId: 'mock',
        backendId: 'mock',
        language: 'en',
        policyId: 'default',
        retentionMode: 'SAVE_LOCAL',
        status: 'CLOSED',
        startedAt: now,
        endedAt: new Date(now.getTime() + 600_000),
        createdAt: now
      })
      .run()
    db.insert(transcriptSegments)
      .values({
        id: 'seg-1',
        sessionId: 'sess-1',
        serviceRunId: 'run-slm',
        sequence: 1,
        text: 'For God so loved the world. Read John 3:16 this week.',
        contentHash: 'hash-seg-1',
        startServiceUs: 0,
        endServiceUs: 300_000_000,
        createdAt: now
      })
      .run()

    const mockGenerate = jest.fn().mockResolvedValue(
      JSON.stringify({
        mainTheme: 'God loved the world and gave His Son.',
        keyPoints: ['Love is sacrificial', 'Belief brings eternal life'],
        coreScriptures: ['John 3:16'],
        nextSteps: ['Read John 3 this week'],
        suggestedTags: ['Love', 'Gospel'],
        suggestedSeries: { name: 'Advent', reason: 'Matches Advent series' },
        discussionQuestions: ['How does John 3:16 shape your week?'],
        topicalChapters: [
          { timestamp: '00:00', title: 'Opening' },
          { timestamp: '01:00', title: 'God So Loved' },
          { timestamp: '03:00', title: 'Response' }
        ]
      })
    )
    mockGetManager.mockResolvedValue({
      getActiveModelId: () => 'qwen3-1.7b',
      getModelPath: () => '/models/qwen3-1.7b.gguf'
    })
    mockGetManifest.mockReturnValue({ id: 'qwen3-1.7b', runtime: 'llama-cpp-gguf' })
    mockCreateRuntime.mockReturnValue({ id: 'llama-cpp-gguf' })
    mockGetEngine.mockResolvedValue({
      getHost: () => ({
        ensureLoaded: jest.fn().mockResolvedValue(undefined),
        generate: mockGenerate
      })
    })

    const bundle = await generateSlmServiceReview('run-slm', {
      highlights: ['God gave His only begotten Son.']
    })

    expect(bundle.modelId).toBe('qwen3-1.7b')
    expect(bundle.review.suggestedSeries).toEqual({
      name: 'Advent',
      isNew: false,
      reason: 'Matches Advent series'
    })
    expect(bundle.studyGuideMarkdown).toContain('**Series:** Advent')
    expect(bundle.studyGuideMarkdown).toContain('For God so loved the world')
    expect(bundle.studyGuideMarkdown).toContain('God gave His only begotten Son.')
    expect(bundle.chaptersError).toBeNull()
    expect(bundle.chaptersText).toBe('00:00 Opening\n01:00 God So Loved\n03:00 Response')

    const persisted = db.select().from(serviceNoteVersions).all()
    expect(persisted).toHaveLength(1)
    const sourceHashes = JSON.parse(persisted[0]!.sourceHashesJson) as Record<string, string>
    expect(sourceHashes.slmModelId).toBe('qwen3-1.7b')
    expect(sourceHashes.slmStudyGuideMarkdown).toBe(bundle.studyGuideMarkdown)
    expect(sourceHashes.slmChaptersText).toBe(bundle.chaptersText)
  })

  test('updateArchivedServiceMetadata persists normalized tags and listExistingSeriesNames dedupes', () => {
    const now = new Date('2026-12-25T10:00:00Z')
    getDb()
      .insert(serviceRuns)
      .values([
        {
          id: 'run-a',
          title: 'Service A',
          startedAt: now,
          endedAt: new Date(now.getTime() + 3600_000),
          startSource: 'MANUAL',
          status: 'ENDED',
          createdAt: now,
          series: 'Kingdom Rhythms'
        },
        {
          id: 'run-b',
          title: 'Service B',
          startedAt: now,
          endedAt: new Date(now.getTime() + 3600_000),
          startSource: 'MANUAL',
          status: 'ENDED',
          createdAt: now,
          series: 'kingdom rhythms'
        },
        {
          id: 'run-c',
          title: 'Service C',
          startedAt: now,
          endedAt: new Date(now.getTime() + 3600_000),
          startSource: 'MANUAL',
          status: 'ENDED',
          createdAt: now,
          series: 'Advent'
        }
      ])
      .run()

    expect(listExistingSeriesNames()).toEqual(['Advent', 'Kingdom Rhythms'])

    const archive = finalizeArchive(
      archiveService({
        serviceRunId: 'run-a',
        retentionMode: 'SAVE_LOCAL',
        visibility: { mayExport: true }
      })
    )
    upsertArchivedService(archive)
    const updated = updateArchivedServiceMetadata('run-a', {
      tags: ['  Grace ', 'grace', 'Hope']
    })
    expect(updated).toBe(true)

    const row = getSqlite()
      .prepare('SELECT tags_json FROM service_runs WHERE id = ?')
      .get('run-a') as { tags_json: string | null }
    expect(JSON.parse(row.tags_json!)).toEqual(['Grace', 'Hope'])
  })
})
