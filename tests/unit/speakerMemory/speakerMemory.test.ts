import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import {
  completeDiarizationRun,
  startDiarizationRun
} from '../../../src/db/repositories/diarizationRepository'
import * as serviceEventRepository from '../../../src/db/repositories/serviceEventRepository'
import {
  appendAssignment,
  reviewClusterIdentity,
  createPerson,
  createServiceParticipant
} from '../../../src/db/repositories/speakerIdentityRepository'
import {
  serviceFactOccurrences,
  serviceFactVersions,
  serviceTimelineSegments,
  serviceTimelineVersions,
  speakerAssignments,
  speakerClusters
} from '../../../src/db/schema'
import {
  purgeRunClusterCentroids,
  saveRunClusterCentroids
} from '../../../src/main/speakerDiarization/clusterCentroidStore'
import { LiveSpeakerTurnMatcher } from '../../../src/main/speakerMemory/liveSpeakerTurnMatcher'
import {
  buildSpeakerMemoryIndex,
  rankMemoryScriptures
} from '../../../src/main/speakerMemory/speakerMemoryIndex'
import type { SpeakerMemorySuggestionEvent } from '../../../src/shared/liveSuggestions/types'
import { eq } from 'drizzle-orm'

async function seedEndedServiceWithScripture(params: {
  title: string
  centroidsDir: string
  personId: string
  archiveLink?: boolean
  phase: string
  scriptureLabel: string
  overlap?: boolean
  canonicalIds: string[]
}): Promise<string> {
  const db = getDb()
  const run = await serviceEventRepository.startRun({
    title: params.title,
    startSource: 'EXPLICIT'
  })
  await serviceEventRepository.endRun(run.id)

  const diar = await startDiarizationRun({
    serviceRunId: run.id,
    recordingId: `rec-${run.id}`,
    profileId: 'real_model_shipped',
    configVersion: 'diarization-sherpa-v1',
    analysisRunId: null,
    sourceHashes: {}
  })
  await completeDiarizationRun(diar.id, {
    status: 'COMPLETE',
    clusters: [{ label: 'speaker_1', anonymous: true, sourceTurnCount: 1 }],
    turns: [
      {
        speakerClusterIndex: 0,
        source: 'auto',
        transcriptSegmentIds: [],
        startServiceUs: 0,
        endServiceUs: 30_000_000,
        overlap: params.overlap ?? false,
        gapAfterUs: null,
        confidence: 0.9,
        notes: null
      }
    ]
  })

  const cluster = db
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.diarizationRunId, diar.id))
    .get()!
  if (params.archiveLink) {
    await reviewClusterIdentity({
      serviceRunId: run.id,
      diarizationRunId: diar.id,
      clusterId: cluster.id,
      expectedAssignmentId: null,
      expectedPersonId: null,
      change: { kind: 'link', personId: params.personId }
    })
  } else {
    const participant = await createServiceParticipant({
      serviceRunId: run.id,
      kind: 'PERSON_LINKED',
      personId: params.personId,
      displayLabel: 'Pastor Daniel'
    })
    await appendAssignment({
      serviceRunId: run.id,
      diarizationRunId: diar.id,
      serviceParticipantId: participant.id,
      scope: 'CLUSTER',
      speakerClusterId: cluster.id,
      source: 'reviewer'
    })
  }
  saveRunClusterCentroids(
    {
      version: 1,
      diarizationRunId: diar.id,
      serviceRunId: run.id,
      updatedAt: new Date().toISOString(),
      clusters: [
        {
          clusterLabel: 'speaker_1',
          dimension: 3,
          vector: [0.6, 0.8, 0],
          segmentCount: 2
        }
      ]
    },
    params.centroidsDir
  )

  const tlVersionId = `tl-ver-${run.id}`
  db.insert(serviceTimelineVersions)
    .values({
      id: tlVersionId,
      serviceRunId: run.id,
      version: 1,
      featureId: 'service-understanding',
      taskId: 'timeline',
      configVersion: 'tl-v1',
      status: 'CURRENT',
      createdAt: new Date()
    })
    .run()
  db.insert(serviceTimelineSegments)
    .values({
      id: `tl-seg-${run.id}`,
      timelineVersionId: tlVersionId,
      sequence: 1,
      kind: 'PHASE',
      phase: params.phase,
      startServiceUs: 0,
      endServiceUs: 60_000_000,
      confidence: 1,
      evidenceEventIdsJson: '[]',
      linkedResourcesJson: '[]',
      configVersion: 'tl-v1',
      createdAt: new Date()
    })
    .run()

  const factVersionId = `fact-ver-${run.id}`
  db.insert(serviceFactVersions)
    .values({
      id: factVersionId,
      serviceRunId: run.id,
      version: 1,
      featureId: 'service-understanding',
      taskId: 'fact-extraction',
      configVersion: 'fact-v1',
      status: 'CURRENT',
      createdAt: new Date()
    })
    .run()
  db.insert(serviceFactOccurrences)
    .values({
      id: `fact-occ-${run.id}`,
      versionId: factVersionId,
      sequence: 1,
      kind: 'DISPLAYED_SCRIPTURE',
      status: 'CONFIRMED',
      source: 'FACTUAL',
      startServiceUs: 10_000_000,
      endServiceUs: 20_000_000,
      confidence: 1,
      payloadJson: JSON.stringify({
        label: params.scriptureLabel,
        canonicalIds: params.canonicalIds,
        triggerSource: 'planned_agenda'
      }),
      evidenceJson: JSON.stringify({ segmentIds: [], eventIds: ['ev-1'] }),
      configVersion: 'fact-v1',
      createdAt: new Date()
    })
    .run()

  return diar.id
}

