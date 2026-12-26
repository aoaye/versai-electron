import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  describeSemanticOutcome,
  mapInstallPhaseToReadiness,
  readinessToOutcome,
  SEMANTIC_READINESS_POLICY_VERSION
} from '../../../src/shared/retrieval/semanticReadiness'
import { createRetrievalEngine } from '../../../src/main/retrieval/retrievalEngine'
import { V1_LIVE_RETRIEVAL_PROFILE } from '../../../src/shared/retrieval/retrievalProfile'
import {
  provisionalArtifactSha256,
  RETRIEVAL_MODEL_MANIFESTS
} from '../../../src/main/retrieval/modelManifest'

const gatesPath = join(
  __dirname,
  '../../../scripts/live-scripture-benchmark/semantic-readiness-gates.v1.json'
)

describe('semanticReadiness (VRS-316)', () => {
  it('maps install/index signals into granular readiness', () => {
    expect(
      mapInstallPhaseToReadiness({
        modelInstalled: false,
        indexReady: false,
        artifactsInstalled: false
      })
    ).toBe('unavailable')
    expect(
      mapInstallPhaseToReadiness({
        modelInstalled: true,
        indexReady: false,
        artifactsInstalled: true,
        phase: 'building'
      })
    ).toBe('building')
    expect(
      mapInstallPhaseToReadiness({
        modelInstalled: true,
        indexReady: true,
        artifactsInstalled: true
      })
    ).toBe('ready')
    expect(
      mapInstallPhaseToReadiness({
        modelInstalled: true,
        indexReady: false,
        artifactsInstalled: false,
        lastError: 'checksum mismatch / corrupt'
      })
    ).toBe('corrupt')
  })

  it('describes outcomes for diagnostics', () => {
    expect(describeSemanticOutcome('timed_out')).toMatch(/timed out/i)
    expect(readinessToOutcome('unavailable')).toBe('unavailable')
  })
})

describe('retrievalEngine semantic outcomes (VRS-316)', () => {
  it('skips the semantic wait when readiness is unavailable', async () => {
    let semanticCalls = 0
    const engine = createRetrievalEngine({
      profileFor: () => ({ ...V1_LIVE_RETRIEVAL_PROFILE, semanticTimeoutMs: 250 }),
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [{ source: 'lexical', canonicalVerseId: 'JHN.3.16', rank: 1 }],
      semanticSearch: async () => {
        semanticCalls += 1
        await new Promise((resolve) => setTimeout(resolve, 200))
        return []
      },
      getOrdinal: () => null,
      getSemanticReadiness: () => 'unavailable'
    })
    const started = Date.now()
    const result = await engine.search({ query: 'loved', surface: 'live' })
    const elapsed = Date.now() - started
    expect(semanticCalls).toBe(0)
    expect(elapsed).toBeLessThan(100)
    expect(result.partial.semantic).toBe(true)
    expect(result.partial.semanticOutcome).toBe('unavailable')
    expect(result.candidates[0]?.canonicalVerseId).toBe('JHN.3.16')
  })

  it('reports timed_out separately from unavailable and failed', async () => {
    const timed = createRetrievalEngine({
      profileFor: () => ({ ...V1_LIVE_RETRIEVAL_PROFILE, semanticTimeoutMs: 20 }),
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [{ source: 'lexical', canonicalVerseId: 'JHN.3.16', rank: 1 }],
      semanticSearch: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve([]), 200)
        }),
      getOrdinal: () => null
    })
    const timedResult = await timed.search({ query: 'loved' })
    expect(timedResult.partial.semanticOutcome).toBe('timed_out')

    const failed = createRetrievalEngine({
      profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [{ source: 'lexical', canonicalVerseId: 'JHN.3.16', rank: 1 }],
      semanticSearch: async () => {
        throw new Error('embed failed')
      },
      getOrdinal: () => null
    })
    const failedResult = await failed.search({ query: 'loved' })
    expect(failedResult.partial.semanticOutcome).toBe('failed')
    expect(failedResult.candidates[0]?.canonicalVerseId).toBe('JHN.3.16')
  })

  it('passes a live supersedeKey into semantic search (VRS-323)', async () => {
    let seenKey: string | undefined
    const engine = createRetrievalEngine({
      profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [],
      semanticSearch: async (_query, _k, options) => {
        seenKey = options?.supersedeKey
        return []
      },
      getOrdinal: () => null
    })
    await engine.search({ query: 'loved', surface: 'live' })
    expect(seenKey).toBe('live-semantic')
  })
})

describe('semantic-readiness-gates.v1.json (VRS-316)', () => {
  it('freezes supported artifact dimensions and rejects all-zero hashes in manifests', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      policyVersion: string
      live: { skipWaitWhenNotReady: boolean; semanticTimeoutMs: number }
      artifacts: {
        rejectAllZeroSha256: boolean
        supported: Array<{ modelId: string; dimension: number }>
      }
      automation: { allowAutoSelect: boolean; allowAutoDisplayScripture: boolean }
    }
    expect(gates.policyVersion).toBe(SEMANTIC_READINESS_POLICY_VERSION)
    expect(gates.live.skipWaitWhenNotReady).toBe(true)
    expect(gates.live.semanticTimeoutMs).toBe(V1_LIVE_RETRIEVAL_PROFILE.semanticTimeoutMs)
    expect(gates.automation.allowAutoSelect).toBe(false)
    expect(gates.artifacts.rejectAllZeroSha256).toBe(true)

    for (const entry of gates.artifacts.supported) {
      const manifest = RETRIEVAL_MODEL_MANIFESTS.find((model) => model.id === entry.modelId)
      expect(manifest).toBeDefined()
      const artifact = manifest!.vectorArtifacts[0]
      expect(artifact?.indexKey.dimension).toBe(entry.dimension)
      expect(artifact?.rawSha256).not.toBe('0'.repeat(64))
      expect(artifact?.rawSha256).toMatch(/^[a-f0-9]{64}$/)
      if (entry.modelId !== 'balanced-arctic-embed-s') {
        expect(artifact?.rawSha256).toBe(provisionalArtifactSha256(entry.modelId, entry.dimension))
      }
    }
  })
})