describe('AI-20 speaker & service-phase scripture memory', () => {
  let centroidsDir: string

  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    centroidsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-ai20-centroids-'))
  })

  afterEach(() => {
    fs.rmSync(centroidsDir, { recursive: true, force: true })
    closeActiveTestDatabase()
  })

  it('never promotes archive links into named recognition on legacy recordings with centroids', async () => {
    const person = await createPerson({ displayName: 'Alex Morgan' })
    for (const title of ['One', 'Two']) {
      await seedEndedServiceWithScripture({
        title,
        centroidsDir,
        personId: person.id,
        archiveLink: true,
        phase: 'prayer',
        scriptureLabel: 'John 11:35',
        canonicalIds: ['JHN:11:35']
      })
    }
    const index = buildSpeakerMemoryIndex({ centroidsDir })
    expect(index.profiles.has('person:' + person.id)).toBe(false)
    expect([...index.profiles.values()].map((p) => p.speakerLabel)).not.toContain('Alex Morgan')
    expect(index.profiles.has('cluster:speaker_1')).toBe(true)
  })

  it('indexes habitual scriptures used across >= 2 prior services and ranks active phase first', async () => {
    const person = await createPerson({ displayName: 'Pastor Daniel' })
    const d1 = await seedEndedServiceWithScripture({
      title: 'Week 1',
      centroidsDir,
      personId: person.id,
      phase: 'prayer',
      scriptureLabel: '1 Timothy 2:1-4',
      canonicalIds: ['1TI:2:1', '1TI:2:2', '1TI:2:3', '1TI:2:4']
    })
    const d2 = await seedEndedServiceWithScripture({
      title: 'Week 2',
      centroidsDir,
      personId: person.id,
      phase: 'prayer',
      scriptureLabel: '1 Timothy 2:1-4',
      canonicalIds: ['1TI:2:1', '1TI:2:2', '1TI:2:3', '1TI:2:4']
    })
    // One-off scripture in a single service must NOT be promoted as habitual (< 2 services).
    const d3 = await seedEndedServiceWithScripture({
      title: 'Week 3',
      centroidsDir,
      personId: person.id,
      phase: 'sermon',
      scriptureLabel: 'John 11:35',
      canonicalIds: ['JHN:11:35']
    })

    try {
      const index = buildSpeakerMemoryIndex({ centroidsDir })
      const key = `person:${person.id}`
      const profile = index.profiles.get(key)
      expect(profile).toBeDefined()
      expect(profile!.speakerLabel).toBe('Pastor Daniel')
      expect(profile!.scriptures).toHaveLength(1)
      expect(profile!.scriptures[0]!.referenceLabel).toBe('1 Timothy 2:1-4')
      expect(profile!.scriptures[0]!.priorServiceCount).toBe(2)

      const prior = getDb()
        .select()
        .from(speakerAssignments)
        .where(eq(speakerAssignments.diarizationRunId, d1))
        .get()!
      await reviewClusterIdentity({
        serviceRunId: prior.serviceRunId,
        diarizationRunId: d1,
        clusterId: prior.speakerClusterId!,
        expectedAssignmentId: prior.id,
        expectedPersonId: person.id,
        change: { kind: 'name', displayLabel: 'Guest preacher' }
      })
      expect(buildSpeakerMemoryIndex({ centroidsDir }).profiles.get(key)).toEqual(profile)

      const ranked = rankMemoryScriptures({ index, speakerKey: key, currentPhase: 'prayer' })
      expect(ranked[0]!.canonicalVerseId).toBe('1TI:2:1')
      expect(ranked[0]!.spanEndVerseId).toBe('1TI:2:4')
    } finally {
      purgeRunClusterCentroids(d1, centroidsDir)
      purgeRunClusterCentroids(d2, centroidsDir)
      purgeRunClusterCentroids(d3, centroidsDir)
    }
  })

  it('does not learn a personal habit from legacy group turns with one named cluster', async () => {
    const person = await createPerson({ displayName: 'Reader' })
    for (const title of ['Week 1', 'Week 2']) {
      await seedEndedServiceWithScripture({
        title,
        centroidsDir,
        personId: person.id,
        phase: 'prayer',
        scriptureLabel: 'John 11:35',
        canonicalIds: ['JHN:11:35'],
        overlap: true
      })
    }
    const index = buildSpeakerMemoryIndex({ centroidsDir })
    expect(index.profiles.get('person:' + person.id)?.scriptures ?? []).toEqual([])
  })

  it('excludes disjoint scripture lists from single-span memory suggestions', async () => {
    const person = await createPerson({ displayName: 'Reader' })
    for (const title of ['Week 1', 'Week 2']) {
      await seedEndedServiceWithScripture({
        title,
        centroidsDir,
        personId: person.id,
        phase: 'prayer',
        scriptureLabel: 'John 3:16,18',
        canonicalIds: ['JHN.3.16', 'JHN.3.18']
      })
    }
    const index = buildSpeakerMemoryIndex({ centroidsDir })
    expect(index.profiles.get('person:' + person.id)?.scriptures ?? []).toHaveLength(0)
  })

  it('matches live 3s VAD speech via SpeakerEmbeddingManager, skips active songs, and uses enableExternalBuffer=false', async () => {
    const computeFlags: Array<boolean | undefined> = []
    let songActive = false
    const emitted: SpeakerMemorySuggestionEvent[] = []

    const index = {
      minPriorServices: 2,
      profiles: new Map([
        [
          'person:p1',
          {
            speakerKey: 'person:p1',
            speakerLabel: 'Pastor Daniel',
            centroids: [new Float32Array([0.6, 0.8, 0])],
            scriptures: [
              {
                canonicalVerseId: '1TI:2:1',
                spanEndVerseId: '1TI:2:4',
                referenceLabel: '1 Timothy 2:1-4',
                phaseKey: 'prayer',
                priorServiceCount: 3,
                lastUsedAtMs: 1_000
              }
            ]
          }
        ]
      ])
    }

    const matcher = new LiveSpeakerTurnMatcher({
      index,
      extractor: {
        createStream: () => ({
          acceptWaveform: () => undefined,
          inputFinished: () => undefined
        }),
        isReady: () => true,
        compute: (_s, enableExternalBuffer) => {
          computeFlags.push(enableExternalBuffer)
          return new Float32Array([0.6, 0.8, 0])
        }
      },
      manager: {
        addMulti: () => true,
        search: () => 'person:p1'
      },
      isSongActive: () => songActive,
      getCurrentPhase: () => 'prayer',
      onSuggestion: (ev) => emitted.push(ev),
      nowMs: () => 50_000
    })

    // During active song -> ignored
    songActive = true
    matcher.onSpeechStart()
    await matcher.pushPcm(new Int16Array(48_000))
    expect(emitted).toHaveLength(0)

    // Outside song -> 3s speech triggers single memory suggestion
    songActive = false
    matcher.onSpeechStart()
    await matcher.pushPcm(new Int16Array(24_000))
    expect(emitted).toHaveLength(0)
    await matcher.pushPcm(new Int16Array(24_000))
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      referenceLabel: '1 Timothy 2:1-4',
      speakerLabel: 'Pastor Daniel',
      phaseLabel: 'prayer',
      priorServiceCount: 3
    })
    expect(computeFlags).toEqual([false])

    // Additional audio in same turn does not re-emit
    await matcher.pushPcm(new Int16Array(48_000))
    expect(emitted).toHaveLength(1)
    matcher.onSpeechEnd()
  })
  it('drops a retired speaker from queued native work and retains renamed unrelated profiles', async () => {
    const profile = (
      id: string,
      v: number[]
    ): import('../../../src/main/speakerMemory/speakerMemoryIndex').SpeakerMemoryProfile => ({
      speakerKey: 'person:' + id,
      speakerLabel: id,
      centroids: [Float32Array.from(v)],
      scriptures: [
        {
          canonicalVerseId: 'JHN.3.16',
          spanEndVerseId: 'JHN.3.16',
          referenceLabel: 'John 3:16',
          phaseKey: null,
          priorServiceCount: 3,
          lastUsedAtMs: 1000
        }
      ]
    })
    const search = jest.fn().mockReturnValue('person:a')
    let vector = [1, 0]
    const emitted = jest.fn()
    const matcher = new LiveSpeakerTurnMatcher({
      index: {
        minPriorServices: 2,
        profiles: new Map([
          ['person:a', profile('a', [1, 0])],
          ['person:b', profile('b', [0, 1])]
        ])
      },
      manager: { addMulti: () => true, search },
      extractor: {
        createStream: () => ({ acceptWaveform: () => undefined, inputFinished: () => undefined }),
        isReady: () => true,
        compute: () => Float32Array.from(vector)
      },
      scheduleExtract: (fn) => Promise.resolve().then(fn),
      onSuggestion: emitted
    })
    matcher.onSpeechStart()
    const queued = matcher.pushPcm(new Int16Array(48000))
    matcher.updateDirectoryProfile('a', null)
    expect(await queued).toBeNull()
    expect(search).not.toHaveBeenCalled()
    expect(emitted).not.toHaveBeenCalled()
    matcher.updateDirectoryProfile('b', 'New name')
    vector = [0, 1]
    matcher.onSpeechStart()
    await matcher.pushPcm(new Int16Array(48000))
    expect(emitted).toHaveBeenCalledWith(expect.objectContaining({ speakerLabel: 'New name' }))
  })
})
